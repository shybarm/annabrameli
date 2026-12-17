-- Independently date each series, and never impute missing data as zero.
with bounds as (
 select (now() at time zone 'America/Los_Angeles')::date-2 cutoff
), input as (
 select split_part(s.key,':',3) channel,updated_at,s.value->>'source' origin, d.key::date as day,d.value counts
 from public.clinic_settings s cross join lateral jsonb_each(
 case when s.key in ('geo_autopilot:feed:google','geo_autopilot:feed:bing','geo_autopilot:feed:microsoft')
 and jsonb_typeof(s.value->'days')='object' then s.value->'days' else '{}' end) d
 where d.key ~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9]$'
), clean as (
 select * from input,bounds where day between cutoff-180 and cutoff
 and case when channel='microsoft' then counts->>'citations' ~ '^[0-9]{1,10}$'
 else counts->>'clicks' ~ '^[0-9]{1,10}$' and counts->>'impressions' ~ '^[0-9]{1,10}$' end
), windows as (
 select *,count(*) over(partition by channel order by day range between interval '27 days' preceding and current row) n from clean
), limits as (
 select channel,max(day) filter(where n=28) through,max(day) latest from windows group by channel
), results as (
 select channel,jsonb_build_object(
  'start',through-27,'end',through,'latest',latest,'at',max(updated_at),'source',max(origin),
  'clicks',sum((counts->>'clicks')::bigint) filter(where day>through-28),
  'impressions',sum((counts->>'impressions')::bigint) filter(where day>through-28),
  'citations',sum((counts->>'citations')::bigint) filter(where day>through-28),
  'history',count(*),'days',jsonb_object_agg(day,counts)
 ) data
 from clean join limits using(channel) where day between through-89 and through
 group by channel,through,latest
), samples as (
 select distinct on (s->>'engine',s->>'day',s->>'question') s
 from public.clinic_settings c cross join lateral jsonb_array_elements(
 case when c.key='geo_autopilot:samples' and jsonb_typeof(value)='array' then value else '[]' end) r(s)
 where s->>'day' between ((now() at time zone 'UTC')::date-27)::text and (now() at time zone 'UTC')::date::text
 and jsonb_typeof(s->'mentioned')='boolean'
), mentions as (
 select s->>'engine' engine, count(*) n,count(*) filter(where s->>'mentioned'='true') named,
 count(*) filter(where length(s->>'cited')>0) cited from samples group by 1
)
insert into public.clinic_settings as old(key,value,updated_at)
select 'geo_autopilot:sources',jsonb_build_object('at',now(),'cutoff',(select cutoff from bounds),
 'reports',coalesce((select jsonb_object_agg(channel,data) from results),'{}'),
 'mentions',coalesce((select jsonb_object_agg(engine,jsonb_build_object('n',n,'named',named,'cited',cited)) from mentions),'{}')
), now()
on conflict(key) do update set value=jsonb_set(excluded.value,'{reports}',coalesce(old.value->'reports','{}')||(excluded.value->'reports')),updated_at=excluded.updated_at;
