DO $restore$
DECLARE
 original text := pg_get_functiondef('public.finish_clinic_referral_ai(uuid,uuid,text,text)'::regprocedure);
 inserted text := $old$mid:=public.queue_whatsapp_text(cid,'אין לי מידע מאומת כדי לענות על השאלה הזו. לבקשת מענה מהצוות אפשר לכתוב כאן ״נציג״.');
   UPDATE clinic_private.referral_flows SET state='awaiting_ai_reply',ai_message_id=mid,ai_questions=array_append(array_remove(ai_questions,'service_hold')$old$;
 restored text := $new$UPDATE clinic_private.referral_flows SET state='awaiting_ai_reply',ai_questions=array_append(array_remove(ai_questions,'service_hold')$new$;
BEGIN
 IF strpos(original,inserted)>0 THEN EXECUTE replace(original,inserted,restored);
 ELSIF strpos(original,restored)=0 THEN RAISE EXCEPTION 'Unrecognized service hold handler';
 END IF;
END $restore$;
