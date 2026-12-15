-- Expand only the signed clinic callback entry point. Keep the global referral settings intact.
DO $release$
DECLARE
 target regprocedure;
 definition text;
BEGIN
 target := 'public.queue_clinica_callback(text,text,text)'::regprocedure;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) <> 'ec22c2f8ce9be5801d1ca8d9eaf767ea' THEN
   RAISE EXCEPTION 'Unexpected clinic callback queue version';
 END IF;
 definition := replace(pg_get_functiondef(target),
   ' IF p_phone IS DISTINCT FROM ''972525916393'' THEN RETURN ''disabled''; END IF;', '');
 EXECUTE definition;

 target := 'public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean)'::regprocedure;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) <> '5ce0049a39a98d9e9936c020f3efb6c5' THEN
   RAISE EXCEPTION 'Unexpected clinic intake version';
 END IF;
 definition := replace(pg_get_functiondef(target),
   E' IF p_phone IS DISTINCT FROM ''972525916393'' THEN\n   PERFORM public.receive_whatsapp_before_clinica(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);\n   RETURN;\n END IF;', '');
 EXECUTE definition;
 IF EXISTS (SELECT 1 FROM pg_proc WHERE oid IN (target,'public.queue_clinica_callback(text,text,text)'::regprocedure)
   AND prosrc LIKE '%IF p_phone IS DISTINCT FROM ''972525916393''%') THEN
   RAISE EXCEPTION 'Clinic intake still restricted';
 END IF;

 target := 'clinic_private.notify_owner_test_secretary()'::regprocedure;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) <> '5abac66f8b023abe34016800aa11d955' THEN
   RAISE EXCEPTION 'Unexpected secretary notice version';
 END IF;
 -- The recipient is always the designated staff number, independently of the caller.
 EXECUTE replace(pg_get_functiondef(target),' AND id=NEW.conversation_id','');
END $release$;
