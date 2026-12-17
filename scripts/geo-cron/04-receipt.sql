-- Advance only hashes accepted for processing. This is not proof of indexing.
update public.clinic_settings s set value=s.value||jsonb_build_object(
  'indexNow',case when r.status_code in (200,202) then 'נקלטו '||jsonb_array_length(value->'pending')||' כתובות' else 'ממתין לניסיון חוזר' end,
  'baseline',case when r.status_code in (200,202) then (value->'baseline')||(value->'hashes') else value->'baseline' end,
  'pending',case when r.status_code in (200,202) then '[]'::jsonb else value->'pending' end,
  'request',null,'response',r.status_code),updated_at=now()
from net._http_response r where s.key='geo_autopilot:daily' and s.updated_at>now()-interval '10 minutes'
  and (value->>'request')::bigint=r.id;
