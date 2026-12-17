-- Route website and direct WhatsApp requests into the *existing* Tel Aviv
-- intake. No synthetic phone calls, no new staff numbers, no historical sends.
-- Only the done transition in notify_owner_test_secretary notifies Sharon.
CREATE OR REPLACE FUNCTION clinic_private.tlv_intent(body text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(
   body ~* '(^|[[:space:][:punct:]])[בל]?(תל[[:space:]־-]*אביב|ת[״"]א|tel[ -]?aviv)([[:space:][:punct:]]|$)'
   AND body !~* '(לא|בלי|במקום|לא רוצה|לא מעוניינ[ת]?) +[בל]?(תל[[:space:]־-]*אביב|ת[״"]א|tel[ -]?aviv)'
   AND body !~ '(הסר|הסרה|עצור|נציג אנושי|לא מעוניי?נ|ביטול|לבטל|גר[ה]? בתל|מתגורר[ת]? בתל)'
   AND body !~ 'הוד[ -]השרון', false)
$$;
REVOKE ALL ON FUNCTION clinic_private.tlv_intent(text) FROM PUBLIC,anon,authenticated;

-- The conversation is locked before changing bot state. Cancel only unsent
-- automated replies, never staff messages or a notice already sent to Sharon.
CREATE OR REPLACE FUNCTION clinic_private.stop_referrals_for_intake(cid uuid)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 UPDATE clinic_private.referral_flows SET state='cancelled',ai_claim=NULL
 WHERE conversation_id=cid AND state NOT IN ('completed','cancelled');
 WITH stale AS (
  UPDATE public.whatsapp_outbox o SET state='cancelled' FROM public.whatsapp_messages m
  WHERE m.id=o.message_id AND m.conversation_id=cid AND o.bot_reply AND o.state='pending'
    AND m.message_type<>'service_notice' RETURNING o.message_id
 ) UPDATE public.whatsapp_messages SET status='cancelled' WHERE id IN (SELECT message_id FROM stale);
END $$;
REVOKE ALL ON FUNCTION clinic_private.stop_referrals_for_intake(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION clinic_private.start_tlv_intake(
 cid uuid, lid uuid, request_key text, requested timestamptz, from_form boolean)
RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
 k text:=encode(sha256(convert_to(request_key,'UTF8')),'hex');
 mid uuid;
BEGIN
 IF lid IS NULL OR cid IS NULL THEN RETURN 'invalid'; END IF;
 IF EXISTS(SELECT FROM clinic_private.clinica_callback_calls WHERE call_hash=k
   OR (conversation_id=cid AND closed_at IS NULL)) THEN RETURN 'duplicate'; END IF;
 PERFORM clinic_private.stop_referrals_for_intake(cid);
 INSERT INTO clinic_private.clinica_callback_calls(call_hash,conversation_id,lead_id,route,requested_at)
 VALUES(k,cid,lid,'tel_aviv',least(requested,now()));
 UPDATE public.clinic_leads SET status='new' WHERE id=lid;
 UPDATE public.whatsapp_conversations SET bot_stage='human',unread=true,updated_at=now()
 WHERE id=cid;
 -- A contact form can be submitted by a parent. Ask who the patient is
 -- instead of assuming the submitter is the person being treated.
 IF from_form THEN
   mid:=public.queue_whatsapp_text(cid,'שלום, קיבלנו את הפנייה למרפאת תל אביב של ד״ר אנה ברמלי. שרון תחזור אליכם לאחר קבלת הפרטים. האם התור לילד או למבוגר?');
   UPDATE clinic_private.clinica_callback_calls SET last_question='age',pending_prompt=mid WHERE call_hash=k;
 END IF;
 RETURN 'queued';
END $$;
REVOKE ALL ON FUNCTION clinic_private.start_tlv_intake(uuid,uuid,text,timestamptz,boolean) FROM PUBLIC,anon,authenticated;

-- Called only from the authenticated Green API receiver. Return true when
-- this helper already archived the message, false to keep the normal receiver.
CREATE OR REPLACE FUNCTION clinic_private.route_wa_location(
 p_phone text,p_provider_id text,p_body text,p_timestamp timestamptz)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
 c public.whatsapp_conversations;
 lid uuid; mid uuid; city_prompt uuid;
 msg text:=trim(left(p_body,4000));
 private_entry boolean:=msg ~* '[(]PR0[01][)]$';
 tel_aviv boolean:=clinic_private.tlv_intent(msg);
 hod boolean:=msg ~ 'הוד[ -]השרון';
 allowed boolean;
BEGIN
 IF EXISTS(SELECT FROM public.whatsapp_messages WHERE provider_id=p_provider_id) THEN RETURN true; END IF;
 SELECT * INTO c FROM public.whatsapp_conversations WHERE phone=p_phone FOR UPDATE;
 IF c.id IS NOT NULL THEN
   IF c.opted_out OR c.whatsapp_consent_withdrawn_at IS NOT NULL OR EXISTS(
     SELECT FROM clinic_private.clinica_callback_calls WHERE conversation_id=c.id AND closed_at IS NULL
   ) THEN RETURN false; END IF;
   -- Digits select a clinic only in response to our own recent city prompt.
   SELECT id INTO city_prompt FROM public.whatsapp_messages m
   WHERE m.conversation_id=c.id AND m.direction='outgoing' AND m.message_type='clinic_location'
    AND m.created_at BETWEEN p_timestamp-interval '24 hours' AND p_timestamp+interval '1 second'
    AND m.status NOT IN ('cancelled','failed','noAccount')
    AND NOT EXISTS(SELECT FROM public.whatsapp_messages later WHERE later.conversation_id=c.id
      AND later.direction='outgoing' AND later.message_type<>'service_notice' AND later.created_at>m.created_at)
   ORDER BY m.created_at DESC LIMIT 1;
 END IF;
 IF city_prompt IS NOT NULL THEN
   tel_aviv:=tel_aviv OR msg='1';
   hod:=hod OR msg='2';
 END IF;
 IF NOT private_entry AND NOT tel_aviv AND city_prompt IS NULL THEN RETURN false; END IF;
 IF lower(msg) IN ('הסר','עצור','הסרה','stop','unsubscribe','ביטול','נציג','נציג אנושי','מענה אנושי','בן אדם','human') THEN
   RETURN false;
 END IF;
 SELECT true INTO allowed FROM clinic_private.referral_settings WHERE singleton AND enabled
   AND public_started_at IS NOT NULL AND p_timestamp>=public_started_at AND (NOT test_mode OR test_phone=p_phone);
 IF allowed IS NOT TRUE THEN RETURN false; END IF;
 IF c.id IS NULL THEN
   INSERT INTO public.whatsapp_conversations(phone) VALUES(p_phone) ON CONFLICT(phone) DO NOTHING;
   SELECT * INTO STRICT c FROM public.whatsapp_conversations WHERE phone=p_phone FOR UPDATE;
   IF c.opted_out OR c.whatsapp_consent_withdrawn_at IS NOT NULL THEN RETURN false; END IF;
 END IF;
 IF EXISTS(SELECT FROM public.whatsapp_messages WHERE provider_id=p_provider_id) THEN RETURN true; END IF;
 IF tel_aviv THEN
   -- Conversation trigger already created the lead. Let the existing parser
   -- retain the first inbound message and use any details it already includes.
   SELECT id INTO STRICT lid FROM public.clinic_leads WHERE phone=public.clinic_lead_phone(p_phone);
   PERFORM clinic_private.start_tlv_intake(c.id,lid,'wa-location:'||p_provider_id,p_timestamp,false);
   RETURN false;
 END IF;
 PERFORM public.receive_clinic_whatsapp_before_referral(p_phone,p_provider_id,p_body,'text',p_timestamp,false);
 SELECT id INTO mid FROM public.whatsapp_messages WHERE provider_id=p_provider_id AND conversation_id=c.id;
 IF mid IS NULL THEN RETURN true; END IF;
 PERFORM clinic_private.stop_referrals_for_intake(c.id);
 IF city_prompt IS NOT NULL THEN
   UPDATE public.whatsapp_messages SET message_type='clinic_location_answered' WHERE id=city_prompt;
 END IF;
 IF hod AND city_prompt IS NOT NULL THEN
   -- Keep the original Hod Hasharon opening and returning-customer guards.
   INSERT INTO clinic_private.referral_flows(conversation_id,source,state,due_at,created_at,ai_input_id,ai_questions)
   SELECT c.id,'whatsapp_inbound','ai_pending',now(),least(p_timestamp,now()),mid,ARRAY['phone_opening']
   WHERE c.bot_started_at IS NULL AND EXISTS(SELECT FROM clinic_private.referral_settings WHERE singleton AND ai_enabled)
   ON CONFLICT(conversation_id) DO NOTHING;
   IF FOUND THEN
     UPDATE public.whatsapp_conversations SET bot_started_at=now(),whatsapp_consent_at=now(),
       whatsapp_consent_scope='inbound_service_reply' WHERE id=c.id;
   END IF;
   PERFORM clinic_private.queue_closed_notice(c.id);
 ELSIF private_entry OR city_prompt IS NULL THEN
   mid:=public.queue_whatsapp_text(c.id,'שלום, כאן מרפאת ד״ר אנה ברמלי. לאיזו מרפאה תרצו לפנות? אפשר לכתוב 1 לתל אביב או 2 להוד השרון.');
   UPDATE public.whatsapp_messages SET message_type='clinic_location' WHERE id=mid;
 ELSE
   -- An ambiguous response is left for staff, never interpreted as consent.
   UPDATE public.whatsapp_conversations SET unread=true,bot_stage='human' WHERE id=c.id;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION clinic_private.route_wa_location(text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;

-- The immutable event is saved before schedule_clinic_contact is called.
-- Match the submitted content and phone, never just a historical UTM.
CREATE OR REPLACE FUNCTION clinic_private.try_tlv_contact(
 p_phone text,p_subject text,p_message text)
RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
 f public.clinic_lead_events;
 c public.whatsapp_conversations;
 note text:=concat_ws(' ',p_subject,p_message);
BEGIN
 SELECT e.* INTO f FROM public.clinic_lead_events e JOIN public.clinic_leads l ON l.id=e.lead_id
 WHERE l.phone=public.clinic_lead_phone(p_phone) AND e.source_key LIKE 'contact-form:%'
 AND e.occurred_at BETWEEN now()-interval '15 minutes' AND now()
 AND coalesce(e.subject,'')=coalesce(p_subject,'') AND left(coalesce(e.body,''),2000)=coalesce(p_message,'')
 ORDER BY e.occurred_at DESC LIMIT 1;
 IF NOT clinic_private.tlv_intent(note) AND NOT (
    coalesce(f.metadata#>>'{attribution,labels,utm_campaign}','')='oit_tel_aviv'
    AND note !~ '(הוד[ -]השרון|לא |ביטול|לבטל|הסר)'
 ) THEN RETURN NULL; END IF;
 IF f.id IS NULL OR p_phone !~ '^9725[0-9]{8}$' THEN RETURN 'ineligible'; END IF;
 IF NOT EXISTS(SELECT FROM clinic_private.referral_settings WHERE singleton AND enabled AND (NOT test_mode OR test_phone=p_phone))
 THEN RETURN 'disabled'; END IF;
 INSERT INTO public.whatsapp_conversations(phone,source) VALUES(p_phone,'contact_form') ON CONFLICT(phone) DO NOTHING;
 SELECT * INTO STRICT c FROM public.whatsapp_conversations WHERE phone=p_phone FOR UPDATE;
 IF c.opted_out OR c.whatsapp_consent_withdrawn_at IS NOT NULL THEN RETURN 'suppressed'; END IF;
 RETURN clinic_private.start_tlv_intake(c.id,f.lead_id,f.source_key,f.occurred_at,true);
END $$;
REVOKE ALL ON FUNCTION clinic_private.try_tlv_contact(text,text,text) FROM PUBLIC,anon,authenticated;

-- Preserve existing parser, staff handoff trigger, service hours and RPC grants.
DO $migration$
DECLARE
 receiver regprocedure:='public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean)'::regprocedure;
 contact regprocedure:='public.schedule_clinic_contact(text,text,text,text)'::regprocedure;
 waitlist regprocedure:='public.register_whatsapp_waitlist(text,text,uuid,boolean)'::regprocedure;
 definition text;
BEGIN
 IF strpos(pg_get_functiondef(receiver),'clinic_private.route_wa_location(')>0 AND
    strpos(pg_get_functiondef(contact),'clinic_private.try_tlv_contact(')>0 AND
    strpos(pg_get_functiondef(waitlist),'clinic_private.start_tlv_intake(')>0 THEN RETURN; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=receiver)<>'ab08dd42cf88356ff024a45f2fa8f0c0'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=waitlist)<>'cf4fdb8773bc48514302ea8a439cbae7'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=contact)<>'b08b6de8ebba90a49d2e66ea949757f2' THEN
   RAISE EXCEPTION 'Unexpected callback or contact version';
 END IF;
 definition:=replace(pg_get_functiondef(receiver),' SELECT x.* INTO req FROM clinic_private.clinica_callback_calls x',
 $entry$ IF NOT p_from_staff AND p_type='text' AND p_phone ~ '^[1-9][0-9]{7,14}$'
    AND length(p_provider_id) BETWEEN 1 AND 200 AND p_timestamp IS NOT NULL AND coalesce(reply,'')<>'' THEN
   IF clinic_private.route_wa_location(p_phone,p_provider_id,p_body,p_timestamp) THEN RETURN; END IF;
 END IF;
 SELECT x.* INTO req FROM clinic_private.clinica_callback_calls x$entry$);
 definition:=replace(definition,'candidate:=nullif(trim(regexp_replace(candidate,',
 $candidate$IF clinic_private.tlv_intent(candidate) THEN candidate:=NULL; END IF;
   candidate:=nullif(trim(regexp_replace(candidate,$candidate$);
 definition:=replace(definition,'מעולה, אני מסיימת כמה דברים ומתקשרת','תודה, הפרטים התקבלו. שרון תחזור אליכם טלפונית לתיאום התור בתל אביב.');
 EXECUTE definition;
 definition:=replace(pg_get_functiondef(contact),' result:=public.schedule_clinic_referral(',
 $entry$ result:=clinic_private.try_tlv_contact(p_phone,p_subject,p_message);
 IF result IS NOT NULL THEN RETURN result; END IF;
 IF EXISTS(SELECT FROM clinic_private.clinica_callback_calls a JOIN public.whatsapp_conversations c ON c.id=a.conversation_id
   WHERE c.phone=p_phone AND a.closed_at IS NULL) THEN RETURN 'duplicate'; END IF;
 result:=public.schedule_clinic_referral($entry$);
 EXECUTE definition;
 -- Waitlist registration runs only after consent and its immutable form event.
 definition:=replace(pg_get_functiondef(waitlist),' IF c.bot_started_at IS NOT NULL OR EXISTS(',
 $entry$ DECLARE
   form public.clinic_lead_events;
 BEGIN
   SELECT e.* INTO form FROM public.clinic_lead_events e JOIN public.clinic_leads l ON l.id=e.lead_id
   WHERE l.phone=public.clinic_lead_phone(p_phone) AND e.source_key LIKE 'waitlist-form:%'
    AND e.occurred_at BETWEEN now()-interval '15 minutes' AND now()
    AND trim(e.metadata->>'submitted_name')=trim(p_name)
   ORDER BY e.occurred_at DESC LIMIT 1;
   IF FOUND AND (clinic_private.tlv_intent(form.metadata->>'clinic_name')
     OR clinic_private.tlv_intent(form.body)
     OR (form.metadata#>>'{attribution,labels,utm_campaign}'='oit_tel_aviv'
         AND coalesce(form.metadata->>'clinic_name','') !~ 'הוד[ -]השרון'
         AND coalesce(form.body,'') !~ '(הוד[ -]השרון|לא |ביטול|לבטל|הסר)')) THEN
     IF EXISTS(SELECT FROM clinic_private.referral_settings WHERE singleton AND enabled AND (NOT test_mode OR test_phone=p_phone)) THEN
       PERFORM clinic_private.start_tlv_intake(c.id,form.lead_id,form.source_key,form.occurred_at,true);
     END IF;
     RETURN c.id;
   END IF;
 END;
 IF c.bot_started_at IS NOT NULL OR EXISTS($entry$);
 EXECUTE definition;
END $migration$;
