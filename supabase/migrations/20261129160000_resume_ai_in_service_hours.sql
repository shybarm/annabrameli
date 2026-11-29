BEGIN;
-- Do not classify an overnight message before its service window. In particular,
-- an unresolved administrative question must not cancel tomorrow's continuation.
DO $patch$
DECLARE original text; body text;
BEGIN
 original:=pg_get_functiondef('public.claim_clinic_referral_ai()'::regprocedure);
 body:=replace(original, ' AND r.state=''ai_pending'' AND',
 ' AND clinic_private.conversation_reply_time(w.id,now())<=now() AND r.state=''ai_pending'' AND');
 IF body=original THEN RAISE EXCEPTION 'AI claim service gate anchor missing'; END IF;
 body:=replace(body,'''conversation_id'',cid,''claim'',ticket','''service_resume_v2'',true,''conversation_id'',cid,''claim'',ticket');
 body:=replace(body,'''asked'',f.ai_questions','''asked'',array_remove(f.ai_questions,''service_hold'')');
 EXECUTE body;

 original:=pg_get_functiondef('public.receive_clinic_whatsapp_before_inbound(text,text,text,text,timestamptz,boolean)'::regprocedure);
 body:=replace(original, ' IF f.state IN (''ai_pending'',''offer_scheduled'') OR', $new$
 IF f.state='ai_pending' THEN
  IF p_timestamp<f.created_at OR p_timestamp<(SELECT created_at FROM public.whatsapp_messages WHERE id=f.ai_input_id) THEN RETURN; END IF;
  UPDATE clinic_private.referral_flows SET ai_input_id=(SELECT id FROM public.whatsapp_messages WHERE provider_id=p_provider_id),ai_claim=NULL,ai_claimed_at=NULL WHERE conversation_id=cid;
  RETURN;
 END IF;
 IF f.state='offer_scheduled' OR$new$);
 IF body=original THEN RAISE EXCEPTION 'Pending input anchor missing'; END IF;
 body:=replace(body, ' IF NOT EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE id=CASE WHEN f.state',
 ' IF NOT (''service_hold''=ANY(f.ai_questions)) AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE id=CASE WHEN f.state');
 EXECUTE body;

 original:=pg_get_functiondef('public.finish_clinic_referral_ai(uuid,uuid,text,text)'::regprocedure);
 body:=replace(original, ' UPDATE clinic_private.referral_flows SET ai_last_origin=', $new$
 -- A job claimed just before closing is reclassified in the morning using its
 -- saved input. No stale decision or outgoing message is committed at night.
 IF clinic_private.conversation_reply_time(cid,now())>now() THEN
  UPDATE clinic_private.referral_flows SET ai_claim=NULL,ai_claimed_at=NULL WHERE conversation_id=cid;
  PERFORM clinic_private.queue_closed_notice(cid);
  RETURN;
 END IF;
 IF p_action IN ('hold','service_question') THEN
  IF p_action='service_question' AND NOT ('consent_reply'=ANY(f.ai_questions) OR 'closing_reply'=ANY(f.ai_questions)) THEN
   mid:=public.queue_whatsapp_text(cid,'באיזו בדיקה מדובר?');
   UPDATE clinic_private.referral_flows SET state='awaiting_ai_reply',ai_message_id=mid,ai_claim=NULL,ai_claimed_at=NULL WHERE conversation_id=cid;
  ELSE
   -- Preserve consent/intake context without fabricating an answer or a handoff.
   UPDATE clinic_private.referral_flows SET state='awaiting_ai_reply',ai_questions=array_append(array_remove(ai_questions,'service_hold'),'service_hold'),ai_claim=NULL,ai_claimed_at=NULL WHERE conversation_id=cid;
  END IF;
  RETURN;
 END IF;
 UPDATE clinic_private.referral_flows SET ai_last_origin=$new$);
 IF body=original THEN RAISE EXCEPTION 'AI completion anchor missing'; END IF;
 EXECUTE body;
END $patch$;
-- No patient backfill, queue drain, settings changes or external calls.
COMMIT;
