DO $migration$
DECLARE
 target regprocedure := 'public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean)'::regprocedure;
 current_hash text;
BEGIN
 SELECT md5(prosrc) INTO STRICT current_hash FROM pg_proc WHERE oid=target;
 IF current_hash = '9a081c12b40f9f8629647932843a6725' THEN RETURN; END IF;
 IF current_hash <> '4cea4c0a0a0415e16034e1b475744322' THEN RAISE EXCEPTION 'Unexpected callback function version'; END IF;
 EXECUTE replace(pg_get_functiondef(target), 'תודה, הפרטים התקבלו אצל צוות המרפאה לשיחת חזרה.', 'מעולה, אני מסיימת כמה דברים ומתקשרת');
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) <> '9a081c12b40f9f8629647932843a6725' THEN
   RAISE EXCEPTION 'Callback text verification failed';
 END IF;
END $migration$;
