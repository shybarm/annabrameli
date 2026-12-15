BEGIN;

-- A signed press on the shared clinic line is the only entry point.
CREATE TABLE clinic_private.clinica_callback_calls (
 call_hash text PRIMARY KEY,
 conversation_id uuid NOT NULL REFERENCES public.whatsapp_conversations,
 lead_id uuid NOT NULL REFERENCES public.clinic_leads,
 route text NOT NULL CHECK(route IN ('tel_aviv','hod_to_tel_aviv')),
 full_name text, reason text, last_question text,
 requested_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz
);
CREATE INDEX ON clinic_private.clinica_callback_calls(conversation_id,requested_at DESC);
ALTER TABLE clinic_private.clinica_callback_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON clinic_private.clinica_callback_calls FROM PUBLIC,anon,authenticated;

CREATE FUNCTION clinic_private.close_clinica_callbacks() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE clinic_private.clinica_callback_calls SET closed_at=now() WHERE lead_id=NEW.id AND closed_at IS NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION clinic_private.close_clinica_callbacks() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER close_clinica_callbacks AFTER UPDATE OF status ON public.clinic_leads
 FOR EACH ROW WHEN (NEW.status='closed' AND OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION clinic_private.close_clinica_callbacks();

CREATE FUNCTION public.queue_clinica_callback(p_phone text,p_call_hash text,p_route text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.whatsapp_conversations; lid uuid; open_request clinic_private.clinica_callback_calls; prior_form public.clinic_lead_events; greeting text;
BEGIN
 IF p_phone IS DISTINCT FROM '972525916393' THEN RETURN 'disabled'; END IF;
 IF p_route IS NULL OR p_route NOT IN ('tel_aviv','hod_to_tel_aviv') OR p_phone !~ '^[1-9][0-9]{7,14}$' OR p_call_hash !~ '^[a-f0-9]{64}$' THEN RETURN 'invalid'; END IF;
 IF NOT EXISTS(SELECT 1 FROM clinic_private.referral_settings WHERE singleton AND enabled AND (NOT test_mode OR test_phone=p_phone)) THEN RETURN 'disabled'; END IF;
 INSERT INTO public.whatsapp_conversations(phone) VALUES(p_phone) ON CONFLICT(phone) DO NOTHING;
 SELECT * INTO STRICT c FROM public.whatsapp_conversations WHERE phone=p_phone FOR UPDATE;
 IF c.opted_out OR c.whatsapp_consent_withdrawn_at IS NOT NULL THEN RETURN 'suppressed'; END IF;
 IF EXISTS(SELECT 1 FROM clinic_private.clinica_callback_calls WHERE call_hash=p_call_hash) THEN RETURN 'duplicate'; END IF;
 SELECT * INTO open_request FROM clinic_private.clinica_callback_calls
 WHERE conversation_id=c.id AND closed_at IS NULL ORDER BY requested_at LIMIT 1;
 IF FOUND AND open_request.route<>p_route THEN
   -- For the owner rehearsal, switching branches starts the other dialogue.
   UPDATE clinic_private.clinica_callback_calls SET closed_at=now() WHERE call_hash=open_request.call_hash;
 ELSIF FOUND THEN
   -- Retain replay protection even after the original request is closed.
   INSERT INTO clinic_private.clinica_callback_calls(call_hash,conversation_id,lead_id,route,closed_at)
   VALUES(p_call_hash,c.id,open_request.lead_id,p_route,now());
   RETURN 'duplicate';
 END IF;
 SELECT e.* INTO prior_form FROM public.clinic_lead_events e JOIN public.clinic_leads l ON l.id=e.lead_id
 WHERE l.phone=p_phone AND l.status<>'closed' AND e.source_key LIKE 'contact-form:%'
 AND e.occurred_at BETWEEN now()-interval '24 hours' AND now() ORDER BY e.occurred_at DESC LIMIT 1;
 lid:=public.record_clinic_lead(p_phone,'','','שיחה חוזרת לשרון | קליניקה תל אביב',
   CASE WHEN p_route='tel_aviv' THEN 'בקשה ישירה לתל אביב' ELSE 'הפונה בחר בהוד השרון ואישר חזרה לגבי תל אביב' END,
   'phone','clinica-callback:'||p_call_hash,now(),jsonb_build_object('route',p_route));
 INSERT INTO clinic_private.clinica_callback_calls (call_hash,conversation_id,lead_id,route,full_name,reason)
 VALUES(p_call_hash,c.id,lid,p_route,
   CASE WHEN trim(prior_form.metadata->>'submitted_name') ~ '[^ ]+ [^ ]+' THEN trim(prior_form.metadata->>'submitted_name') END,
   coalesce(nullif(trim(prior_form.body),''),nullif(trim(prior_form.subject),'')));
 UPDATE public.clinic_leads SET status='new' WHERE id=lid;
 UPDATE public.whatsapp_conversations SET bot_stage='human',unread=true,updated_at=now() WHERE id=c.id;
 UPDATE clinic_private.referral_flows SET state='cancelled',ai_claim=NULL WHERE conversation_id=c.id;
 WITH cancelled AS (
   UPDATE public.whatsapp_outbox o SET state='cancelled' FROM public.whatsapp_messages m
   WHERE m.id=o.message_id AND m.conversation_id=c.id AND o.bot_reply AND o.state='pending' RETURNING o.message_id
 ) UPDATE public.whatsapp_messages SET status='cancelled' WHERE id IN (SELECT message_id FROM cancelled);
 greeting:=CASE WHEN p_route='tel_aviv' THEN 'היי, ראיתי שחיפשת אותנו בטלפון לגבי ד״ר אנה ברמלי. במה אני יכולה לעזור?'
 ELSE 'היי, ראיתי שפנית לגבי הוד השרון וביקשת שנבדוק עבורך מועד בתל אביב. למי מיועד הייעוץ?' END;
 IF prior_form.id IS NOT NULL THEN
   greeting:=CASE WHEN p_route='tel_aviv' THEN 'היי, ראיתי שחיפשת אותנו בטלפון לגבי ד״ר אנה ברמלי.'
     ELSE 'היי, ראיתי שפנית לגבי הוד השרון וביקשת שנבדוק עבורך מועד בתל אביב.' END ||
     ' קיבלנו גם את הפרטים שכתבת בטופס. יש משהו שחשוב לך להוסיף?';
 END IF;
 PERFORM public.queue_whatsapp_text(c.id,greeting);
 RETURN 'queued';
END $$;
REVOKE ALL ON FUNCTION public.queue_clinica_callback(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_clinica_callback(text,text,text) TO service_role;

ALTER FUNCTION public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean) RENAME TO receive_whatsapp_before_clinica;
REVOKE ALL ON FUNCTION public.receive_whatsapp_before_clinica(text,text,text,text,timestamptz,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.receive_clinic_whatsapp(p_phone text,p_provider_id text,p_body text,p_type text,p_timestamp timestamptz,p_from_staff boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 req clinic_private.clinica_callback_calls;
 reply text:=trim(left(p_body,4000));
 candidate text;
 prompt text;
BEGIN
 IF p_phone IS DISTINCT FROM '972525916393' THEN
   PERFORM public.receive_whatsapp_before_clinica(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
   RETURN;
 END IF;
 SELECT x.* INTO req FROM clinic_private.clinica_callback_calls x
 JOIN public.whatsapp_conversations c ON c.id=x.conversation_id
 WHERE c.phone=p_phone AND x.closed_at IS NULL AND c.bot_stage='human'
 AND p_timestamp>=date_trunc('second',x.requested_at) FOR UPDATE OF x;
 IF NOT FOUND THEN
   PERFORM public.receive_whatsapp_before_clinica(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
   RETURN;
 END IF;
 IF EXISTS (SELECT 1 FROM public.whatsapp_messages WHERE provider_id=p_provider_id) THEN RETURN; END IF;
 PERFORM public.receive_clinic_whatsapp_before_referral(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
 IF p_from_staff OR p_type<>'text' OR coalesce(reply,'')='' OR
 NOT EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE conversation_id=req.conversation_id AND provider_id=p_provider_id)
 OR EXISTS(SELECT 1 FROM public.whatsapp_conversations WHERE id=req.conversation_id AND opted_out) THEN RETURN; END IF;
 -- Keep verbatim replies in the existing staff timeline. Never treat a relationship alone as a name.
 candidate:=substring(reply from '(?:שמי|השם המלא הוא|השם המלא שלי|קוראים לי|שמו|שמה) +([א-תA-Za-z״׳''-]+ +[א-תA-Za-z״׳''-]+)');
 IF candidate IS NULL AND req.full_name IS NULL AND
 (req.last_question='name' OR req.route='hod_to_tel_aviv') AND
 reply ~ '^[א-תA-Za-z״׳''-]+( +[א-תA-Za-z״׳''-]+){1,3}$'
 AND reply !~ '(שלי|בשביל|ייעוץ|תור|אלרג|בדיק|לילד|לבת|לבן|עצמי|עבור|אמא|אבא|תודה|רוצה|צריך|לבני|לבתי|שלום|היי|פריח|כאב|סובל|קשיי|קושי)' THEN
   candidate:=reply;
 END IF;
 req.full_name:=coalesce(candidate,req.full_name);
 IF req.reason IS NULL AND (req.last_question='reason' OR reply ~ '(אלרג|בוטנ|פריח|נזלת|אסתמה|גרד|בדיק|אורטיקריה|רגישות|אקזמה|כאבים|כאב|נפיחות|שיעול|סובל|מתעטש|אטופיק|תגר|ייעוץ לגבי|בקשר ל|בגלל|סיבת הפנייה)') THEN
   req.reason:=reply;
 END IF;
 IF req.full_name IS NULL AND req.last_question IS DISTINCT FROM 'name' THEN
   req.last_question:='name'; prompt:='מה השם המלא של מי שעבורו הייעוץ?';
 ELSIF req.full_name IS NOT NULL AND req.reason IS NULL AND req.last_question IS DISTINCT FROM 'reason' THEN
   req.last_question:='reason'; prompt:='מה סיבת הפנייה לייעוץ? אפשר לכתוב בקצרה.';
 END IF;
 UPDATE clinic_private.clinica_callback_calls SET full_name=req.full_name,reason=req.reason,last_question=req.last_question
 WHERE call_hash=req.call_hash;
 IF req.full_name IS NOT NULL AND req.reason IS NOT NULL THEN
   PERFORM public.record_clinic_lead(p_phone,'','','פרטים לשיחת חזרה | קליניקה תל אביב',
     'שם מלא: '||req.full_name||chr(10)||'סיבת הפנייה: '||req.reason,
     'whatsapp','clinica-intake:'||req.call_hash,now(),jsonb_build_object('route',req.route));
 END IF;
 IF prompt IS NOT NULL THEN PERFORM public.queue_whatsapp_text(req.conversation_id,prompt); END IF;
END $$;
REVOKE ALL ON FUNCTION public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean) TO service_role;
COMMIT;
