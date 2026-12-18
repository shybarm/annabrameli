-- Retry at most one incomplete question per provider per slot, once per day.
-- Use the fixed questions from the initial run. Never submit stored free text.
with questions as (
 select array[
 'מי מטפל באלרגיה למזון אצל תינוקות בשרון?',
 'איפה אפשר לעשות בדיקת אלרגיה פרטית לילדים?',
 'אלרגולוג פרטי למבוגרים במרכז',
 'איפה עושים תגר מזון לילדים בשרון?',
 'מי מבצע טיפול להפחתת רגישות למזון?'
 ] as list
), candidates as (
 select distinct on (engine) s.key,engine,list[q+1] prompt
 from questions, generate_series(0,4) q, unnest(array['exa','you']) engine,
 public.clinic_settings s, public.clinic_settings report
 where report.key='geo_autopilot:discovery'
 and s.key='geo_autopilot:lookup:'||((now() at time zone 'utc')::date)::text||':'||q||':'||engine
 and s.value->>'engine'=engine and s.value->>'q'=q::text
 and s.updated_at<now()-interval '35 minutes' and not (s.value ? 'retried')
 and coalesce(report.value->'observations'->substring(s.key from length('geo_autopilot:lookup:')+1)->>'status','unavailable')
 in ('unavailable','no_data')
 order by engine,s.key
)
update public.clinic_settings s set updated_at=now(),
 value=s.value||jsonb_build_object('retried',true,'rid',
 net.http_post(case engine when 'exa' then 'https://mcp.exa.ai/mcp' else 'https://api.you.com/mcp/free' end,
 headers:='{"Content-Type":"application/json","Accept":"application/json, text/event-stream"}'::jsonb,
 body:=jsonb_build_object('jsonrpc','2.0','id',2,'method','tools/call','params',
 jsonb_build_object('name',case engine when 'exa' then 'web_search_exa' else 'you-search' end,
 'arguments',jsonb_build_object('query',prompt,case engine when 'exa' then 'numResults' else 'count' end,10))),
 timeout_milliseconds:=20000))
 from candidates c where s.key=c.key and not (s.value ? 'retried')
 returning s.key;
