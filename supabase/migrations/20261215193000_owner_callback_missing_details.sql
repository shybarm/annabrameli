BEGIN;
CREATE OR REPLACE FUNCTION public.receive_clinic_whatsapp(p_phone text,p_provider_id text,p_body text,p_type text,p_timestamp timestamptz,p_from_staff boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 req clinic_private.clinica_callback_calls;
 reply text:=trim(left(p_body,4000));
 name_answer text:=regexp_replace(btrim(reply, ' .,!?:'), '[[:space:]]+', ' ', 'g');
 candidate text;
 prompt text;
 phone_input text;
 detail text;
 name_part text;
 needs_reason boolean;
 medical_pattern constant text := '(אלרגי[הת]? (ל|מ|עונתית|בעור)|אלרגית? ל|רגישות ל|בוטנ|פריח|נזלת|אסתמה|גרד|אורטיקריה|אקזמה|כאב|נפיחות|שיעול|אטופיק|תגר)';
 mid uuid;
BEGIN
 IF p_phone IS DISTINCT FROM '972525916393' THEN
   PERFORM public.receive_whatsapp_before_clinica(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
   RETURN;
 END IF;
 SELECT x.* INTO req FROM clinic_private.clinica_callback_calls x
 JOIN public.whatsapp_conversations c ON c.id=x.conversation_id
 WHERE c.phone=p_phone AND x.closed_at IS NULL AND c.bot_stage='human'
 AND p_timestamp>=date_trunc('second',x.requested_at) FOR UPDATE OF x;
 IF NOT FOUND THEN
   PERFORM public.receive_whatsapp_before_clinica(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
   RETURN;
 END IF;
 IF EXISTS (SELECT 1 FROM public.whatsapp_messages WHERE provider_id=p_provider_id) THEN RETURN; END IF;
 PERFORM public.receive_clinic_whatsapp_before_referral(p_phone,p_provider_id,p_body,p_type,p_timestamp,p_from_staff);
 IF p_from_staff OR p_type<>'text' OR coalesce(reply,'')='' OR
 NOT EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE conversation_id=req.conversation_id AND provider_id=p_provider_id)
 OR EXISTS(SELECT 1 FROM public.whatsapp_conversations WHERE id=req.conversation_id AND opted_out) THEN RETURN; END IF;
 IF req.last_question='done' THEN RETURN; END IF;
 IF reply ~ '(היא|הוא|אני|בתי|בני|הבת שלי|הבן שלי) (כרגע |עכשיו )?(בצבא|חיילת?|בשירות (חובה|צבאי))([[:space:][:punct:]]|$)' AND reply !~ '(לא בצבא|לא חייל)' THEN
   req.patient_context:=reply;
 END IF;
 IF req.age_group IS NULL THEN
   IF reply ~ '(^| )ל?(ילד|ילדה|תינוק|תינוקת|נער|נערה)([[:space:][:punct:]]|$)' THEN req.age_group:='child';
   ELSIF reply ~ '(^| )ל?(מבוגר|מבוגרת|בוגר|בוגרת)([[:space:][:punct:]]|$)' THEN req.age_group:='adult'; END IF;
 END IF;
 phone_input:=substring(reply from '(?:^|[^0-9])((?:0|[+]972[ -]?|972[ -]?)5[0-9][ -]?[0-9]{3}[ -]?[0-9]{4})(?:$|[^0-9])');
 IF phone_input IS NOT NULL THEN
   req.callback_phone:=regexp_replace(regexp_replace(phone_input,'[^0-9]','','g'),'^0','972');
 ELSIF reply ~ '(לנייד הזה|למספר הזה|בטלפון הזה|במספר הזה)' AND reply !~ '(לא |אחר)' THEN
   req.callback_phone:=p_phone;
 ELSIF reply ~ '(מספר|נייד|טלפון) אחר' THEN
   req.callback_phone:=NULL;
   req.last_question:='alternate_phone';
 ELSIF req.last_question='phone' AND name_answer IN ('כן','כאן','אליי','אלי','אותו מספר','הזה') THEN
   req.callback_phone:=p_phone;
 END IF;

 -- A generic mention of allergy (including older open requests) still needs detail.
 needs_reason:=req.reason IS NULL OR (req.reason ~ 'אלרגי' AND req.reason !~ medical_pattern
   AND req.reason ~ 'אלרגיה[[:space:][:punct:]]*$');
 detail:=substring(reply from '((?:אלרגיה ל|אלרגית? ל|רגישות ל|פריחה|נזלת|אסתמה|גרד|אורטיקריה|אקזמה|כאב|נפיחות|שיעול|תגר).*)');
 IF detail IS NOT NULL THEN
   req.reason:=detail;
   needs_reason:=false;
 ELSIF needs_reason AND (reply ~ medical_pattern OR req.last_question='name_reason' AND reply ~ '^ל?(דגים|ביצים|חלב|שומשום|אגוזים|אבק|חתולים|כלבים|אבקנים)([[:space:][:punct:]]|$)') THEN
   req.reason:=reply;
   needs_reason:=false;
 ELSIF needs_reason AND req.last_question='reason' AND phone_input IS NULL
   AND name_answer NOT IN ('כן','לא','למספר אחר','לנייד הזה') AND reply !~ 'אלרגיה[[:space:][:punct:]]*$' THEN
   req.reason:=reply;
   needs_reason:=false;
 END IF;
 IF req.full_name IS NULL THEN
   IF req.patient_context IS NULL AND reply !~ '(לבת|לבן|לבני|לבתי|שלי היא|שלי הוא)' THEN
     candidate:=substring(reply from '(?:שמי|קוראים לי) +([א-תA-Za-z״׳''-]+(?: +[א-תA-Za-z״׳''-]+)?)');
   END IF;
   candidate:=coalesce(substring(reply from '(?:שם המטופלת|שם המטופל|קוראים לה|קוראים לו|שמו|שמה) +([א-תA-Za-z״׳''-]+(?: +[א-תA-Za-z״׳''-]+)?)'),candidate);
   -- Accept a name before a specific complaint, or a comma-separated answer to the joint question.
   name_part:=trim(both ' ,.-' from split_part(reply,coalesce(nullif(detail,''),','),1));
   IF candidate IS NULL AND (detail IS NOT NULL OR req.last_question='name_reason' AND position(',' in reply)>0)
      AND name_part ~ '^[א-תA-Za-z״׳''-]+( [א-תA-Za-z״׳''-]+)?$'
      AND name_part !~ '(אלרג|שלי|אמא|אבא|מבוגר|ילד|היא|הוא|עם|יש|בגלל|תור|לבת|לבן|קוראים)' THEN
     candidate:=name_part;
     IF needs_reason AND req.last_question='name_reason' AND position(',' in reply)>0 THEN
       detail:=nullif(trim(substring(reply from position(',' in reply)+1)), '');
       IF detail IS NOT NULL AND detail !~ 'אלרגיה[[:space:][:punct:]]*$' THEN
         req.reason:=detail; needs_reason:=false;
       END IF;
     END IF;
   END IF;
   IF candidate IS NULL AND req.last_question IN ('name','surname','name_reason') AND phone_input IS NULL AND detail IS NULL AND (req.last_question<>'name_reason' OR needs_reason)
    AND name_answer ~ '^[א-תA-Za-z״׳''-]+( [א-תA-Za-z״׳''-]+){0,3}$'
    AND name_answer !~ '^(היי|תודה|בוקר טוב|ערב טוב|שלום וברכה)$'
    AND name_answer NOT IN ('כן','לא','למספר אחר','לנייד הזה')
    AND name_answer !~ medical_pattern
    AND (name_answer <> 'שלום' OR req.last_question='surname')
    AND name_answer !~ '(^| )(תור|בדיקה|בדיקת|לבדיקת|אלרגיה|ייעוץ|לייעוץ|לילד|לילדה|למבוגר|למבוגרת|בשביל|עבור|רוצה|צריך)( |$)' THEN
     candidate:=name_answer;
   END IF;
   IF candidate IS NULL AND (req.last_question IS NULL OR req.last_question IN ('phone','age'))
    AND coalesce(req.full_name,req.first_name) IS NULL
    AND name_answer NOT IN ('כן','לא','כאן','אחר','אחרת','אליי','אלי','הזה','אותו מספר','לא יודעת','לא יודע','שלום','שלום רב','ערב טוב','בוקר טוב')
    AND reply ~ '^[א-תA-Za-z״׳''-]+( +[א-תA-Za-z״׳''-]+){0,3}$'
    AND reply !~ '(צבא|חייל|טלפון|מספר|נייד|מבוגרת|בוגר|בדיק|אחר|בוטנ|רגישות|אסתמה|אטופיק|אקזמה|שיעול|נפיחות|תגר)'
    AND reply !~ '(שלי|בשביל|ייעוץ|תור|אלרג|בדיק|ילד|מבוגר|לבת|לבן|עצמי|עבור|אמא|אבא|תודה|רוצה|צריך|לבני|לבתי|היי|פריח|כאב|סובל|קושי|תינוק|נער|נזלת|גרד|שיעול)' THEN candidate:=reply; END IF;
   candidate:=nullif(trim(regexp_replace(candidate,' (עם|אלרגיה|אלרגית|אלרגי|רגישות)$','')), '');
   IF candidate IS NOT NULL THEN
     IF req.last_question='surname' AND req.first_name IS NOT NULL THEN
       req.full_name:=CASE WHEN candidate LIKE req.first_name||' %' THEN candidate ELSE req.first_name||' '||candidate END;
     ELSIF position(' ' in candidate)>0 THEN req.full_name:=candidate;
     ELSE req.first_name:=candidate; END IF;
   END IF;
 END IF;
 IF req.last_question='alternate_phone' AND req.callback_phone IS NULL THEN
   prompt:='מה מספר הנייד שאליו תרצו שנחזור?';
 ELSIF req.age_group IS NULL AND req.patient_context IS NULL THEN
   req.last_question:='age'; prompt:='האם התור לילד או למבוגר?';
 ELSIF req.callback_phone IS NULL THEN
   prompt:=CASE WHEN req.last_question='phone' THEN 'לאיזה מספר נייד אפשר לחזור? אם זה המספר שממנו כתבתם, אפשר לענות ״כן״.'
     ELSE 'אפשר לחזור לנייד הזה, או שעדיף מספר אחר?' END;
   req.last_question:='phone';
 ELSIF needs_reason AND coalesce(req.full_name,req.first_name) IS NULL THEN
   req.last_question:='name_reason'; prompt:='מה שם המטופל או המטופלת, ולגבי איזו אלרגיה תרצו להתייעץ?';
 ELSIF needs_reason THEN
   req.last_question:='reason'; prompt:='לגבי איזו אלרגיה או בעיה תרצו להתייעץ?';
 ELSIF coalesce(req.full_name,req.first_name) IS NULL THEN
   req.last_question:='name'; prompt:='איזה שם מטופל או מטופלת לרשום לשרון?';
 ELSE
   req.last_question:='done'; prompt:='תודה, הפרטים התקבלו אצל צוות המרפאה לשיחת חזרה.';
   PERFORM public.record_clinic_lead(p_phone,'','','פרטים לשיחת חזרה | קליניקה תל אביב',
     'שם המטופל/ת: '||coalesce(req.full_name,req.first_name)||chr(10)||'נייד לחזרה: '||req.callback_phone||
     chr(10)||'סיבת הפנייה: '||req.reason||chr(10)||'עבור: '||
     coalesce(req.patient_context,CASE WHEN req.age_group='child' THEN 'ילד/ה' ELSE 'מבוגר/ת' END),
     'whatsapp','clinica-intake:'||req.call_hash,now(),
     jsonb_build_object('route',req.route,'age_group',req.age_group,'callback_phone',req.callback_phone));
 END IF;
 WITH stale AS (
   UPDATE public.whatsapp_outbox SET state='cancelled' WHERE message_id=req.pending_prompt AND state='pending' RETURNING message_id
 ) UPDATE public.whatsapp_messages SET status='cancelled' WHERE id IN (SELECT message_id FROM stale);
 mid:=public.queue_whatsapp_text(req.conversation_id,prompt);
 UPDATE public.whatsapp_outbox SET not_before=greatest(not_before,clock_timestamp()+interval '25 seconds') WHERE message_id=mid;
 UPDATE clinic_private.clinica_callback_calls SET full_name=req.full_name, first_name=req.first_name,
 reason=req.reason, patient_context=req.patient_context, callback_phone=req.callback_phone, age_group=req.age_group,last_question=req.last_question,pending_prompt=mid WHERE call_hash=req.call_hash;
END $$;
COMMIT;
