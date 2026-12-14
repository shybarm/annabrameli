BEGIN;
DO $patch$
DECLARE original text := pg_get_functiondef('public.finish_clinic_contact_ai(uuid,uuid,text,text,text)'::regprocedure);
BEGIN
 IF strpos(original,$old$greeting:='היי, כאן מרפאת ד״ר אנה ברמלי. קיבלנו את הפנייה שלך לגבי '||topic||'.';$old$)=0 THEN RAISE EXCEPTION 'Missing anchor in public.finish_clinic_contact_ai(uuid,uuid,text,text,text)'; END IF;
 EXECUTE replace(original,$old$greeting:='היי, כאן מרפאת ד״ר אנה ברמלי. קיבלנו את הפנייה שלך לגבי '||topic||'.';$old$,$new$greeting:='היי, כאן מרפאת ד״ר אנה ברמלי. תודה שפנית אלינו.';$new$);
END $patch$;
DO $patch$
DECLARE original text := pg_get_functiondef('clinic_private.schedule_referral_offer(uuid)'::regprocedure);
BEGIN
 IF strpos(original,$old$אין לנו ככ זמינות תורים אבל אני שנייה אני בודק אולי בכל זאת יש תור פנוי...$old$)=0 THEN RAISE EXCEPTION 'Missing anchor in clinic_private.schedule_referral_offer(uuid)'; END IF;
 EXECUTE replace(original,$old$אין לנו ככ זמינות תורים אבל אני שנייה אני בודק אולי בכל זאת יש תור פנוי...$old$,$new$הזמינות לתורים אצל ד״ר ברמלי כרגע מוגבלת.$new$);
END $patch$;
DO $patch$
DECLARE original text := pg_get_functiondef('public.finish_clinic_referral_ai(uuid,uuid,text,text)'::regprocedure);
BEGIN
 IF strpos(original,$old$ IF p_action IN ('hold','service_question') THEN$old$)=0 THEN RAISE EXCEPTION 'Missing anchor in public.finish_clinic_referral_ai(uuid,uuid,text,text)'; END IF;
 EXECUTE replace(original,$old$ IF p_action IN ('hold','service_question') THEN$old$,$new$ IF 'consent_reply'=ANY(f.ai_questions) AND EXISTS (
  SELECT 1 FROM public.whatsapp_messages m WHERE m.id=f.ai_input_id AND m.conversation_id=cid AND m.direction='incoming'
  AND btrim(m.body) ~ '^(אשמח|כן אשמח|כן, אשמח|אשמח לקבל|אשמח תודה|אשמח, תודה|בשמחה)[!.,[:space:]]*$'
 ) THEN p_action:='consent_yes'; END IF;
 IF p_action IN ('hold','service_question') THEN$new$);
END $patch$;
COMMIT;
