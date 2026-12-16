-- Keep waiting after requesting an alternate mobile; inbound replies are already logged.
DO $migration$
DECLARE
 target regprocedure := 'public.receive_clinic_whatsapp(text,text,text,text,timestamptz,boolean)'::regprocedure;
 definition text := pg_get_functiondef(target);
 original text := $old$ ELSIF reply ~ '(לנייד הזה|למספר הזה|בטלפון הזה|במספר הזה)'$old$;
 updated text := $new$ ELSIF req.last_question='alternate_phone' THEN
   RETURN;
 ELSIF reply ~ '(לנייד הזה|למספר הזה|בטלפון הזה|במספר הזה)'$new$;
 old_choice text := $old$ ELSIF reply ~ '(מספר|נייד|טלפון) אחר' THEN$old$;
 new_choice text := $new$ ELSIF reply ~ '(מספר|נייד|טלפון)[[:space:]]+אח[רק]([[:space:][:punct:]]|$)' THEN$new$;
BEGIN
 IF strpos(definition,updated)>0 AND strpos(definition,new_choice)>0 THEN RETURN; END IF;
 IF strpos(definition,original)=0 OR strpos(definition,old_choice)=0 THEN
   RAISE EXCEPTION 'Unexpected clinic callback phone handling';
 END IF;
 EXECUTE replace(replace(definition,original,updated),old_choice,new_choice);
END $migration$;
