BEGIN;
ALTER TABLE clinic_private.referral_flows ADD COLUMN form_context jsonb;

CREATE FUNCTION public.schedule_clinic_contact(p_phone text,p_name text,p_subject text,p_message text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result text; cid uuid;
BEGIN
 result:=public.schedule_clinic_referral(p_phone,p_name,'contact_form');
 IF result='scheduled' AND length(trim(coalesce(p_subject,'')||coalesce(p_message,'')))>0 THEN
  SELECT id INTO cid FROM public.whatsapp_conversations WHERE phone=p_phone FOR UPDATE;
  UPDATE clinic_private.referral_flows SET form_context=jsonb_build_object('subject',left(coalesce(p_subject,''),200),'message',left(coalesce(p_message,''),2000)) WHERE conversation_id=cid AND state='scheduled';
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.schedule_clinic_contact(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_clinic_contact(text,text,text,text) TO service_role;

ALTER FUNCTION public.queue_due_clinic_referrals() RENAME TO queue_due_clinic_referrals_before_form_context;
REVOKE ALL ON FUNCTION public.queue_due_clinic_referrals_before_form_context() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.queue_due_clinic_referrals() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;
BEGIN
 FOR cid IN SELECT w.id FROM public.whatsapp_conversations w JOIN clinic_private.referral_flows f ON f.conversation_id=w.id
 JOIN clinic_private.referral_settings s ON s.singleton
 WHERE f.state='scheduled' AND f.form_context IS NOT NULL AND f.due_at<=now()
 AND s.enabled AND s.ai_enabled AND (NOT s.test_mode OR s.test_phone=w.phone)
 AND NOT w.opted_out AND w.whatsapp_consent_withdrawn_at IS NULL
 AND clinic_private.conversation_reply_time(w.id,now())<=now()
 FOR UPDATE OF w SKIP LOCKED LOOP
  UPDATE clinic_private.referral_flows SET state='ai_pending',ai_questions=ARRAY['phone_opening'],ai_claim=NULL,ai_claimed_at=NULL,
   ai_input_id=(SELECT m.id FROM public.whatsapp_messages m WHERE m.conversation_id=cid AND m.direction='incoming' AND m.created_at>=(SELECT created_at FROM clinic_private.referral_flows WHERE conversation_id=cid) ORDER BY m.created_at DESC,m.id DESC LIMIT 1) WHERE conversation_id=cid;
 END LOOP;
 PERFORM public.queue_due_clinic_referrals_before_form_context();
END $$;
REVOKE ALL ON FUNCTION public.queue_due_clinic_referrals() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_due_clinic_referrals() TO service_role;

DO $patch$
DECLARE original text; body text;
BEGIN
 original:=pg_get_functiondef('public.queue_due_clinic_referrals_before_offer()'::regprocedure);
 body:=replace(original,'r.state=''scheduled'' AND r.due_at<=now()', 'r.state=''scheduled'' AND r.form_context IS NULL AND r.due_at<=now()');
 IF body=original THEN RAISE EXCEPTION 'Legacy opening anchor missing'; END IF;
 EXECUTE body;
 original:=pg_get_functiondef('public.claim_clinic_referral_ai()'::regprocedure);
 body:=replace(original,'''service_resume_v2'',true', '''form_context'',f.form_context,''form_opening'',(f.form_context IS NOT NULL AND f.welcome_id IS NULL),''service_resume_v2'',true');
 IF body=original THEN RAISE EXCEPTION 'Service-hours migration required'; END IF;
 EXECUTE body;
END $patch$;

-- One atomic completion: the classifier chooses only reviewed routing actions.
-- Personalization is a bounded exact excerpt of the form, never generated advice.
CREATE FUNCTION public.finish_clinic_contact_ai(p_conversation uuid,p_claim uuid,p_action text,p_origin text,p_topic text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f clinic_private.referral_flows%ROWTYPE; mid uuid; topic text; greeting text;
BEGIN
 PERFORM 1 FROM public.whatsapp_conversations WHERE id=p_conversation FOR UPDATE;
 SELECT * INTO f FROM clinic_private.referral_flows WHERE conversation_id=p_conversation;
 IF NOT FOUND OR f.state<>'ai_pending' OR f.ai_claim IS DISTINCT FROM p_claim OR p_claim IS NULL THEN RETURN; END IF;
 IF f.form_context IS NULL OR f.welcome_id IS NOT NULL THEN RAISE EXCEPTION 'Not a form opening'; END IF;
 topic:=trim(coalesce(p_topic,''));
 IF length(topic) NOT BETWEEN 3 AND 100 OR topic ~ '[[:cntrl:]<>]' OR topic ~ 'https?://|[0-9]{6}|@'
 OR NOT (strpos(coalesce(f.form_context->>'message',''),topic)>0 OR strpos(coalesce(f.form_context->>'subject',''),topic)>0) THEN
  -- Refuse ungrounded summaries; a later worker can retry, no generic questionnaire.
  RETURN;
 END IF;
 PERFORM public.finish_clinic_referral_ai(p_conversation,p_claim,p_action,p_origin);
 SELECT ai_message_id INTO mid FROM clinic_private.referral_flows WHERE conversation_id=p_conversation AND state<>'ai_pending';
 greeting:='היי, כאן מרפאת ד״ר אנה ברמלי. קיבלנו את הפנייה שלך לגבי '||topic||'.';
 IF mid IS NOT NULL AND mid IS DISTINCT FROM f.ai_message_id THEN
  UPDATE public.whatsapp_messages SET body=greeting||chr(10)||body WHERE id=mid AND status='pending';
  UPDATE clinic_private.referral_flows SET welcome_id=mid WHERE conversation_id=p_conversation;
 ELSIF p_action='hold' AND EXISTS(SELECT 1 FROM clinic_private.referral_flows WHERE conversation_id=p_conversation AND state='awaiting_ai_reply') THEN
  mid:=public.queue_whatsapp_text(p_conversation,greeting);
  UPDATE clinic_private.referral_flows SET welcome_id=mid,ai_message_id=mid WHERE conversation_id=p_conversation;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.finish_clinic_contact_ai(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_clinic_contact_ai(uuid,uuid,text,text,text) TO service_role;
COMMIT;
