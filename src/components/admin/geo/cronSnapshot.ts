import type { Discovery } from "@/lib/geo/discovery";
import type { Sources } from "./GeoFeed";
import type { Audience, Verified } from "./GeoSources";
import { supabase } from "@/integrations/supabase/client";
import { cronReport, type Daily } from "@/lib/geo/cron-report";
import {
  shift,
  type Sample,
  type Citation,
  type Page,
  type Draft,
} from "../../../../supabase/functions/_shared/geo-model";

// Staff RLS remains in force. No clinical tables, privileged key, or approval
// writes are needed to display the scheduled scan.
export async function cronSnapshot(pages: Page[]) {
  const today = new Date().toISOString().slice(0, 10);
  const archive =
    "geo_autopilot:archive:" + shift(today.slice(0, 7) + "-01", -1).slice(0, 7);
  const [settings, drafts] = await Promise.all([
    supabase
      .from("clinic_settings")
      .select("key,value")
      .in("key", [
        "geo_autopilot:daily",
        "geo_autopilot:sources",
        "geo_autopilot:discovery",
        "geo_autopilot:audience",
        "geo_autopilot:verified-sources",
        archive,
        "geo_autopilot:samples",
        "geo_autopilot:citations",
      ]),
    supabase
      .from("page_content_overrides")
      .select("page_id,updated_at,sections")
      .eq("version_label", "draft"),
  ]);
  const daily = settings.data?.find((s) => s.key === "geo_autopilot:daily")
    ?.value as unknown as Daily;
  if (settings.error || !daily) throw Error("No staff report");
  const queue: Draft[] | undefined = drafts.data?.map((d) => ({
    pageId: d.page_id,
    updated: d.updated_at,
    hash: d.page_id + "|" + d.updated_at,
    sections: Array.isArray(d.sections)
      ? (d.sections.filter(
          (s) =>
            s &&
            typeof s === "object" &&
            "content" in s &&
            typeof s.content === "string" &&
            "heading" in s &&
            typeof s.heading === "string",
        ) as Draft["sections"])
      : [],
  }));
  const samples = (settings.data?.find((s) => s.key === "geo_autopilot:samples")
    ?.value ?? []) as unknown as Sample[];
  const citations = (settings.data?.find(
    (s) => s.key === "geo_autopilot:citations",
  )?.value ?? []) as unknown as Citation[];
  const audience = settings.data?.find(
    (s) => s.key === "geo_autopilot:audience",
  )?.value as unknown as Audience | undefined;
  const verified = settings.data?.find(
    (s) => s.key === "geo_autopilot:verified-sources",
  )?.value as unknown as Verified | undefined;
  const sources = settings.data?.find((s) => s.key === "geo_autopilot:sources")
    ?.value as unknown as Sources | undefined;
  const report = cronReport(daily, pages);
  if (verified?.end === report.end) {
    report.ai = verified.pages;
    report.aiDaily = verified.totals;
    const bing = Object.values(verified.bing ?? {});
    if (bing.length === 28) {
      report.bing = {
        impressions: bing.reduce((sum, r) => sum + r.impressions, 0),
        clicks: bing.reduce((sum, r) => sum + r.clicks, 0),
      };
      report.bingStatus = "imported";
      report.bingDays = bing.length;
    }
  }
  return {
    failed: daily.failed,
    discovery: settings.data?.find((s) => s.key === "geo_autopilot:discovery")
      ?.value as unknown as Discovery | undefined,
    sources,
    audience,
    verified,
    samples,
    citations,
    report,
    prior: settings.data?.find((s) => s.key === archive)?.value ?? null,
    queue,
    reviews: [],
    configured: false,
    canReview: false,
    organicDays: daily.organicDays,
    organicSessions: daily.organicSessions,
  };
}

// Let Supabase enforce the admin write policy. Compare timestamps to prevent
// a simultaneous import in a different tab from losing observations.
export async function saveMeasurements(
  kind: "samples" | "citations",
  merge: (old: unknown) => Sample[] | Citation[],
) {
  const key = "geo_autopilot:" + kind;
  const table = () => supabase.from("clinic_settings");
  const { data, error } = await table()
    .select("value,updated_at")
    .eq("key", key)
    .maybeSingle();
  if (error) throw error;
  const row = {
    key,
    value: merge(data?.value ?? []),
    updated_at: new Date().toISOString(),
  };
  const write = data
    ? table().update(row).eq("key", key).eq("updated_at", data.updated_at)
    : table().insert(row);
  const saved = await write.select("key").single();
  if (saved.error || saved.data?.key !== key)
    throw Error("Write failed or concurrent edit");
}
