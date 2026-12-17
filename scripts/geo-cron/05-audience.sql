-- Independent of web crawling. Never retain raw query strings, visitor identifiers or private paths.
with bounds as (
  select (now() at time zone 'America/Los_Angeles')::date - 3 as cutoff
), days as (
  select date, fetched_at from public.analytics_daily,bounds
  where date between cutoff-27 and cutoff
), landings as (
  select a.date, a.channel_group='AI Assistant' as ai, a.sessions,
    substring(a.landing_page_url from '[?&]geo_ref=(chatgpt|copilot|gemini|perplexity|claude|grok|deepseek|bing)(?:&|$)') as engine
  from public.analytics_landing_daily a join days using(date)
  where a.landing_page_path in (
    select jsonb_object_keys(value->'hashes') from public.clinic_settings where key='geo_autopilot:daily'
  )
), history as (
  select d.date,coalesce(sum(l.sessions) filter(where ai),0) as sessions
  from days d left join landings l using(date) group by d.date
), referrals as (
  -- The GA sync groups multiple raw URLs into a channel/path/day. A marker
  -- proves only one landing per grouped row, never all sessions in that row.
  select engine,count(*) n from landings where engine is not null and sessions>0 group by engine
)
insert into public.clinic_settings(key,value,updated_at)
select 'geo_autopilot:audience',jsonb_build_object(
 'at',now(),'end',cutoff,'coverage',(select count(*) from days),
 'fetched',(select max(fetched_at) from days),
 'daily',(select jsonb_object_agg(date,sessions) from history),
 'referrals',coalesce((select jsonb_object_agg(engine,n) from referrals),'{}'::jsonb)
),now() from bounds where exists(select from days)
and exists(select from public.clinic_settings where key='geo_autopilot:daily' and value->>'checked' is not null)
on conflict(key) do update set value=excluded.value,updated_at=excluded.updated_at;
