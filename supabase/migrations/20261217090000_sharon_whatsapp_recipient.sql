-- Only the staff summary changes destination. Preserve patient and QA routes.
DO $migration$
DECLARE
  target regprocedure := 'clinic_private.notify_owner_test_secretary()'::regprocedure;
  definition text;
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = target) <> 'b8881a154a59d6f9b4a0c8b30c192937' THEN
    RAISE EXCEPTION 'Unexpected secretary notification function version';
  END IF;

  INSERT INTO public.whatsapp_conversations (phone, name, bot_stage)
  VALUES ('97235331755', 'שרון', 'human')
  ON CONFLICT (phone) DO NOTHING;

  IF NOT EXISTS (
    SELECT 1 FROM public.whatsapp_conversations
    WHERE phone = '97235331755' AND NOT opted_out AND whatsapp_consent_withdrawn_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Secretary recipient cannot receive WhatsApp notices';
  END IF;

  definition := pg_get_functiondef(target);
  EXECUTE replace(definition, 'phone=''972525916393''', 'phone=''97235331755''');
END
$migration$;
