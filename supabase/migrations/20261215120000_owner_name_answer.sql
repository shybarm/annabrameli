BEGIN;
CREATE OR REPLACE FUNCTION public.receive_clinic_whatsapp(p_phone text,p_provider_id text,p_body text,p_type text,p_timestamp timestamptz,p_from_staff boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 req clinic_private.clinica_callback_calls;
 reply text:=trim(left(p_body,4000));
 name_answer text:=regexp_replace(btrim(reply, ' .,!?:'), '[[:space:]]+', ' ', 'g');
 candidate text;
 prompt text;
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
 IF req.age_group IS NULL THEN
   IF reply ~ '(^| )(ל?(ילד|ילדה|תינוק|תינוקת|נער|נערה)|לבני|לבתי)( |[.,!?]|$)' THEN req.age_group:='child';
   ELSIF reply ~ '(^| )ל?(מבוגר|מבוגרת|בוגר|בוגרת)( |[.,!?]|$)' THEN req.age_group:='adult'; END IF;
 END IF;
 IF req.reason IS NULL AND (req.last_question='reason' OR reply ~ '(אלרג|בוטנ|פריח|נזלת|אסתמה|גרד|בדיק|אורטיקריה|רגישות|אקזמה|כאב|נפיחות|שיעול|אטופיק|תגר|בגלל)') THEN req.reason:=reply; END IF;
 IF req.full_name IS NULL THEN
   candidate:=substring(reply from '(?:שמי|קוראים לי|שמו|שמה) +([א-תA-Za-z״׳''-]+(?: +[א-תA-Za-z״׳''-]+)?)');
   IF candidate IS NULL AND req.last_question IN ('name','surname')
    AND name_answer ~ '^[א-תA-Za-z״׳''-]+( [א-תA-Za-z״׳''-]+){0,3}$'
    AND name_answer !~ '^(היי|תודה|בוקר טוב|ערב טוב|שלום וברכה)$'
    AND (name_answer <> 'שלום' OR req.last_question='surname')
    AND name_answer !~ '(^| )(תור|בדיקה|בדיקת|לבדיקת|אלרגיה|ייעוץ|לייעוץ|לילד|לילדה|למבוגר|למבוגרת|בשביל|עבור|רוצה|צריך)( |$)' THEN
     candidate:=name_answer;
   END IF;
   IF candidate IS NULL AND req.last_question IS NULL
    AND reply ~ '^[א-תA-Za-z״׳''-]+( +[א-תA-Za-z״׳''-]+){0,3}$'
    AND reply !~ '(שלי|בשביל|ייעוץ|תור|אלרג|בדיק|ילד|מבוגר|לבת|לבן|עצמי|עבור|אמא|אבא|תודה|רוצה|צריך|לבני|לבתי|שלום|היי|פריח|כאב|סובל|קושי|תינוק|נער|נזלת|גרד|שיעול)' THEN candidate:=reply; END IF;
   IF candidate IS NOT NULL THEN
     IF req.last_question='surname' AND req.first_name IS NOT NULL THEN
       req.full_name:=CASE WHEN candidate LIKE req.first_name||' %' THEN candidate ELSE req.first_name||' '||candidate END;
     ELSIF position(' ' in candidate)>0 THEN req.full_name:=candidate;
     ELSE req.first_name:=candidate; END IF;
   END IF;
 END IF;
 IF req.full_name IS NULL AND req.first_name IS NULL THEN
   prompt:=CASE WHEN req.last_question='name' THEN 'אפשר לכתוב את שם המטופל או המטופלת? גם שם פרטי מספיק בשלב הזה.' ELSE 'מה השם של מי שעבורו התור?' END;
   req.last_question:='name';
 ELSIF req.age_group IS NULL THEN
   req.last_question:='age'; prompt:='האם התור לילד או למבוגר?';
 ELSIF req.reason IS NULL THEN
   req.last_question:='reason'; prompt:=CASE WHEN req.age_group='child' THEN 'מה הסיבה שבגללה פניתם לייעוץ עבור הילד או הילדה?' ELSE 'מה סיבת הפנייה לייעוץ?' END;
 ELSIF req.full_name IS NULL THEN
   req.last_question:='surname'; prompt:='ומה שם המשפחה?';
 ELSE
   req.last_question:='done'; prompt:='תודה, הפרטים התקבלו בצוות המרפאה לצורך תיאום התור.';
   PERFORM public.record_clinic_lead(p_phone,'','','פרטים לשיחת חזרה | קליניקה תל אביב',
     'שם מלא: '||req.full_name||chr(10)||'התור עבור: '||CASE WHEN req.age_group='child' THEN 'ילד/ה' ELSE 'מבוגר/ת' END||chr(10)||'סיבת הפנייה: '||req.reason,
     'whatsapp','clinica-intake:'||req.call_hash,now(),jsonb_build_object('route',req.route,'age_group',req.age_group));
 END IF;
 WITH stale AS (
   UPDATE public.whatsapp_outbox SET state='cancelled' WHERE message_id=req.pending_prompt AND state='pending' RETURNING message_id
 ) UPDATE public.whatsapp_messages SET status='cancelled' WHERE id IN (SELECT message_id FROM stale);
 mid:=public.queue_whatsapp_text(req.conversation_id,prompt);
 UPDATE public.whatsapp_outbox SET not_before=greatest(not_before,clock_timestamp()+interval '25 seconds') WHERE message_id=mid;
 UPDATE clinic_private.clinica_callback_calls SET full_name=req.full_name, first_name=req.first_name,
 reason=req.reason, age_group=req.age_group,last_question=req.last_question,pending_prompt=mid WHERE call_hash=req.call_hash;
END $$;
COMMIT;
