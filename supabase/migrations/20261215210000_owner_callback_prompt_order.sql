DO $migration$
DECLARE
 target regprocedure := 'public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean)'::regprocedure;
 definition text := pg_get_functiondef(target);
 phone_start int := strpos(definition,' ELSIF req.callback_phone IS NULL THEN');
 details_start int := strpos(definition,' ELSIF needs_reason AND coalesce');
 closing_start int := strpos(definition,E' ELSE\n   req.last_question:=''done''');
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) = '5ce0049a39a98d9e9936c020f3efb6c5' THEN RETURN; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) <> '9a081c12b40f9f8629647932843a6725' THEN RAISE EXCEPTION 'Unexpected callback version'; END IF;
 EXECUTE left(definition,phone_start-1) || substr(definition,details_start,closing_start-details_start)
   || substr(definition,phone_start,details_start-phone_start) || substr(definition,closing_start);
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) <> '5ce0049a39a98d9e9936c020f3efb6c5' THEN RAISE EXCEPTION 'Unexpected prompt order'; END IF;
END $migration$;
