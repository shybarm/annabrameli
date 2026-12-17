-- MCP response bodies expire in pg_net. Only counts and source positions persist.
with requests as materialized (
 select s.key, s.value->>'day' d, s.value->>'engine' engine,(s.value->>'q')::int q,
 r.status_code,case when r.status_code=200 and octet_length(r.content)<=600000 then r.content end body
 from public.clinic_settings s left join net._http_response r on r.id=case
 when s.key like 'geo_autopilot:lookup:%' then (s.value->>'rid')::bigint end
 where s.key like 'geo_autopilot:lookup:%' and s.updated_at between now()-interval '25 minutes' and now()-interval '30 seconds'
), envelopes as (
 select key,engine,case when pg_input_is_valid(line,'jsonb') then line::jsonb end payload
 from requests, lateral regexp_split_to_table(regexp_replace(body,'(^|\n)data: *','\1','g'),E'\n') line
 where line like '{%"result":%'
), results as (
 select key,engine,payload#>>'{result,content,0,text}' as content
 from envelopes where payload->>'id'='2' and coalesce(payload#>>'{result,isError}','false')='false'
), items as (
 select key,n,hit->>'url' url,concat_ws(' ',hit->>'title',hit->>'description',hit->'snippets') prose
 from results, lateral jsonb_array_elements(case when engine='you' and pg_input_is_valid(content,'jsonb')
 then case when jsonb_typeof(content::jsonb#>'{results,web}')='array' then content::jsonb#>'{results,web}' end end)
 with ordinality x(hit,n)
 union all
 select key,n,substring(part from E'^[^\n]*\nURL: (https?://[^\n ]+)'),part
 from results, lateral regexp_split_to_table(content,E'\nTitle: ') with ordinality x(part,n)
 where engine='exa' and content like 'Title: %'
), classified as (
 select key,n, url ~* '^https?://(www[.])?ihaveallergy[.]com(/|$)' own,
 regexp_replace(prose,'https?://[^[:space:]]+','','gi') ~* '(^|[^א-תa-z])([בלהו]?אנה[[:space:]]+ברמלי|anna[[:space:]]+brameli)([^א-תa-z]|$)' named
 from items where url ~* '^https?://[a-z0-9.-]+(/|$)' and length(prose)>3
), totals as (
 select key,count(*) n,count(*) filter(where own) pages,min(n) filter(where own) first_hit,
 count(*) filter(where named) named,count(*) filter(where named and not own) outside
 from classified group by key having count(*) between 1 and 10
), batch as (
 select d||':'||q||':'||engine id,jsonb_build_object('day',d,'engine',engine,'q',q,
 'n',n,'pages',pages,'first',first_hit,'named',named,'external',outside,
 'status',case when n is not null then 'ok' when status_code=200 then 'no_data' else 'unavailable' end) item
 from requests left join totals using(key)
), history as (
 select k id,v item from public.clinic_settings s, lateral jsonb_each(case when s.key='geo_autopilot:discovery' then s.value->'observations' end) x(k,v)
 where s.key='geo_autopilot:discovery' and v->>'day'>=((now() at time zone 'utc')::date-55)::text
 and not exists(select 1 from batch where id=k)
), prune as (
 delete from public.clinic_settings where key like 'geo_autopilot:lookup:%' and updated_at<now()-interval '2 days'
)
insert into public.clinic_settings(key,value,updated_at)
select 'geo_autopilot:discovery',jsonb_build_object('at',now(),'observations',jsonb_object_agg(id,item)),now()
from (select * from history union all select * from batch) final
having exists(select 1 from batch)
on conflict(key) do update set value=excluded.value,updated_at=excluded.updated_at;
