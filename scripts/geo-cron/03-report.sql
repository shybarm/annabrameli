-- Keep the last successful snapshot if all requests fail. Never store page HTML.
with clock as (
  select (now() at time zone 'America/Los_Angeles')::date as day
), bounds as (
  select day, day-3 as cutoff, date_trunc('week',day)::date as week from clock
), prev as (
  select (select value from public.clinic_settings where key='geo_autopilot:daily') as last
), checks as (
  select p->>'path' as path,p->>'hash' as hash,(s.value->>'keyOk')::boolean as key_ok,
    coalesce(r.status_code=200 and position('name="geo-revision" content="'||(p->>'hash')||'"' in r.content)>0
      and position('data-ssr="true"' in r.content)>0
      and r.content !~* '<meta[^>]*name="robots"[^>]*noindex',false) as ok
  from public.clinic_settings s cross join lateral jsonb_array_elements(s.value->'pages') p
  left join net._http_response r on r.id=(p->>'request')::bigint
  where s.key='geo_autopilot:batch' and s.updated_at>now()-interval '15 minutes'
    and p->>'path' ~ '^/([a-z0-9א-ת-]+|((blog|knowledge|guides)/[a-z0-9א-ת-]+))?$'
    and p->>'path' !~ '^/(admin|auth|portal|magic|join|patient|verify|intake|reset|api)'
    and p->>'hash' ~ '^[a-f0-9]{64}$'
), verified as (
  select count(*) as checked,bool_and(key_ok) as key_ok,
    jsonb_object_agg(path,hash) filter(where ok) as hashes,
    coalesce(jsonb_agg(path) filter(where not ok),'[]') as failed
  from checks having bool_or(ok)
), traffic as (
  select jsonb_agg(jsonb_build_object('page_path',page_path,'clicks',clicks,'impressions',impressions,
    'avg_position',avg_position,'prev_clicks',prev_clicks,'prev_impressions',prev_impressions) order by impressions desc,page_path) as rows
  from bounds cross join lateral public.geo_page_window('ihaveallergy.com',28,cutoff)
  join checks on path=page_path and ok
), coverage as (
  select count(distinct date) as days from public.gsc_dataset_sync_cursor,bounds
  where property='sc-domain:ihaveallergy.com' and dataset='page' and status='ok' and date between cutoff-55 and cutoff
), analytics as (
  select count(distinct date) as days,sum(sessions) as organic from public.analytics_landing_daily,bounds
  where channel_group='Organic Search' and date between cutoff-27 and cutoff
), delta as (
  select jsonb_agg(path order by path) as paths,
    jsonb_agg('https://ihaveallergy.com'||replace(net._urlencode_string(path),'%2F','/') order by path) as urls
  from checks,prev where ok and last is not null and (last->'baseline'->>path is distinct from hash)
), archive as (
  insert into public.clinic_settings(key,value,updated_at)
  select 'geo_autopilot:archive:'||(last->>'month'),last,now() from prev,bounds,verified
  where last->>'month' ~ '^[0-9]{4}-[0-9]{2}$' and last->>'month'<>to_char(day,'YYYY-MM')
  on conflict(key) do nothing
)
insert into public.clinic_settings(key,value,updated_at)
select 'geo_autopilot:daily',jsonb_build_object(
  'at',now(),'day',day,'end',cutoff,'week',week,'month',to_char(day,'YYYY-MM'),
  'coverage',coverage.days,'organicDays',analytics.days,'organicSessions',organic,
  'checked',checked,'hashes',hashes,'failed',failed,'keyOk',key_ok,
  'baseline',case when last is null then hashes else last->'baseline' end,
  'pending',coalesce(paths,'[]'),'search',coalesce(rows,'[]'),
  'weekly',case when last->>'week'=week::text and jsonb_array_length(last->'weekly')>0 then last->'weekly'
                when coverage.days=56 then coalesce(rows,'[]') else '[]' end,
  'indexNow',case when not key_ok then 'מפתח לא אומת' when last is null then 'נוצר בסיס להשוואה'
                  when paths is null then 'אין שינויים מאומתים' else 'ממתין לאישור קליטה' end,
  'request',case when key_ok and urls is not null and jsonb_array_length(urls)<=300
    and not exists(select from public.clinic_settings where key='geo_autopilot:report' and updated_at>now()-interval '12 hours')
    then net.http_post('https://api.indexnow.org/indexnow',body:=jsonb_build_object(
      'host','ihaveallergy.com','key','e648c462dbbd1efbbd6f24b76bbac284','urlList',urls),timeout_milliseconds:=15000) end
),now() from bounds,prev,verified,traffic,coverage,analytics,delta
on conflict(key) do update set value=excluded.value,updated_at=excluded.updated_at;
