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
console.log(`with plan(name, timing, cmd) as (values ${jobs.join(",\n")})
select name,timing,cron.schedule(name,timing,cmd) as jobid from plan
where not exists(select from cron.job where jobname=plan.name)
order by name;`);
