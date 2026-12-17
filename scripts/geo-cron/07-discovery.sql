-- Fixed public, unbranded questions only. One pair of free requests per time slot.
with slot as (
 select (now() at time zone 'utc')::date as day,
        ((extract(minute from now() at time zone 'utc')::int / 4 + 4) % 5) as q
), questions as (
 select array[
 'מי מטפל באלרגיה למזון אצל תינוקות בשרון?',
 'איפה אפשר לעשות בדיקת אלרגיה פרטית לילדים?',
 'אלרגולוג פרטי למבוגרים במרכז',
 'איפה עושים תגר מזון לילדים בשרון?',
 'מי מבצע טיפול להפחתת רגישות למזון?'
 ] as list
), jobs as (
 select day,q,list[q+1] prompt,engine,
 'geo_autopilot:lookup:'||day||':'||q||':'||engine as name
 from slot,questions,unnest(array['exa','you']) engine
)
insert into public.clinic_settings(key,value,updated_at)
select name,jsonb_build_object('engine',engine,'q',q,'day',day,'rid',
 net.http_post(case engine when 'exa' then 'https://mcp.exa.ai/mcp' else 'https://api.you.com/mcp/free' end,
 headers:='{"Content-Type":"application/json","Accept":"application/json, text/event-stream"}'::jsonb,
 body:=jsonb_build_object('jsonrpc','2.0','id',2,'method','tools/call','params',
 jsonb_build_object('name',case engine when 'exa' then 'web_search_exa' else 'you-search' end,
 'arguments',jsonb_build_object('query',prompt,case engine when 'exa' then 'numResults' else 'count' end,10))),
 timeout_milliseconds:=20000)),now()
from jobs where not exists (select 1 from public.clinic_settings where key=name)
on conflict(key) do nothing;
