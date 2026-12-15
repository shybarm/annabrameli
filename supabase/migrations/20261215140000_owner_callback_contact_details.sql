BEGIN;
ALTER TABLE clinic_private.clinica_callback_calls
 ADD COLUMN patient_context text, ADD COLUMN callback_phone text;
CREATE OR REPLACE FUNCTION public.queue_clinica_callback(p_phone text,p_call_hash text,p_route text) RETURNS text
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
 greeting:=CASE WHEN p_route='tel_aviv' THEN 'היי, ראיתי שחיפשת אותנו בטלפון לגבי ד״ר אנה ברמלי. האם התור לילד או למבוגר?'
 ELSE 'היי, ראיתי שפנית לגבי הוד השרון וביקשת שנבדוק עבורך מועד בתל אביב. האם התור לילד או למבוגר?' END;
 IF prior_form.id IS NOT NULL THEN
   greeting:=CASE WHEN p_route='tel_aviv' THEN 'היי, ראיתי שחיפשת אותנו בטלפון לגבי ד״ר אנה ברמלי.'
     ELSE 'היי, ראיתי שפנית לגבי הוד השרון וביקשת שנבדוק עבורך מועד בתל אביב.' END ||
     ' קיבלנו גם את הפרטים שכתבת בטופס. יש משהו שחשוב לך להוסיף?';
 END IF;
 PERFORM public.queue_whatsapp_text(c.id,greeting);
 RETURN 'queued';
END $$;

CREATE OR REPLACE FUNCTION public.receive_clinic_whatsapp(p_phone text,p_provider_id text,p_body text,p_type text,p_timestamp timestamptz,p_from_staff boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 req clinic_private.clinica_callback_calls;
 reply text:=trim(left(p_body,4000));
 name_answer text:=regexp_replace(btrim(reply, ' .,!?:'), '[[:space:]]+', ' ', 'g');
 candidate text;
 prompt text;
 phone_input text;
 mid uuid;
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
 IF req.last_question='done' THEN RETURN; END IF;
 IF reply ~ '(היא|הוא|אני|בתי|בני|הבת שלי|הבן שלי) (כרגע |עכשיו )?(בצבא|חיילת?|בשירות (חובה|צבאי))([[:space:][:punct:]]|$)' AND reply !~ '(לא בצבא|לא חייל)' THEN
   req.patient_context:=reply;
 END IF;
 IF req.age_group IS NULL THEN
   IF reply ~ '(^| )ל?(ילד|ילדה|תינוק|תינוקת|נער|נערה)([[:space:][:punct:]]|$)' THEN req.age_group:='child';
   ELSIF reply ~ '(^| )ל?(מבוגר|מבוגרת|בוגר|בוגרת)([[:space:][:punct:]]|$)' THEN req.age_group:='adult'; END IF;
 END IF;
 phone_input:=substring(reply from '(?:^|[^0-9])((?:0|[+]972[ -]?|972[ -]?)5[0-9][ -]?[0-9]{3}[ -]?[0-9]{4})(?:$|[^0-9])');
 IF phone_input IS NOT NULL THEN
   req.callback_phone:=regexp_replace(regexp_replace(phone_input,'[^0-9]','','g'),'^0','972');
 ELSIF (req.last_question='phone' AND name_answer IN ('כן','כאן','אליי','אלי','אותו מספר','הזה'))
    OR (reply ~ '(לנייד הזה|למספר הזה|בטלפון הזה|במספר הזה)' AND reply !~ '(לא |אחר)') THEN
   req.callback_phone:=p_phone;
 END IF;
 IF req.reason IS NULL AND ((req.last_question='reason' AND phone_input IS NULL AND name_answer NOT IN ('כן','לא')) OR reply ~ '(אלרג|בוטנ|פריח|נזלת|אסתמה|גרד|בדיק|אורטיקריה|רגישות|אקזמה|כאב|נפיחות|שיעול|אטופיק|תגר|בגלל)') THEN req.reason:=reply; END IF;
 IF req.full_name IS NULL THEN
   IF req.patient_context IS NULL AND reply !~ '(לבת|לבן|לבני|לבתי|שלי היא|שלי הוא)' THEN
     candidate:=substring(reply from '(?:שמי|קוראים לי) +([א-תA-Za-z״׳''-]+(?: +[א-תA-Za-z״׳''-]+)?)');
   END IF;
   candidate:=coalesce(substring(reply from '(?:שם המטופלת|שם המטופל|קוראים לה|קוראים לו|שמו|שמה) +([א-תA-Za-z״׳''-]+(?: +[א-תA-Za-z״׳''-]+)?)'),candidate);
   IF candidate IS NULL AND req.last_question IN ('name','surname')
    AND name_answer ~ '^[א-תA-Za-z״׳''-]+( [א-תA-Za-z״׳''-]+){0,3}$'
    AND name_answer !~ '^(היי|תודה|בוקר טוב|ערב טוב|שלום וברכה)$'
    AND (name_answer <> 'שלום' OR req.last_question='surname')
    AND name_answer !~ '(^| )(תור|בדיקה|בדיקת|לבדיקת|אלרגיה|ייעוץ|לייעוץ|לילד|לילדה|למבוגר|למבוגרת|בשביל|עבור|רוצה|צריך)( |$)' THEN
     candidate:=name_answer;
   END IF;
   IF candidate IS NULL AND (req.last_question IS NULL OR req.last_question IN ('phone','age'))
    AND coalesce(req.full_name,req.first_name) IS NULL
    AND name_answer NOT IN ('כן','לא','כאן','אחר','אחרת','אליי','אלי','הזה','אותו מספר','לא יודעת','לא יודע','שלום','שלום רב','ערב טוב','בוקר טוב')
    AND reply ~ '^[א-תA-Za-z״׳''-]+( +[א-תA-Za-z״׳''-]+){0,3}$'
    AND reply !~ '(צבא|חייל|טלפון|מספר|נייד|מבוגרת|בוגר|בדיק|אחר|בוטנ|רגישות|אסתמה|אטופיק|אקזמה|שיעול|נפיחות|תגר)'
    AND reply !~ '(שלי|בשביל|ייעוץ|תור|אלרג|בדיק|ילד|מבוגר|לבת|לבן|עצמי|עבור|אמא|אבא|תודה|רוצה|צריך|לבני|לבתי|היי|פריח|כאב|סובל|קושי|תינוק|נער|נזלת|גרד|שיעול)' THEN candidate:=reply; END IF;
   IF candidate IS NOT NULL THEN
     IF req.last_question='surname' AND req.first_name IS NOT NULL THEN
       req.full_name:=CASE WHEN candidate LIKE req.first_name||' %' THEN candidate ELSE req.first_name||' '||candidate END;
     ELSIF position(' ' in candidate)>0 THEN req.full_name:=candidate;
     ELSE req.first_name:=candidate; END IF;
   END IF;
 END IF;
 IF req.age_group IS NULL AND req.patient_context IS NULL THEN
   req.last_question:='age'; prompt:='האם התור לילד או למבוגר?';
 ELSIF req.callback_phone IS NULL THEN
   prompt:=CASE WHEN req.last_question='phone' THEN 'לאיזה מספר נייד אפשר לחזור? אם זה המספר שממנו כתבתם, אפשר לענות ״כן״.'
     ELSE 'אפשר לחזור לנייד הזה, או שעדיף מספר אחר?' END;
   req.last_question:='phone';
 ELSIF req.reason IS NULL THEN
   req.last_question:='reason'; prompt:='לגבי איזו אלרגיה או בעיה תרצו להתייעץ?';
 ELSIF coalesce(req.full_name,req.first_name) IS NULL THEN
   req.last_question:='name'; prompt:='איזה שם מטופל או מטופלת לרשום לשרון?';
 ELSE
   req.last_question:='done'; prompt:='תודה, הפרטים התקבלו אצל צוות המרפאה לשיחת חזרה.';
   PERFORM public.record_clinic_lead(p_phone,'','','פרטים לשיחת חזרה | קליניקה תל אביב',
     'שם המטופל/ת: '||coalesce(req.full_name,req.first_name)||chr(10)||'נייד לחזרה: '||req.callback_phone||
     chr(10)||'סיבת הפנייה: '||req.reason||chr(10)||'עבור: '||
     coalesce(req.patient_context,CASE WHEN req.age_group='child' THEN 'ילד/ה' ELSE 'מבוגר/ת' END),
     'whatsapp','clinica-intake:'||req.call_hash,now(),
     jsonb_build_object('route',req.route,'age_group',req.age_group,'callback_phone',req.callback_phone));
 END IF;
 WITH stale AS (
   UPDATE public.whatsapp_outbox SET state='cancelled' WHERE message_id=req.pending_prompt AND state='pending' RETURNING message_id
 ) UPDATE public.whatsapp_messages SET status='cancelled' WHERE id IN (SELECT message_id FROM stale);
 mid:=public.queue_whatsapp_text(req.conversation_id,prompt);
 UPDATE public.whatsapp_outbox SET not_before=greatest(not_before,clock_timestamp()+interval '25 seconds') WHERE message_id=mid;
 UPDATE clinic_private.clinica_callback_calls SET full_name=req.full_name, first_name=req.first_name,
 reason=req.reason, patient_context=req.patient_context, callback_phone=req.callback_phone, age_group=req.age_group,last_question=req.last_question,pending_prompt=mid WHERE call_hash=req.call_hash;
END $$;
COMMIT;
