-- Only permit the public site, safe route segments and bounded fanout.
with source as (
  select m.content::jsonb as items, coalesce(k.status_code=200 and trim(k.content)='e648c462dbbd1efbbd6f24b76bbac284',false) as key_ok
  from public.clinic_settings s
  join net._http_response m on m.id=(s.value->>'manifest')::bigint and m.status_code=200
  left join net._http_response k on k.id=(s.value->>'key')::bigint
  where s.key='geo_autopilot:fetch' and s.updated_at>now()-interval '10 minutes'
    and length(m.content)<700000 and left(m.content,1)='['
), routes as (
  select p->>'path' as path,p->>'hash' as hash,key_ok,jsonb_array_length(items) as total
  from source cross join lateral jsonb_array_elements(items) p
  where jsonb_array_length(items) between 1 and 300 and p->>'hash' ~ '^[a-f0-9]{64}$'
    and length(p->>'path')<200
    and p->>'path' ~ '^/([a-z0-9א-ת-]+|((blog|knowledge|guides)/[a-z0-9א-ת-]+))?$'
    and p->>'path' !~ '^/(admin|auth|portal|magic|join|patient|verify|intake|reset|api)'
), batch as materialized (
  select *, 'https://ihaveallergy.com'||replace(net._urlencode_string(path),'%2F','/') url from routes
), requests as materialized (
  select *,net.http_get(url,timeout_milliseconds:=15000) as request_id from batch
  where total=(select count(distinct path) from batch)
)
insert into public.clinic_settings(key,value,updated_at)
select 'geo_autopilot:batch',jsonb_build_object('keyOk',bool_and(key_ok),'pages',
  jsonb_agg(jsonb_build_object('path',path,'hash',hash,'request',request_id,'url',url))),now()
from requests having count(*)>0
on conflict(key) do update set value=excluded.value,updated_at=excluded.updated_at;
