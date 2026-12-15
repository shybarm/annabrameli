BEGIN;
CREATE FUNCTION clinic_private.notify_owner_test_secretary() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
 recipient uuid;
 notice_id uuid;
BEGIN
 SELECT id INTO recipient FROM public.whatsapp_conversations
 WHERE phone='972525916393' AND id=NEW.conversation_id
 AND NOT opted_out AND whatsapp_consent_withdrawn_at IS NULL;
 IF recipient IS NULL THEN RETURN NEW; END IF;
 notice_id:=public.queue_whatsapp_text(recipient,format(
   E'היי שרון,\nהתקבלה בקשה לתור לד״ר אנה ברמלי.\nשם המטופל/ת: %s\nילד/מבוגר: %s\nנייד לחזרה: %s\nהפנייה התקבלה ב־%s (שעון ישראל)',
   coalesce(NEW.full_name,NEW.first_name),
   CASE NEW.age_group WHEN 'child' THEN 'ילד/ה' WHEN 'adult' THEN 'מבוגר/ת' ELSE 'לא צוין' END,
   regexp_replace(NEW.callback_phone,'^972','0'),
   to_char(NEW.requested_at AT TIME ZONE 'Asia/Jerusalem','DD/MM/YYYY HH24:MI')));
 UPDATE public.whatsapp_outbox SET bot_reply=false,
   not_before=greatest(not_before,clock_timestamp()+interval '30 seconds')
 WHERE whatsapp_outbox.message_id=notice_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION clinic_private.notify_owner_test_secretary() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notify_owner_test_secretary AFTER UPDATE OF last_question ON clinic_private.clinica_callback_calls
 FOR EACH ROW WHEN (NEW.last_question='done' AND OLD.last_question IS DISTINCT FROM 'done')
 EXECUTE FUNCTION clinic_private.notify_owner_test_secretary();
COMMIT;
