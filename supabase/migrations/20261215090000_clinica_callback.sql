BEGIN;

-- A signed press on the dedicated DID is the only entry point.
CREATE TABLE clinic_private.clinica_callback_calls (
 call_hash text PRIMARY KEY,
 conversation_id uuid NOT NULL REFERENCES public.whatsapp_conversations,
 lead_id uuid NOT NULL REFERENCES public.clinic_leads,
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

CREATE FUNCTION public.queue_clinica_callback(p_phone text,p_call_hash text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.whatsapp_conversations; lid uuid; already_open boolean; greeting text;
BEGIN
 IF p_phone !~ '^[1-9][0-9]{7,14}$' OR p_call_hash !~ '^[a-f0-9]{64}$' THEN RETURN 'invalid'; END IF;
 IF NOT EXISTS(SELECT 1 FROM clinic_private.referral_settings WHERE singleton AND enabled AND (NOT test_mode OR test_phone=p_phone)) THEN RETURN 'disabled'; END IF;
 INSERT INTO public.whatsapp_conversations(phone) VALUES(p_phone) ON CONFLICT(phone) DO NOTHING;
 SELECT * INTO STRICT c FROM public.whatsapp_conversations WHERE phone=p_phone FOR UPDATE;
 IF c.opted_out OR c.whatsapp_consent_withdrawn_at IS NOT NULL THEN RETURN 'suppressed'; END IF;
 IF EXISTS(SELECT 1 FROM clinic_private.clinica_callback_calls WHERE call_hash=p_call_hash) THEN RETURN 'duplicate'; END IF;
 SELECT EXISTS(SELECT 1 FROM clinic_private.clinica_callback_calls x JOIN public.clinic_leads l ON l.id=x.lead_id
   WHERE x.conversation_id=c.id AND x.closed_at IS NULL AND l.status<>'closed') INTO already_open;
 lid:=public.record_clinic_lead(p_phone,'','','שיחה חוזרת לשרון | קליניקה תל אביב','בקשה לחזרה טלפונית בעקבות הקשה על 1','phone','clinica-callback:'||p_call_hash,now(),'{"route":"clinica_tel_aviv"}');
 INSERT INTO clinic_private.clinica_callback_calls (call_hash,conversation_id,lead_id) VALUES(p_call_hash,c.id,lid);
 IF already_open THEN RETURN 'duplicate'; END IF;
 UPDATE public.clinic_leads SET status='new' WHERE id=lid;
 UPDATE public.whatsapp_conversations SET bot_stage='human',unread=true,updated_at=now() WHERE id=c.id;
 UPDATE clinic_private.referral_flows SET state='cancelled',ai_claim=NULL WHERE conversation_id=c.id;
 WITH cancelled AS (
   UPDATE public.whatsapp_outbox o SET state='cancelled' FROM public.whatsapp_messages m
   WHERE m.id=o.message_id AND m.conversation_id=c.id AND o.bot_reply AND o.state='pending' RETURNING o.message_id
 ) UPDATE public.whatsapp_messages SET status='cancelled' WHERE id IN (SELECT message_id FROM cancelled);
 greeting:='שלום, כאן המענה האוטומטי של שרון, מזכירת קליניקה תל אביב. קיבלתי את הבקשה לשיחה חוזרת לגבי ד״ר אנה ברמלי. ' ||
   CASE WHEN trim(c.name)='' THEN 'אפשר לכתוב איך לפנות אליך ומתי נוח לדבר?' ELSE 'מתי נוח לדבר?' END ||
   ' אחזור אליך למספר שממנו התקשרת. אין צורך לשלוח מסמכים או מידע רפואי.';
 PERFORM public.queue_whatsapp_text(c.id,greeting);
 RETURN 'queued';
END $$;
REVOKE ALL ON FUNCTION public.queue_clinica_callback(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_clinica_callback(text,text) TO service_role;

ALTER FUNCTION public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean) RENAME TO receive_whatsapp_before_clinica;
REVOKE ALL ON FUNCTION public.receive_whatsapp_before_clinica(text,text,text,text,timestamptz,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.receive_clinic_whatsapp(p_phone text,p_provider_id text,p_body text,p_type text,p_timestamp timestamptz,p_from_staff boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM clinic_private.clinica_callback_calls x
   JOIN public.clinic_leads l ON l.id=x.lead_id JOIN public.whatsapp_conversations c ON c.id=x.conversation_id
   WHERE c.phone=p_phone AND x.closed_at IS NULL AND l.status<>'closed' AND c.bot_stage='human'
   AND p_timestamp>=date_trunc('second',x.requested_at))
 THEN
   -- Keep staff inbox, message deduplication and STOP handling. Skip the referral bot.
   PERFORM public.receive_clinic_whatsapp_before_referral(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
 ELSE
   PERFORM public.receive_whatsapp_before_clinica(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean) TO service_role;
COMMIT;
