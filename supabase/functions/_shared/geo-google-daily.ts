import { shift, type Counts } from "./geo-model.ts";

// Domain totals are a different grain from page data. Never sum across pages.
export async function googleAiFeed(
  token: string,
  end: string,
  call: typeof fetch = fetch,
) {
  const start = shift(end, -89);
  const res = await call(
    "https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aihaveallergy.com/searchAnalytics/query",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        startDate: start,
        endDate: end,
        type: "web",
        dimensions: ["date"],
        dataState: "final",
        scope: "generativeAi",
        rowLimit: 100,
      }),
    },
  );
  if (!res.ok) throw Error("Google AI " + res.status);
  const { rows } = await res.json();
  if (!Array.isArray(rows) || !rows.length || rows.length > 90)
    throw Error("Missing Google data");
  const days: Record<string, Counts> = {};
  for (const row of rows) {
    const d = row.keys?.[0];
    if (
      typeof d !== "string" ||
      !/^\d{4}-\d\d-\d\d$/.test(d) ||
      d < start ||
      d > end ||
      shift(d, 0) !== d ||
      days[d] ||
      ![row.clicks, row.impressions].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      )
    )
      throw Error("Invalid Google data");
    days[d] = { clicks: row.clicks, impressions: row.impressions };
  }
  // Missing dates are unknown, including a delayed tail. Keep the last complete feed.
  if (Object.keys(days).length < 28) throw Error("Insufficient Google data");
  return { source: "gsc-api", days };
}
