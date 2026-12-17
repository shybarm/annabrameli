import { useQuery } from "@tanstack/react-query";
import { leadDb } from "@/lib/lead-api";

// Only opaque IDs are selected. Existing clinic RLS applies. No patient data
// or conversation text from the authenticated area is sent to Google.
async function loadEnquiries() {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  async function ids(source: "TA01" | "PR01" | "form" | "preview") {
    const found = new Set<string>();
    for (let start = 0; ; start += 500) {
      let q = leadDb.from("clinic_lead_events").select("lead_id");
      if (source === "preview") {
        q = q.eq("metadata->>verification", "owner_ivr_preview");
      } else if (source === "form") {
        q = q.gte("occurred_at", since).eq("channel", "form").like("source_key", "contact-form:%")
          .eq("metadata->attribution->labels->>utm_source", "google")
          .eq("metadata->attribution->labels->>utm_medium", "cpc");
      } else {
        q = q.gte("occurred_at", since).eq("channel", "whatsapp")
          .eq("metadata->>kind", "message").eq("metadata->>direction", "incoming")
          .eq("delivery_status", "received").like("body", "%(" + source + ")");
      }
      const { data, error } = await q.order("id").range(start, start + 499);
      if (error) throw error;
      for (const row of data || []) found.add(row.lead_id);
      if (!data || data.length < 500) return found;
    }
  }
  const [ta, pr, forms, previews] = await Promise.all([ids("TA01"), ids("PR01"), ids("form"), ids("preview")]);
  const unique = (...groups: Set<string>[]) => new Set(groups.flatMap(g => [...g]).filter(id => !previews.has(id))).size;
  return { total: unique(ta, pr, forms), whatsapp: unique(ta, pr), forms: unique(forms), telAviv: unique(ta) };
}

export function PaidEnquiries({ userId }: { userId?: string }) {
  const { data, isError } = useQuery({
    queryKey: ["paid-enquiries", userId], enabled: Boolean(userId), queryFn: loadEnquiries,
    staleTime: 60_000, refetchInterval: 120_000, retry: 1,
  });
  return <details className="rounded-xl border bg-card px-4 py-3">
    <summary className="cursor-pointer text-sm font-medium">
      פונים מהממומן בגוגל ב־14 הימים האחרונים · {isError ? "אין נתונים זמינים" : data?.total ?? "טוען..."}
    </summary>
    {data && <div className="mt-2 space-y-1 text-sm">
      <p>שלחו הודעת וואטסאפ: {data.whatsapp} · מתוכם מדף תל אביב: {data.telAviv} · שלחו טופס: {data.forms}</p>
      <p className="text-xs text-muted-foreground">כל פונה נספר פעם אחת בסך הכול, גם אם השתמש בשני הערוצים. נכללים טפסים עם סימון הקמפיין והודעות נכנסות עם קוד המקור מאז הפעלת המדידה. שיחות טלפון והודעות ללא קוד אינן נכללות.</p>
    </div>}
  </details>;
}
