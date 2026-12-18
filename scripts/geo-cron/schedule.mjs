// Print a single configuration statement. No database credentials or API keys.
import { readFileSync } from "node:fs";
const names = [
  "inventory",
  "pages",
  "report",
  "receipt",
  "audience",
  "sources",
  "discovery",
  "discovery-results",
  "discovery-retry",
];
const jobs = names.map((name, index) => {
  const source = new URL(`./0${index + 1}-${name}.sql`, import.meta.url);
  const sql = readFileSync(source, "utf8").trim();
  if (sql.includes("$sql$")) throw Error("Reserved SQL delimiter");
  const timing =
    index < 6
      ? `${48 + 2 * index} 4 * * *`
      : index === 6
        ? "4,8,12,16,20 5 * * *"
        : index === 7
          ? "6,10,14,18,22 5,6 * * *"
          : "4,8,12,16,20 6 * * *";
  return `('geo-daily-${name}', '${timing}', $sql$${sql}$sql$)`;
});
// Browser deliveries can arrive after the early rollup. Reuse the same SQL
// after Pacific midnight and later in the working day, with no provider calls.
const refresh = readFileSync(new URL('./06-sources.sql', import.meta.url), 'utf8').trim();
jobs.push(`('geo-daily-sources-refresh', '1 8,16 * * *', $sql$${refresh}$sql$)`);
// A new browser feed must not wait for the next fixed reporting window.
// Check only timestamps for the three feed keys. No API calls or writes when idle.
const onDelivery = `do $delivery$
begin
  if exists (
    select 1 from public.clinic_settings f
    left join public.clinic_settings summary on summary.key='geo_autopilot:sources'
    where f.key in ('geo_autopilot:feed:google', 'geo_autopilot:feed:bing', 'geo_autopilot:feed:microsoft')
      and f.updated_at > coalesce(summary.updated_at, '-infinity'::timestamptz)
      and f.updated_at <= now() - interval '20 seconds'
  ) then
${refresh}
  end if;
end
$delivery$;`;
jobs.push(`('geo-daily-sources-delivery', '*/5 * * * *', $sql$${onDelivery}$sql$)`);
console.log(`with plan(name, timing, cmd) as (values ${jobs.join(",\n")})
select name,timing,cron.schedule(name,timing,cmd) as jobid from plan
where not exists(select from cron.job where jobname=plan.name)
order by name;`);
