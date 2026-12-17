import { getGoogleAccessToken } from "./google-auth.ts";
import {
  publicPath,
  site,
  shift,
  type Metrics,
  type Counts,
  type Lead,
} from "./geo-model.ts";

const dims = (values: string[]) => values.map((name) => ({ name }));
export async function response(url: string, options: RequestInit = {}) {
  const res = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) throw Error("provider " + res.status);
  return res;
}
async function post(url: string, token: string, body: unknown) {
  const res = await response(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return res.json();
}
export async function metrics(
  end: string,
  paths: Set<string>,
  property: string,
  gaToken: string,
): Promise<Metrics> {
  const startDate = shift(end, -27),
    endDate = end;
  const m: Metrics = {
    ai: null,
    aiDaily: null,
    leads: null,
    referrals: null,
    bing: null,
    bingStatus: "missing",
    bingDays: 0,
  };
  const ai = async () => {
    const token = await getGoogleAccessToken(
      "https://www.googleapis.com/auth/webmasters.readonly",
    );
    const request = async (dimensions: string[]) => {
      const data = await post(
        "https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aihaveallergy.com/searchAnalytics/query",
        token,
        {
          startDate,
          endDate,
          dimensions,
          type: "web",
          scope: "generativeAi",
          dataState: "final",
          rowLimit: 25000,
        },
      );
      if (data.rows?.length >= 25000) throw Error("truncated");
      return data.rows ?? [];
    };
    // Property totals are distinct from page totals. Never synthesize missing query or position data.
    const [rows, totals] = await Promise.all([
      request(["date", "page"]),
      request(["date"]),
    ]);
    const pages: Record<string, Counts> = {},
      daily: Record<string, Counts> = {};
    const byDay: Record<string, Record<string, Counts>> = {};
    for (const r of rows) {
      const p = publicPath(r.keys[1], paths);
      if (!p) continue;
      const total = (pages[p] ??= { clicks: 0, impressions: 0 });
      const group = (byDay[r.keys[0]] ??= {});
      const record = (group[p] ??= { clicks: 0, impressions: 0 });
      record.clicks += r.clicks;
      record.impressions += r.impressions;
      total.clicks += r.clicks;
      total.impressions += r.impressions;
    }
    for (const r of totals)
      daily[r.keys[0]] = { clicks: r.clicks, impressions: r.impressions };
    m.aiByDay = byDay;
    m.ai = pages;
    m.aiDaily = daily;
  };
  const ga = async () => {
    const report = async (
      dimension: string,
      metric: string,
      filter: unknown,
    ) => {
      const data = await post(
        "https://analyticsdata.googleapis.com/v1beta/properties/" +
          property +
          ":runReport",
        gaToken,
        {
          dateRanges: [{ startDate, endDate }],
          dimensions: dims(["landingPage", dimension]),
          metrics: dims([metric]),
          dimensionFilter: {
            andGroup: {
              expressions: [
                {
                  filter: {
                    fieldName: "hostName",
                    stringFilter: {
                      matchType: "EXACT",
                      value: "ihaveallergy.com",
                    },
                  },
                },
                filter,
              ],
            },
          },
          limit: 10000,
        },
      );
      if (data.rowCount > 10000 || data.metadata?.dataLossFromOtherRow)
        throw Error("truncated");
      return data.rows ?? [];
    };
    const names = [
      "phone_click",
      "whatsapp_click",
      "contact_form_submitted",
      "booking_submitted",
    ];
    const [events, sessions] = await Promise.all([
      report("eventName", "eventCount", {
        andGroup: {
          expressions: [
            {
              filter: {
                fieldName: "sessionDefaultChannelGroup",
                stringFilter: { matchType: "EXACT", value: "Organic Search" },
              },
            },
            {
              filter: {
                fieldName: "eventName",
                inListFilter: { values: names },
              },
            },
          ],
        },
      }),
      report("sessionSource", "sessions", {
        filter: {
          fieldName: "sessionSource",
          stringFilter: {
            matchType: "FULL_REGEXP",
            value:
              "(www[.])?(chatgpt[.]com|chat[.]openai[.]com|perplexity[.]ai|gemini[.]google[.]com|copilot[.]microsoft[.]com|bing|google)",
          },
        },
      }),
    ]);
    const leads: Record<string, Lead> = {},
      referrals: Record<string, number> = {};
    for (const r of events) {
      const [raw, event] = r.dimensionValues.map(
        (d: { value: string }) => d.value,
      );
      const path = publicPath(raw, paths);
      if (!path || !names.includes(event)) continue;
      const counter = (leads[path] ??= {
        phone_click: 0,
        whatsapp_click: 0,
        contact_form_submitted: 0,
        booking_submitted: 0,
      });
      counter[event as keyof Lead] += Number(r.metricValues[0].value);
    }
    for (const r of sessions) {
      const [raw, source] = r.dimensionValues.map(
        (d: { value: string }) => d.value,
      );
      if (!publicPath(raw, paths)) continue;
      referrals[source] =
        (referrals[source] ?? 0) + Number(r.metricValues[0].value);
    }
    m.leads = leads;
    m.referrals = referrals;
  };
  const bing = async () => {
    const key = Deno.env.get("BING_WEBMASTER_API_KEY");
    if (!key) return;
    m.bingStatus = "error";
    const params = new URLSearchParams({ siteUrl: site + "/", apikey: key });
    const res = await response(
      "https://www.bing.com/webmaster/api.svc/json/GetRankAndTrafficStats?" +
        params,
    );
    const data = await res.json();
    const result = { impressions: 0, clicks: 0 };
    for (const row of data.d) {
      const ms = /Date\((\d+)/.exec(row.Date);
      const day = new Date(ms ? Number(ms[1]) : row.Date)
        .toISOString()
        .slice(0, 10);
      if (day < startDate || day > endDate) continue;
      result.clicks += Number(row.Clicks);
      result.impressions += Number(row.Impressions);
      m.bingDays++;
    }
    m.bing = m.bingDays ? result : null;
    m.bingStatus = m.bingDays ? "ok" : "empty";
  };
  await Promise.allSettled([ai(), ga(), bing()]);
  return m;
}
