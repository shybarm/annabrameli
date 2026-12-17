DO $migration$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'clinic_private.notify_owner_test_secretary()'::regprocedure) <> '5d27f11374fc400fb310508b54f4003d' THEN
    RAISE EXCEPTION 'Unexpected secretary notification function version';
  END IF;
  CREATE OR REPLACE FUNCTION clinic_private.notify_owner_test_secretary() RETURNS trigger
  LANGUAGE plpgsql SET search_path='' AS $body$
DECLARE
 recipient uuid;
 notice_id uuid;
BEGIN
 SELECT id INTO recipient FROM public.whatsapp_conversations
 WHERE phone='97235331755'
 AND NOT opted_out AND whatsapp_consent_withdrawn_at IS NULL;
 IF recipient IS NULL THEN RETURN NEW; END IF;
 notice_id:=public.queue_whatsapp_text(recipient,format(
   E'היי שרון,\nהתקבלה בקשה לתור לד״ר אנה ברמלי.\nשם המטופל/ת: %s\nילד/מבוגר: %s\nסוג האלרגיה כפי שנמסר: %s\nנייד לחזרה: %s\nהפנייה התקבלה ב־%s (שעון ישראל)',
   coalesce(NEW.full_name,NEW.first_name),
   CASE NEW.age_group WHEN 'child' THEN 'ילד/ה' WHEN 'adult' THEN 'מבוגר/ת' ELSE 'לא צוין' END,
   coalesce(nullif(btrim(NEW.reason), ''), 'לא נמסר'),
   regexp_replace(NEW.callback_phone,'^972','0'),
   to_char(NEW.requested_at AT TIME ZONE 'Asia/Jerusalem','DD/MM/YYYY HH24:MI')));
 UPDATE public.whatsapp_outbox SET bot_reply=false,
   not_before=greatest(not_before,clock_timestamp()+interval '30 seconds')
 WHERE whatsapp_outbox.message_id=notice_id;
 RETURN NEW;
END $body$;
END
$migration$;
