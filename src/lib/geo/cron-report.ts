import {
  rank,
  type Page,
  type Report,
  type Search,
} from "../../../supabase/functions/_shared/geo-model.ts";

export type Daily = Pick<
  Report,
  | "at"
  | "end"
  | "coverage"
  | "checked"
  | "hashes"
  | "pending"
  | "indexNow"
  | "week"
  | "month"
> & {
  day: string;
  weekly: Search[];
  failed: string[];
  organicDays: number;
  organicSessions: number | null;
};

// A stale scan must never recommend an edit to a newer version of a page.
// The SQL scheduler retains the first complete search window for each week.
export function cronReport(daily: Daily, pages: Page[]): Report {
  const {
    at,
    end,
    coverage,
    checked,
    hashes,
    pending,
    indexNow,
    week,
    month,
    failed,
    weekly,
    day,
  } = daily;
  if (
    !Array.isArray(weekly) ||
    !Array.isArray(failed) ||
    !hashes ||
    !Number.isFinite(Date.parse(at)) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(end)
  )
    throw Error("Invalid GEO report");
  const matched = pages.filter((p) => hashes[p.path] === p.hash);
  const issues = failed.map((path) => "נדרש אימות לגרסת " + path);
  for (const p of matched)
    for (const target of p.missing) issues.push(p.path + " ← " + target);
  const metrics = {
    ai: null,
    aiDaily: null,
    leads: null,
    referrals: null,
    bing: null,
    bingStatus: "missing",
    bingDays: 0,
  };
  return {
    ...metrics,
    at,
    end,
    week,
    month,
    coverage,
    checked,
    hashes,
    pending,
    indexNow,
    verified: Object.keys(hashes),
    issues,
    experiments: [],
    proposals: rank(matched, weekly, metrics, day, coverage),
  };
}
