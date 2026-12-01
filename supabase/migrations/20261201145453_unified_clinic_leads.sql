BEGIN;

-- Intake is durable independently of messaging, AI, delivery and booking state.
-- This migration reads historical records; it never queues a reply or starts a bot.
CREATE FUNCTION public.clinic_lead_phone(value text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN digits ~ '^0[2-9][0-9]{7,8}$' THEN '972'||substr(digits,2)
             WHEN digits ~ '^00[1-9][0-9]{7,14}$' THEN substr(digits,3)
             WHEN digits ~ '^[1-9][0-9]{7,14}$' THEN digits END
 FROM (SELECT regexp_replace(coalesce(value,''),'[^0-9]','','g') digits) normalized
$$;
CREATE INDEX clinic_lead_patient_phone_lookup ON public.patients(public.clinic_lead_phone(phone));
CREATE FUNCTION clinic_private.lead_name(value text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT lower(regexp_replace(trim(coalesce(value,'')),'[[:space:]]+',' ','g'))
$$;

CREATE TABLE public.clinic_leads (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 phone text UNIQUE CHECK(phone IS NULL OR phone ~ '^[1-9][0-9]{7,14}$'),
 external_key text UNIQUE CHECK(external_key IS NULL OR length(external_key) BETWEEN 1 AND 240),
 name text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', subject text NOT NULL DEFAULT '',
 patient_id uuid REFERENCES public.patients(id) ON DELETE SET NULL,
 clinic_id uuid REFERENCES public.clinics(id),
 patient_link_mode text NOT NULL DEFAULT 'auto' CHECK(patient_link_mode IN ('auto','manual','unlinked')),
 identity_conflict boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_progress','closed')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(phone IS NOT NULL OR external_key IS NOT NULL)
);
CREATE INDEX clinic_leads_activity ON public.clinic_leads(updated_at DESC,id);
CREATE INDEX clinic_leads_patient ON public.clinic_leads(patient_id) WHERE patient_id IS NOT NULL;
CREATE INDEX clinic_leads_clinic_status ON public.clinic_leads(clinic_id,status,updated_at DESC);
CREATE TABLE public.clinic_lead_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_id uuid NOT NULL REFERENCES public.clinic_leads(id),
 channel text NOT NULL CHECK(channel IN ('form','whatsapp','phone','waitlist','booking','staff')),
 source_key text NOT NULL UNIQUE CHECK(length(source_key) BETWEEN 1 AND 500),
 subject text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '', metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 delivery_status text, occurred_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(jsonb_typeof(metadata)='object')
);
CREATE INDEX clinic_lead_events_timeline ON public.clinic_lead_events(lead_id,occurred_at,id);
CREATE TABLE public.clinic_lead_attachments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),lead_id uuid NOT NULL REFERENCES public.clinic_leads(id),
 message_id uuid REFERENCES public.whatsapp_messages(id),source_key text NOT NULL UNIQUE,
 file_name text NOT NULL,mime_type text NOT NULL DEFAULT 'application/octet-stream',
 file_size bigint CHECK(file_size IS NULL OR file_size>=0),storage_path text UNIQUE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','stored','failed')),
 error_code text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status<>'stored' OR storage_path IS NOT NULL)
);
CREATE INDEX clinic_lead_attachments_case ON public.clinic_lead_attachments(lead_id,created_at,id);
CREATE TABLE clinic_private.lead_media_jobs (
 attachment_id uuid PRIMARY KEY REFERENCES public.clinic_lead_attachments(id),provider jsonb NOT NULL,
 claim uuid,claimed_at timestamptz,attempts integer NOT NULL DEFAULT 0,available_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz,CHECK(jsonb_typeof(provider)='object')
);
ALTER TABLE public.clinic_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_lead_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_lead_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_private.lead_media_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinic_leads,public.clinic_lead_events,public.clinic_lead_attachments,clinic_private.lead_media_jobs FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.clinic_leads,public.clinic_lead_events,public.clinic_lead_attachments TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.clinic_leads,public.clinic_lead_events,public.clinic_lead_attachments TO service_role;

CREATE FUNCTION public.can_read_clinic_lead(p_lead uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(public.can_edit_appointments(auth.uid()),false)
 AND coalesce(public.can_view_patients(auth.uid()),false)
 AND EXISTS(SELECT 1 FROM public.clinic_leads l WHERE l.id=p_lead AND public.can_access_clinic(auth.uid(),l.clinic_id))
$$;
REVOKE ALL ON FUNCTION public.can_read_clinic_lead(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_read_clinic_lead(uuid) TO authenticated;
CREATE POLICY clinic_leads_staff_read ON public.clinic_leads FOR SELECT TO authenticated USING(public.can_read_clinic_lead(id));
CREATE POLICY clinic_lead_events_staff_read ON public.clinic_lead_events FOR SELECT TO authenticated USING(public.can_read_clinic_lead(lead_id));
CREATE POLICY clinic_lead_attachments_staff_read ON public.clinic_lead_attachments FOR SELECT TO authenticated
 USING(public.can_read_clinic_lead(lead_id) AND public.can_view_documents(auth.uid()));

-- Do not let a broad pre-existing storage policy grant access to this bucket.
INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES('clinic-lead-documents','clinic-lead-documents',false,52428800)
 ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=52428800;
CREATE POLICY clinic_lead_documents_read ON storage.objects FOR SELECT TO authenticated USING(
 bucket_id='clinic-lead-documents' AND public.can_view_documents(auth.uid()) AND EXISTS(
  SELECT 1 FROM public.clinic_lead_attachments a WHERE a.storage_path=name AND a.status='stored' AND public.can_read_clinic_lead(a.lead_id)));
CREATE POLICY clinic_lead_documents_read_fence ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(
 bucket_id<>'clinic-lead-documents' OR (public.can_view_documents(auth.uid()) AND EXISTS(
  SELECT 1 FROM public.clinic_lead_attachments a WHERE a.storage_path=name AND a.status='stored' AND public.can_read_clinic_lead(a.lead_id))));
CREATE POLICY clinic_lead_documents_insert_fence ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'clinic-lead-documents');
CREATE POLICY clinic_lead_documents_update_fence ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'clinic-lead-documents') WITH CHECK(bucket_id<>'clinic-lead-documents');
CREATE POLICY clinic_lead_documents_delete_fence ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'clinic-lead-documents');

CREATE FUNCTION clinic_private.guard_lead_event() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'delivery_status') IS DISTINCT FROM (to_jsonb(OLD)-'delivery_status') THEN
  RAISE EXCEPTION 'LEAD_EVENT_IMMUTABLE';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clinic_lead_events_immutable BEFORE UPDATE OR DELETE ON public.clinic_lead_events FOR EACH ROW EXECUTE FUNCTION clinic_private.guard_lead_event();

CREATE FUNCTION clinic_private.refresh_lead_patient(p_lead uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l public.clinic_leads; p public.patients; matches integer;
BEGIN
 SELECT * INTO l FROM public.clinic_leads WHERE id=p_lead FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT count(*) INTO matches FROM public.patients WHERE public.clinic_lead_phone(phone)=l.phone;
 IF matches=1 AND l.phone IS NOT NULL AND clinic_private.lead_name(l.name)<>'' AND NOT l.identity_conflict THEN
  SELECT * INTO p FROM public.patients WHERE public.clinic_lead_phone(phone)=l.phone;
  IF clinic_private.lead_name(concat_ws(' ',p.first_name,p.last_name))=clinic_private.lead_name(l.name)
   AND (l.clinic_id IS NULL OR p.clinic_id IS NULL OR l.clinic_id=p.clinic_id) THEN
   IF l.patient_link_mode<>'unlinked' THEN
    UPDATE public.clinic_leads SET patient_id=p.id,clinic_id=coalesce(clinic_id,p.clinic_id) WHERE id=l.id;
   END IF;
   RETURN;
  END IF;
 END IF;
 UPDATE public.clinic_leads SET patient_id=NULL WHERE id=l.id AND patient_id IS NOT NULL;
END $$;

CREATE FUNCTION public.record_clinic_lead(p_phone text,p_name text,p_email text,p_subject text,p_body text,p_channel text,p_source_key text,p_occurred_at timestamptz,p_metadata jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE mobile text; contact text; lid uuid; other uuid; target_clinic uuid; existing public.clinic_leads; meta jsonb; event_time timestamptz;
BEGIN
 mobile:=public.clinic_lead_phone(p_phone); contact:=nullif(trim(p_metadata->>'contact_key'),'');
 IF mobile IS NULL AND (contact IS NULL OR length(contact)>240) THEN RAISE EXCEPTION 'LEAD_CONTACT_REQUIRED'; END IF;
 IF p_channel IS NULL OR p_channel NOT IN ('form','whatsapp','phone','waitlist','booking','staff')
 OR coalesce(length(trim(p_source_key)),0) NOT BETWEEN 1 AND 500 OR p_occurred_at IS NULL
 OR jsonb_typeof(coalesce(p_metadata,'{}'::jsonb))<>'object' THEN RAISE EXCEPTION 'LEAD_INVALID_INPUT'; END IF;
 IF length(coalesce(p_name,''))>240 OR length(coalesce(p_email,''))>320 OR length(coalesce(p_subject,''))>1000
 OR length(coalesce(p_body,''))>100000 THEN RAISE EXCEPTION 'LEAD_INPUT_TOO_LONG'; END IF;
 event_time:=p_occurred_at;
 -- Stable event keys never overwrite an earlier submitted form or another identity.
 SELECT l.* INTO existing FROM public.clinic_lead_events e JOIN public.clinic_leads l ON l.id=e.lead_id WHERE e.source_key=p_source_key;
 IF FOUND THEN
  IF (mobile IS NOT NULL AND existing.phone IS DISTINCT FROM mobile) OR (mobile IS NULL AND existing.external_key IS DISTINCT FROM contact) THEN
   RAISE EXCEPTION 'LEAD_SOURCE_IDENTITY_CONFLICT';
  END IF;
  RETURN existing.id;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('lead:'||coalesce(mobile,contact),0));
 SELECT l.* INTO existing FROM public.clinic_lead_events e JOIN public.clinic_leads l ON l.id=e.lead_id WHERE e.source_key=p_source_key;
 IF FOUND THEN
  IF (mobile IS NOT NULL AND existing.phone IS DISTINCT FROM mobile) OR (mobile IS NULL AND existing.external_key IS DISTINCT FROM contact) THEN
   RAISE EXCEPTION 'LEAD_SOURCE_IDENTITY_CONFLICT';
  END IF;
  RETURN existing.id;
 END IF;
 IF p_metadata->>'clinic_id' ~ '^[0-9a-fA-F-]{36}$' THEN
  SELECT id INTO target_clinic FROM public.clinics WHERE id=(p_metadata->>'clinic_id')::uuid;
 END IF;
 IF target_clinic IS NULL THEN SELECT min(id::text)::uuid INTO target_clinic FROM public.clinics WHERE is_active HAVING count(*)=1; END IF;
 IF mobile IS NOT NULL THEN
  SELECT id INTO lid FROM public.clinic_leads WHERE phone=mobile;
  IF contact IS NOT NULL THEN
   SELECT id INTO other FROM public.clinic_leads WHERE external_key=contact;
   IF lid IS NOT NULL AND other IS NOT NULL AND lid<>other THEN RAISE EXCEPTION 'LEAD_IDENTITY_REVIEW_REQUIRED'; END IF;
   IF lid IS NULL AND other IS NOT NULL THEN
    SELECT * INTO existing FROM public.clinic_leads WHERE id=other FOR UPDATE;
    IF existing.phone IS NOT NULL AND existing.phone<>mobile THEN RAISE EXCEPTION 'LEAD_IDENTITY_REVIEW_REQUIRED'; END IF;
    UPDATE public.clinic_leads SET phone=mobile WHERE id=other; lid:=other;
   END IF;
  END IF;
 ELSE SELECT id INTO lid FROM public.clinic_leads WHERE external_key=contact;
 END IF;
 IF lid IS NULL THEN
  INSERT INTO public.clinic_leads(phone,external_key,name,email,subject,clinic_id,created_at,updated_at)
  VALUES(mobile,contact,trim(coalesce(p_name,'')),trim(coalesce(p_email,'')),trim(coalesce(p_subject,'')),target_clinic,event_time,event_time) RETURNING id INTO lid;
 ELSE
  SELECT * INTO existing FROM public.clinic_leads WHERE id=lid FOR UPDATE;
  UPDATE public.clinic_leads SET
   name=CASE WHEN name='' THEN trim(coalesce(p_name,'')) ELSE name END,
   email=CASE WHEN email='' THEN trim(coalesce(p_email,'')) ELSE email END,
   subject=CASE WHEN trim(coalesce(p_subject,''))<>'' AND (subject='' OR event_time>=updated_at) THEN trim(p_subject) ELSE subject END,
   clinic_id=coalesce(clinic_id,target_clinic),external_key=coalesce(external_key,contact),
   identity_conflict=identity_conflict OR (name<>'' AND trim(coalesce(p_name,''))<>'' AND clinic_private.lead_name(name)<>clinic_private.lead_name(p_name)),
   created_at=least(created_at,event_time),updated_at=greatest(updated_at,event_time)
  WHERE id=lid;
 END IF;
 meta:=coalesce(p_metadata,'{}'::jsonb)-ARRAY['download_url','media_url','provider','token','access_token','api_token','authorization'];
 meta:=meta||jsonb_strip_nulls(jsonb_build_object('submitted_name',nullif(trim(p_name),''),'submitted_email',nullif(trim(p_email),'')));
 INSERT INTO public.clinic_lead_events(lead_id,channel,source_key,subject,body,metadata,delivery_status,occurred_at)
 VALUES(lid,p_channel,p_source_key,coalesce(p_subject,''),coalesce(p_body,''),meta,p_metadata->>'status',event_time)
 ON CONFLICT(source_key) DO NOTHING;
 SELECT lead_id INTO other FROM public.clinic_lead_events WHERE source_key=p_source_key;
 IF other IS DISTINCT FROM lid THEN RAISE EXCEPTION 'LEAD_SOURCE_IDENTITY_CONFLICT'; END IF;
 PERFORM clinic_private.refresh_lead_patient(lid);
 RETURN lid;
END $$;
REVOKE ALL ON FUNCTION public.record_clinic_lead(text,text,text,text,text,text,text,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_clinic_lead(text,text,text,text,text,text,text,timestamptz,jsonb) TO service_role;

CREATE FUNCTION public.update_clinic_lead(p_lead uuid,p_name text,p_email text,p_subject text,p_status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l public.clinic_leads;
BEGIN
 IF NOT public.can_read_clinic_lead(p_lead) THEN RAISE EXCEPTION 'LEAD_FORBIDDEN'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('new','in_progress','closed') OR length(coalesce(p_name,''))>240 OR length(coalesce(p_email,''))>320 OR length(coalesce(p_subject,''))>1000 THEN RAISE EXCEPTION 'LEAD_INVALID_INPUT'; END IF;
 SELECT * INTO l FROM public.clinic_leads WHERE id=p_lead FOR UPDATE;
 UPDATE public.clinic_leads SET name=trim(coalesce(p_name,'')),email=trim(coalesce(p_email,'')),subject=trim(coalesce(p_subject,'')),status=p_status,updated_at=now() WHERE id=p_lead;
 INSERT INTO public.clinic_lead_events(lead_id,channel,source_key,subject,metadata,occurred_at)
 VALUES(p_lead,'staff','staff-edit:'||gen_random_uuid(),'פרטי הפנייה עודכנו',jsonb_build_object('kind','profile_update','actor',auth.uid(),'before',jsonb_build_object('name',l.name,'email',l.email,'subject',l.subject,'status',l.status),'after',jsonb_build_object('name',p_name,'email',p_email,'subject',p_subject,'status',p_status)),now());
 PERFORM clinic_private.refresh_lead_patient(p_lead);
END $$;
REVOKE ALL ON FUNCTION public.update_clinic_lead(uuid,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_clinic_lead(uuid,text,text,text,text) TO authenticated;

CREATE FUNCTION public.clinic_lead_patient_candidates(p_lead uuid)
RETURNS TABLE(id uuid,first_name text,last_name text,phone text) LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.can_read_clinic_lead(p_lead) THEN RAISE EXCEPTION 'LEAD_FORBIDDEN'; END IF;
 RETURN QUERY SELECT p.id,p.first_name,p.last_name,p.phone FROM public.patients p JOIN public.clinic_leads l ON l.id=p_lead
 WHERE public.clinic_lead_phone(p.phone)=l.phone AND public.can_access_clinic(auth.uid(),p.clinic_id);
END $$;
REVOKE ALL ON FUNCTION public.clinic_lead_patient_candidates(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.clinic_lead_patient_candidates(uuid) TO authenticated;

CREATE FUNCTION public.link_clinic_lead_patient(p_lead uuid,p_patient uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l public.clinic_leads; p public.patients;
BEGIN
 IF NOT public.can_read_clinic_lead(p_lead) OR NOT coalesce(public.can_edit_patients(auth.uid()),false) THEN RAISE EXCEPTION 'LEAD_FORBIDDEN'; END IF;
 SELECT * INTO l FROM public.clinic_leads WHERE id=p_lead FOR UPDATE;
 IF p_patient IS NOT NULL THEN
  SELECT * INTO p FROM public.patients WHERE id=p_patient FOR SHARE;
  IF NOT FOUND OR l.phone IS NULL OR public.clinic_lead_phone(p.phone) IS DISTINCT FROM l.phone
   OR clinic_private.lead_name(l.name)='' OR clinic_private.lead_name(l.name)<>clinic_private.lead_name(concat_ws(' ',p.first_name,p.last_name))
   OR NOT public.can_access_clinic(auth.uid(),p.clinic_id)
   OR (l.clinic_id IS NOT NULL AND p.clinic_id IS NOT NULL AND l.clinic_id<>p.clinic_id)
   OR (SELECT count(*) FROM public.patients WHERE public.clinic_lead_phone(phone)=l.phone)<>1 THEN RAISE EXCEPTION 'LEAD_PATIENT_IDENTITY_REVIEW_REQUIRED'; END IF;
 END IF;
 UPDATE public.clinic_leads SET patient_id=p_patient,patient_link_mode=CASE WHEN p_patient IS NULL THEN 'unlinked' ELSE 'manual' END,
  identity_conflict=CASE WHEN p_patient IS NOT NULL THEN false ELSE identity_conflict END,updated_at=now() WHERE id=p_lead;
 INSERT INTO public.clinic_lead_events(lead_id,channel,source_key,subject,metadata,occurred_at)
 VALUES(p_lead,'staff','staff-link:'||gen_random_uuid(),'שיוך לתיק מטופל עודכן',jsonb_build_object('kind','patient_link','actor',auth.uid(),'previous_patient_id',l.patient_id,'patient_id',p_patient),now());
END $$;
REVOKE ALL ON FUNCTION public.link_clinic_lead_patient(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.link_clinic_lead_patient(uuid,uuid) TO authenticated;

CREATE FUNCTION clinic_private.patient_lead_identity_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE lid uuid;
BEGIN
 FOR lid IN SELECT id FROM public.clinic_leads WHERE phone=public.clinic_lead_phone(NEW.phone)
  OR (TG_OP='UPDATE' AND phone=public.clinic_lead_phone(OLD.phone)) LOOP
  PERFORM clinic_private.refresh_lead_patient(lid);
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER patient_lead_identity_changed AFTER INSERT OR UPDATE OF phone,first_name,last_name,clinic_id ON public.patients
 FOR EACH ROW EXECUTE FUNCTION clinic_private.patient_lead_identity_changed();

CREATE FUNCTION public.register_clinic_lead_media(p_lead uuid,p_message uuid,p_source_key text,p_file_name text,p_mime_type text,p_file_size bigint,p_provider jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE aid uuid; a public.clinic_lead_attachments; mobile text;
BEGIN
 IF coalesce(length(p_source_key),0) NOT BETWEEN 1 AND 500 OR coalesce(length(p_file_name),0) NOT BETWEEN 1 AND 500
 OR p_file_size<0 OR jsonb_typeof(p_provider)<>'object' THEN RAISE EXCEPTION 'LEAD_MEDIA_INVALID'; END IF;
 SELECT phone INTO mobile FROM public.clinic_leads WHERE id=p_lead FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LEAD_NOT_FOUND'; END IF;
 IF p_message IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages m JOIN public.whatsapp_conversations c ON c.id=m.conversation_id WHERE m.id=p_message AND public.clinic_lead_phone(c.phone)=mobile) THEN RAISE EXCEPTION 'LEAD_MEDIA_IDENTITY_CONFLICT'; END IF;
 INSERT INTO public.clinic_lead_attachments(lead_id,message_id,source_key,file_name,mime_type,file_size)
 VALUES(p_lead,p_message,p_source_key,p_file_name,coalesce(nullif(p_mime_type,''),'application/octet-stream'),p_file_size)
 ON CONFLICT(source_key) DO NOTHING RETURNING id INTO aid;
 IF aid IS NULL THEN
  SELECT * INTO a FROM public.clinic_lead_attachments WHERE source_key=p_source_key FOR UPDATE;
  IF a.lead_id<>p_lead OR a.message_id IS DISTINCT FROM p_message THEN RAISE EXCEPTION 'LEAD_MEDIA_IDENTITY_CONFLICT'; END IF;
  aid:=a.id;
  IF a.status='stored' THEN RETURN aid; END IF;
  UPDATE public.clinic_lead_attachments SET
   file_name=CASE WHEN file_name='קובץ מוואטסאפ' THEN p_file_name ELSE file_name END,
   mime_type=CASE WHEN mime_type='application/octet-stream' THEN coalesce(nullif(p_mime_type,''),mime_type) ELSE mime_type END,
   file_size=coalesce(file_size,p_file_size) WHERE id=aid;
 END IF;
 INSERT INTO clinic_private.lead_media_jobs(attachment_id,provider) VALUES(aid,p_provider)
 ON CONFLICT(attachment_id) DO UPDATE SET provider=EXCLUDED.provider,attempts=CASE WHEN clinic_private.lead_media_jobs.claim IS NULL THEN 0 ELSE clinic_private.lead_media_jobs.attempts END,
 available_at=CASE WHEN clinic_private.lead_media_jobs.claim IS NULL THEN now() ELSE clinic_private.lead_media_jobs.available_at END;
 UPDATE public.clinic_lead_attachments SET status='pending',error_code=NULL,updated_at=now() WHERE id=aid AND status='failed';
 RETURN aid;
END $$;
CREATE FUNCTION public.claim_clinic_lead_media() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j clinic_private.lead_media_jobs; a public.clinic_lead_attachments; ticket uuid;
BEGIN
 UPDATE public.clinic_lead_attachments expired_attachment SET status='failed',error_code='worker_timeout',updated_at=now()
 FROM clinic_private.lead_media_jobs expired_job WHERE expired_job.attachment_id=expired_attachment.id AND expired_job.finished_at IS NULL AND expired_job.attempts>=5
 AND expired_job.claim IS NOT NULL AND expired_job.claimed_at<now()-interval '10 minutes';
 UPDATE clinic_private.lead_media_jobs SET claim=NULL,claimed_at=NULL WHERE finished_at IS NULL AND attempts>=5
 AND claim IS NOT NULL AND claimed_at<now()-interval '10 minutes';
 SELECT * INTO j FROM clinic_private.lead_media_jobs WHERE finished_at IS NULL AND attempts<5 AND available_at<=now()
 AND (claim IS NULL OR claimed_at<now()-interval '10 minutes') ORDER BY available_at,attachment_id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 ticket:=gen_random_uuid();
 UPDATE clinic_private.lead_media_jobs SET claim=ticket,claimed_at=now(),attempts=attempts+1 WHERE attachment_id=j.attachment_id;
 SELECT * INTO a FROM public.clinic_lead_attachments WHERE id=j.attachment_id;
 RETURN jsonb_build_object('id',a.id,'lead_id',a.lead_id,'message_id',a.message_id,'claim',ticket,'provider',j.provider,'file_name',a.file_name,'mime_type',a.mime_type,'file_size',a.file_size);
END $$;
CREATE FUNCTION public.finish_clinic_lead_media(p_attachment uuid,p_claim uuid,p_storage_path text,p_file_size bigint,p_error text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j clinic_private.lead_media_jobs; a public.clinic_lead_attachments;
BEGIN
 SELECT * INTO j FROM clinic_private.lead_media_jobs WHERE attachment_id=p_attachment AND claim=p_claim AND p_claim IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO a FROM public.clinic_lead_attachments WHERE id=p_attachment FOR UPDATE;
 IF p_error IS NULL THEN
  IF p_storage_path IS NULL OR p_storage_path NOT LIKE a.lead_id::text||'/'||a.id::text||'/%' OR p_storage_path ~ '(^|/)\.\.(/|$)' OR p_file_size IS NULL OR p_file_size<0 OR p_file_size>52428800 THEN RAISE EXCEPTION 'LEAD_MEDIA_PATH_INVALID'; END IF;
  UPDATE public.clinic_lead_attachments SET status='stored',storage_path=p_storage_path,file_size=p_file_size,error_code=NULL,updated_at=now() WHERE id=a.id;
  UPDATE clinic_private.lead_media_jobs SET claim=NULL,claimed_at=NULL,finished_at=now(),provider=provider-'download_url' WHERE attachment_id=a.id;
 ELSE
  UPDATE public.clinic_lead_attachments SET status='failed',error_code=left(regexp_replace(p_error,'[^a-zA-Z0-9_ -]','','g'),100),updated_at=now() WHERE id=a.id;
  UPDATE clinic_private.lead_media_jobs SET claim=NULL,claimed_at=NULL,available_at=now()+least(60,power(2,j.attempts)::integer)*interval '1 minute' WHERE attachment_id=a.id;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.register_clinic_lead_media(uuid,uuid,text,text,text,bigint,jsonb),public.claim_clinic_lead_media(),public.finish_clinic_lead_media(uuid,uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.register_clinic_lead_media(uuid,uuid,text,text,text,bigint,jsonb),public.claim_clinic_lead_media(),public.finish_clinic_lead_media(uuid,uuid,text,bigint,text) TO service_role;

CREATE FUNCTION public.retry_clinic_lead_media(p_attachment uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.clinic_lead_attachments;
BEGIN
 SELECT * INTO a FROM public.clinic_lead_attachments WHERE id=p_attachment FOR UPDATE;
 IF NOT FOUND OR NOT public.can_read_clinic_lead(a.lead_id) OR NOT public.can_view_documents(auth.uid()) THEN RAISE EXCEPTION 'LEAD_FORBIDDEN'; END IF;
 IF a.status='stored' THEN RETURN; END IF;
 UPDATE clinic_private.lead_media_jobs SET attempts=0,available_at=now() WHERE attachment_id=a.id AND claim IS NULL;
 UPDATE public.clinic_lead_attachments SET status='pending',error_code=NULL,updated_at=now() WHERE id=a.id;
END $$;
REVOKE ALL ON FUNCTION public.retry_clinic_lead_media(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.retry_clinic_lead_media(uuid) TO authenticated;

-- The provider can echo an API send before its worker has persisted the returned ID.
-- Bind that echo to the reserved outgoing row; never insert a second copy or run a bot.
CREATE FUNCTION public.archive_clinic_whatsapp_api_message(p_phone text,p_provider_id text,p_body text,p_type text,p_timestamp timestamptz,p_status text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE mobile text; cid uuid; existing public.whatsapp_messages; mid uuid; matches integer;
BEGIN
 mobile:=public.clinic_lead_phone(p_phone);
 IF mobile IS NULL OR coalesce(length(p_provider_id),0) NOT BETWEEN 1 AND 200 OR p_timestamp IS NULL
 OR length(coalesce(p_body,''))>100000 OR p_type IS NULL OR p_status IS NULL THEN RAISE EXCEPTION 'LEAD_INVALID_MESSAGE'; END IF;
 INSERT INTO public.whatsapp_conversations(phone) VALUES(mobile) ON CONFLICT(phone) DO NOTHING;
 SELECT id INTO cid FROM public.whatsapp_conversations WHERE phone=mobile FOR UPDATE;
 SELECT * INTO existing FROM public.whatsapp_messages WHERE provider_id=p_provider_id;
 IF FOUND THEN
  IF existing.conversation_id<>cid OR existing.direction<>'outgoing' THEN RAISE EXCEPTION 'LEAD_MESSAGE_IDENTITY_CONFLICT'; END IF;
  RETURN existing.id;
 END IF;
 SELECT count(*),min(m.id::text)::uuid INTO matches,mid FROM public.whatsapp_messages m JOIN public.whatsapp_outbox o ON o.message_id=m.id
 WHERE m.conversation_id=cid AND m.direction='outgoing' AND m.provider_id IS NULL AND m.body=coalesce(p_body,'') AND o.state='processing';
 IF matches=1 THEN
  UPDATE public.whatsapp_messages SET provider_id=p_provider_id WHERE id=mid AND provider_id IS NULL;
  RETURN mid;
 END IF;
 IF EXISTS(SELECT 1 FROM public.whatsapp_messages m JOIN public.whatsapp_outbox o ON o.message_id=m.id WHERE m.conversation_id=cid AND o.state='processing') THEN RETURN NULL; END IF;
 INSERT INTO public.whatsapp_messages(conversation_id,provider_id,direction,body,message_type,status,created_at)
 VALUES(cid,p_provider_id,'outgoing',coalesce(p_body,''),p_type,p_status,p_timestamp) ON CONFLICT(provider_id) DO NOTHING RETURNING id INTO mid;
 IF mid IS NULL THEN
  SELECT * INTO existing FROM public.whatsapp_messages WHERE provider_id=p_provider_id;
  IF existing.conversation_id<>cid OR existing.direction<>'outgoing' THEN RAISE EXCEPTION 'LEAD_MESSAGE_IDENTITY_CONFLICT'; END IF;
  mid:=existing.id;
 END IF;
 RETURN mid;
END $$;
REVOKE ALL ON FUNCTION public.archive_clinic_whatsapp_api_message(text,text,text,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.archive_clinic_whatsapp_api_message(text,text,text,text,timestamptz,text) TO service_role;

-- Only our mirror is invoked by backfill. Never replay business/communication RPCs.
CREATE FUNCTION clinic_private.mirror_lead_record(p_kind text,p_row jsonb,p_old jsonb DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.whatsapp_conversations; p public.patients; lid uuid; phone text; contact text; full_name text; email text; subject text; body text; channel text; source text; metadata jsonb; stamp timestamptz; base_source text; changed boolean;
BEGIN
 stamp:=coalesce((p_row->>'created_at')::timestamptz,now());
 metadata:='{}'::jsonb; full_name:=''; email:=''; subject:=''; body:='';
 IF p_kind='conversation' THEN
  phone:=p_row->>'phone';full_name:=coalesce(p_row->>'name','');channel:=CASE WHEN p_row->>'source' IN ('waitlist','waitlist_form') THEN 'waitlist' WHEN p_row->>'source'='contact_form' THEN 'form' WHEN p_row->>'source'='phone_ivr' THEN 'phone' ELSE 'whatsapp' END;
  source:='conversation:'||(p_row->>'id');
  metadata:=jsonb_build_object('kind','conversation','conversation_id',p_row->>'id','source',p_row->>'source','clinic_id',p_row->'clinic_id','answers',coalesce(p_row->'answers','{}'::jsonb));
  subject:=coalesce(p_row->'answers'->>'reason','');
  IF p_old IS NOT NULL THEN
   IF (p_row->'name',p_row->'source',p_row->'answers',p_row->'clinic_id') IS NOT DISTINCT FROM (p_old->'name',p_old->'source',p_old->'answers',p_old->'clinic_id') THEN RETURN; END IF;
   stamp:=coalesce((p_row->>'updated_at')::timestamptz,now());source:=source||':profile:'||md5(metadata::text||full_name);metadata:=metadata||jsonb_build_object('kind','profile_update');
  END IF;
 ELSIF p_kind='message' THEN
  SELECT * INTO c FROM public.whatsapp_conversations WHERE id=(p_row->>'conversation_id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'LEAD_CONVERSATION_MISSING'; END IF;
  phone:=c.phone;full_name:=c.name;channel:='whatsapp';body:=coalesce(p_row->>'body','');
  base_source:='whatsapp:'||(p_row->>'id');source:=base_source;
  metadata:=jsonb_build_object('kind','message','conversation_id',c.id,'message_id',p_row->>'id','provider_id',p_row->'provider_id','direction',p_row->>'direction','message_type',p_row->>'message_type','status',p_row->>'status','clinic_id',c.clinic_id);
  IF p_old IS NOT NULL THEN
   UPDATE public.clinic_lead_events SET delivery_status=p_row->>'status' WHERE source_key=base_source;
   IF (p_row->'body',p_row->'message_type') IS NOT DISTINCT FROM (p_old->'body',p_old->'message_type') THEN RETURN; END IF;
   source:=base_source||':revision:'||md5(body||coalesce(p_row->>'message_type',''));stamp:=now();metadata:=metadata||jsonb_build_object('kind','message_revision');
  END IF;
 ELSIF p_kind='booking' THEN
  phone:=p_row->>'phone';full_name:=trim(concat_ws(' ',p_row->>'first_name',p_row->>'last_name'));email:=coalesce(p_row->>'email','');channel:='booking';source:='booking:'||(p_row->>'id');subject:='בקשת תור';body:=coalesce(p_row->>'notes','');
  metadata:=jsonb_build_object('kind','booking','booking_id',p_row->>'id','clinic_id',p_row->'clinic_id','requested_date',p_row->'requested_date','requested_time',p_row->'requested_time','status',p_row->'status');
  IF p_old IS NOT NULL THEN
   IF (p_row-'captcha_token'-'ip_address'-'fingerprint_hash') IS NOT DISTINCT FROM (p_old-'captcha_token'-'ip_address'-'fingerprint_hash') THEN RETURN; END IF;
   source:=source||':update:'||md5((metadata||jsonb_build_object('name',full_name,'phone',phone,'email',email,'body',body))::text);stamp:=now();
  END IF;
 ELSIF p_kind='waitlist' THEN
  SELECT * INTO p FROM public.patients WHERE id=(p_row->>'patient_id')::uuid;
  phone:=p.phone;full_name:=trim(concat_ws(' ',p.first_name,p.last_name));email:=coalesce(p.email,'');channel:='waitlist';source:='waitlist:'||(p_row->>'id');subject:='רשימת המתנה';body:=coalesce(p_row->>'notes','');
  metadata:=jsonb_build_object('kind','waitlist','patient_id',p.id,'clinic_id',p.clinic_id,'status',p_row->'status','preferred_dates',p_row->'preferred_dates','preferred_times',p_row->'preferred_times');
  IF p_old IS NOT NULL THEN
   IF p_row IS NOT DISTINCT FROM p_old THEN RETURN; END IF;
   source:=source||':update:'||md5(p_row::text);stamp:=now();
  END IF;
 ELSIF p_kind IN ('referral','referral_history') THEN
  SELECT * INTO c FROM public.whatsapp_conversations WHERE id=(p_row->>'conversation_id')::uuid;
  IF NOT FOUND THEN RETURN; END IF;
  phone:=c.phone;full_name:=c.name;
  channel:=CASE WHEN p_row->>'source'='phone_ivr' THEN 'phone' WHEN p_row->>'source' IN ('waitlist','waitlist_form') THEN 'waitlist' WHEN p_row->>'source'='contact_form' THEN 'form' ELSE 'whatsapp' END;
  subject:=coalesce(p_row->'form_context'->>'subject','');body:=coalesce(p_row->'form_context'->>'message','');
  source:='referral:'||c.id::text||':'||coalesce(p_row->>'created_at','')||':'||md5(coalesce(p_row->'form_context','{}'::jsonb)::text);
  metadata:=jsonb_build_object('kind','referral_intake','conversation_id',c.id,'source',p_row->>'source','clinic_id',c.clinic_id);
  IF p_old IS NOT NULL AND (p_row->'form_context',p_row->'created_at',p_row->'source') IS NOT DISTINCT FROM (p_old->'form_context',p_old->'created_at',p_old->'source') THEN RETURN; END IF;
 ELSIF p_kind='phone_event' THEN
  SELECT * INTO c FROM public.whatsapp_conversations WHERE id=(p_row->>'conversation_id')::uuid;
  IF NOT FOUND THEN RETURN; END IF;
  phone:=c.phone;full_name:=c.name;channel:='phone';source:='phone-referral:'||(p_row->>'request_id');subject:='פנייה טלפונית';metadata:=jsonb_build_object('kind','phone','conversation_id',c.id,'clinic_id',c.clinic_id);
 ELSIF p_kind='legacy_call' THEN
  channel:='phone';source:='legacy-call:'||(p_row->>'call_hash');subject:='פנייה טלפונית קודמת';
  metadata:=jsonb_build_object('kind','phone','contact_key',source,'identity_unavailable',true,'status',p_row->>'status');
 ELSE RAISE EXCEPTION 'LEAD_UNKNOWN_SOURCE'; END IF;
 IF public.clinic_lead_phone(phone) IS NULL THEN
  metadata:=metadata||jsonb_build_object('contact_key',coalesce(metadata->>'contact_key',p_kind||':'||coalesce(p_row->>'id',p_row->>'conversation_id',md5(p_row::text))));
 END IF;
 lid:=public.record_clinic_lead(phone,full_name,email,subject,body,channel,source,stamp,metadata);
END $$;
CREATE FUNCTION clinic_private.mirror_lead_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM clinic_private.mirror_lead_record(TG_ARGV[0],CASE WHEN TG_ARGV[0]='referral_history' THEN to_jsonb(NEW)->'snapshot' ELSE to_jsonb(NEW) END,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END);
 RETURN NEW;
END $$;
CREATE TRIGGER clinic_lead_conversation AFTER INSERT OR UPDATE ON public.whatsapp_conversations FOR EACH ROW EXECUTE FUNCTION clinic_private.mirror_lead_trigger('conversation');
CREATE TRIGGER clinic_lead_message AFTER INSERT OR UPDATE ON public.whatsapp_messages FOR EACH ROW EXECUTE FUNCTION clinic_private.mirror_lead_trigger('message');
CREATE TRIGGER clinic_lead_booking AFTER INSERT OR UPDATE ON public.guest_booking_requests FOR EACH ROW EXECUTE FUNCTION clinic_private.mirror_lead_trigger('booking');
CREATE TRIGGER clinic_lead_waitlist AFTER INSERT OR UPDATE ON public.waitlist FOR EACH ROW EXECUTE FUNCTION clinic_private.mirror_lead_trigger('waitlist');
CREATE TRIGGER clinic_lead_referral AFTER INSERT OR UPDATE ON clinic_private.referral_flows FOR EACH ROW EXECUTE FUNCTION clinic_private.mirror_lead_trigger('referral');
CREATE TRIGGER clinic_lead_referral_history AFTER INSERT ON clinic_private.referral_flow_history FOR EACH ROW EXECUTE FUNCTION clinic_private.mirror_lead_trigger('referral_history');
CREATE TRIGGER clinic_lead_referral_phone AFTER INSERT ON clinic_private.referral_phone_events FOR EACH ROW EXECUTE FUNCTION clinic_private.mirror_lead_trigger('phone_event');

CREATE FUNCTION public.backfill_clinic_leads() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r record; aid uuid;
BEGIN
 FOR r IN SELECT to_jsonb(c) payload FROM public.whatsapp_conversations c ORDER BY created_at,id LOOP PERFORM clinic_private.mirror_lead_record('conversation',r.payload); END LOOP;
 FOR r IN SELECT to_jsonb(m) payload FROM public.whatsapp_messages m ORDER BY created_at,id LOOP PERFORM clinic_private.mirror_lead_record('message',r.payload); END LOOP;
 FOR r IN SELECT m.id,m.provider_id,m.created_at,l.id lead_id,l.phone FROM public.whatsapp_messages m
 JOIN public.whatsapp_conversations c ON c.id=m.conversation_id JOIN public.clinic_leads l ON l.phone=public.clinic_lead_phone(c.phone)
 -- History may retain provider text/structured types. Only actual file messages
 -- and the legacy media marker have a downloadable attachment.
 WHERE m.message_type IN ('media','imageMessage','videoMessage','audioMessage','documentMessage','stickerMessage')
 AND nullif(m.provider_id,'') IS NOT NULL ORDER BY m.created_at,m.id LOOP
  aid:=public.register_clinic_lead_media(r.lead_id,r.id,'whatsapp-media:'||r.provider_id,'קובץ מוואטסאפ','application/octet-stream',NULL,jsonb_build_object('chat_id',r.phone||'@c.us','message_id',r.provider_id));
  UPDATE public.clinic_lead_attachments SET created_at=least(created_at,r.created_at) WHERE id=aid;
 END LOOP;
 FOR r IN SELECT to_jsonb(b) payload FROM public.guest_booking_requests b ORDER BY created_at,id LOOP PERFORM clinic_private.mirror_lead_record('booking',r.payload); END LOOP;
 FOR r IN SELECT to_jsonb(w) payload FROM public.waitlist w ORDER BY created_at,id LOOP PERFORM clinic_private.mirror_lead_record('waitlist',r.payload); END LOOP;
 FOR r IN SELECT snapshot payload FROM clinic_private.referral_flow_history ORDER BY archived_at,id LOOP PERFORM clinic_private.mirror_lead_record('referral_history',r.payload); END LOOP;
 FOR r IN SELECT to_jsonb(f) payload FROM clinic_private.referral_flows f ORDER BY created_at LOOP PERFORM clinic_private.mirror_lead_record('referral',r.payload); END LOOP;
 FOR r IN SELECT to_jsonb(p) payload FROM clinic_private.referral_phone_events p ORDER BY created_at LOOP PERFORM clinic_private.mirror_lead_record('phone_event',r.payload); END LOOP;
 FOR r IN SELECT to_jsonb(c) payload FROM public.clinic_call_messages c WHERE NOT EXISTS(SELECT 1 FROM clinic_private.referral_phone_events p WHERE p.request_id=c.call_hash) ORDER BY created_at LOOP PERFORM clinic_private.mirror_lead_record('legacy_call',r.payload); END LOOP;
 RETURN jsonb_build_object('leads',(SELECT count(*) FROM public.clinic_leads),'events',(SELECT count(*) FROM public.clinic_lead_events),'attachments',(SELECT count(*) FROM public.clinic_lead_attachments));
END $$;
REVOKE ALL ON FUNCTION public.backfill_clinic_leads() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_clinic_leads() TO service_role;

-- Internal functions are not client capabilities, even if schema USAGE changes later.
REVOKE ALL ON FUNCTION clinic_private.lead_name(text),clinic_private.guard_lead_event(),clinic_private.refresh_lead_patient(uuid),clinic_private.patient_lead_identity_changed(),clinic_private.mirror_lead_record(text,jsonb,jsonb),clinic_private.mirror_lead_trigger() FROM PUBLIC,anon,authenticated,service_role;
SELECT public.backfill_clinic_leads();
COMMIT;
