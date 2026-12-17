// Print a single configuration statement. No database credentials or API keys.
import { readFileSync } from "node:fs";
const names = ["inventory", "pages", "report", "receipt", "audience", "sources"];
const jobs = names.map((name, index) => {
  const source = new URL(`./0${index + 1}-${name}.sql`, import.meta.url);
  const sql = readFileSync(source, "utf8").trim();
  if (sql.includes("$sql$")) throw Error("Reserved SQL delimiter");
  return `('geo-daily-${name}', '${48 + 2 * index} 4 * * *', $sql$${sql}$sql$)`;
});
console.log(`with plan(name, timing, cmd) as (values ${jobs.join(",\n")})
select name,timing,cron.schedule(name,timing,cmd) as jobid from plan
where not exists(select from cron.job where jobname=plan.name)
order by name;`);
