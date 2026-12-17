-- Daily UTC. Stand down if the Edge runner has produced a fresh report.
insert into public.clinic_settings(key,value,updated_at)
select 'geo_autopilot:fetch',jsonb_build_object(
  'manifest',net.http_get('https://ihaveallergy.com/geo-inventory.json',timeout_milliseconds:=15000),
  'key',net.http_get('https://ihaveallergy.com/e648c462dbbd1efbbd6f24b76bbac284.txt',timeout_milliseconds:=10000)
), now() where not exists (
  select from public.clinic_settings where key='geo_autopilot:report' and updated_at>now()-interval '12 hours'
)
on conflict(key) do update set value=excluded.value,updated_at=excluded.updated_at;
