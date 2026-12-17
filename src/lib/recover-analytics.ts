import { supabase } from "@/integrations/supabase/client";
import { settledSearchDay, shiftDay } from "@/lib/geo/reporting-window";

// Staff-only fallback for missed scheduled runs. Requests use the current staff
// session and the same protected endpoints as the existing organic report.
export async function recoverAnalytics(yesterday: string, latest?: string) {
  if (latest && latest >= yesterday) return false;
  const key = "clinic:last-analytics-recovery";
  try {
    if (Number(localStorage.getItem(key)) > Date.now() - 3_600_000) return false;
    localStorage.setItem(key, String(Date.now()));
  } catch { /* Existing query caching still limits attempts. */ }
  const end = settledSearchDay();
  // The slower Search Console import must not delay the dashboard card.
  void supabase.functions.invoke("gsc-sync", { body: {
    mode: "backfill", properties: ["sc-domain:ihaveallergy.com", "sc-domain:seo.ihaveallergy.com"],
    startDate: shiftDay(end, -6), endDate: end, maxDays: 14,
  } }).catch(() => undefined);
  const ga = await supabase.functions.invoke("ga4-sync", { body: {
    mode: "sync", startDate: shiftDay(yesterday, -6), endDate: yesterday,
  } });
  return !ga.error && ga.data?.status === "ok";
}
