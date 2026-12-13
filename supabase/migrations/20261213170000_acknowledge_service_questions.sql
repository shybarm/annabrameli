BEGIN;
DO $patch$
DECLARE
 original text := pg_get_functiondef('public.finish_clinic_referral_ai(uuid,uuid,text,text)'::regprocedure);
 anchor text := 'UPDATE clinic_private.referral_flows SET state=''awaiting_ai_reply'',ai_questions=array_append(array_remove(ai_questions,''service_hold'')';
 patched text;
BEGIN
 patched := replace(original, anchor, $new$mid:=public.queue_whatsapp_text(cid,'אין לי מידע מאומת כדי לענות על השאלה הזו. לבקשת מענה מהצוות אפשר לכתוב כאן ״נציג״.');
   UPDATE clinic_private.referral_flows SET state='awaiting_ai_reply',ai_message_id=mid,ai_questions=array_append(array_remove(ai_questions,'service_hold')$new$);
 IF patched=original THEN RAISE EXCEPTION 'Expected service hold branch missing'; END IF;
 EXECUTE patched;
END $patch$;
COMMIT;
