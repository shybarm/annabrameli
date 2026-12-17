import { LocalMentions } from "./LocalMentions";
import { GeoDiscovery } from "./GeoDiscovery";
import type { Discovery } from "@/lib/geo/discovery";
import { AnswerAnalyzer, GeoFeed, type Sources } from "./GeoFeed";
import { GeoMailReview } from "./GeoMailReview";
import { GeoSources, type Audience, type Verified } from "./GeoSources";
import { useAuth } from "@/hooks/useAuth";
import { cronSnapshot, saveMeasurements } from "./cronSnapshot";
import {
  GEO_RUN_APPROVED,
  GEO_EDGE_ENABLED,
} from "../../../../supabase/functions/_shared/geo-release";
import type {
  Draft,
  DraftVerdict,
} from "../../../../supabase/functions/_shared/geo-model";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowUpLeft,
  ChevronDown,
  Download,
  RefreshCw,
  ShieldCheck,
  Telescope,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useOrganicOpportunities } from "@/hooks/useOrganicOpportunities";
import {
  combineSamples,
  parseSample,
  parseCitations,
  weeklySignals,
  prompts,
  engines,
  rank,
  shift,
  inventory,
  type Citation,
  type Decision,
  type Page,
  type Report,
  type Sample,
} from "../../../../supabase/functions/_shared/geo-model";

type Snapshot = {
  report: Report | null;
  prior: unknown;
  audience?: Audience;
  sources?: Sources;
  discovery?: Discovery;
  verified?: Verified;
  organicDays?: number;
  organicSessions?: number | null;
  queue?: Draft[];
  verdicts?: DraftVerdict[];
  reviews: Decision[];
  samples?: Sample[];
  citations?: Citation[];
  canReview: boolean;
  configured: boolean;
};
const fmt = (n?: number) =>
  n == null ? "אין נתון" : n.toLocaleString("he-IL");
const date = (s: string) => new Date(s).toLocaleDateString("he-IL");
const field =
  "rounded-lg border bg-background px-3 py-2 min-w-0 max-w-full text-sm";
async function invoke(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("geo-autopilot", {
    body,
  });
  if (error || data?.error)
    throw Error("הפעולה לא הושלמה. יש לבדוק הרשאה, נתונים וזמינות שירות.");
  return data;
}
function download(value: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function Measurements({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="divide-y">
      {items.map(([label, n]) => (
        <div
          className="flex justify-between items-baseline py-2 gap-3"
          key={label}
        >
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold tabular-nums text-end break-words">
            {typeof n === "number" ? fmt(n) : n}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function GeoAutopilot() {
  const { isAdmin } = useAuth();
  const persist = GEO_RUN_APPROVED && (GEO_EDGE_ENABLED || isAdmin);
  const organic = useOrganicOpportunities(28);
  const catalog = useQuery<Page[]>({
    queryKey: ["geo-inventory"],
    queryFn: async () =>
      inventory(
        await (
          await fetch("/geo-inventory.json", { cache: "no-store" })
        ).json(),
      ),
    retry: false,
  });
  const edge = GEO_RUN_APPROVED && GEO_EDGE_ENABLED;
  const state = useQuery<Snapshot>({
    queryKey: ["geo-autopilot", edge, catalog.data?.map((p) => p.hash)],
    enabled: GEO_RUN_APPROVED && (edge || !!catalog.data),
    queryFn: () =>
      edge ? invoke({ action: "read" }) : cronSnapshot(catalog.data ?? []),
    retry: false,
    staleTime: 60000,
  });
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [question, setQuestion] = useState(0);
  const [kind, setKind] = useState("samples");
  const [localSamples, setLocalSamples] = useState<Sample[]>([]);
  const [localCitations, setLocalCitations] = useState<Citation[]>([]);
  const action = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      if (edge) return invoke(body);
      if (
        body.action !== "import" ||
        !Array.isArray(body.rows) ||
        !body.rows.length ||
        body.rows.length > 500
      )
        throw Error("Invalid input");
      const today = new Date().toISOString().slice(0, 10);
      const paths = new Set((catalog.data ?? []).map((p) => p.path));
      if (body.kind === "samples") {
        const rows = body.rows.map((row) => parseSample(row, paths, today));
        if (persist)
          return saveMeasurements("samples", (old) =>
            combineSamples(old as Sample[], rows),
          );
        setLocalSamples((prev) => combineSamples(prev, rows));
      } else {
        const rows = parseCitations(body.rows, paths, today);
        if (persist)
          return saveMeasurements("citations", (old) =>
            [
              ...new Map(
                [...(old as Citation[]), ...rows].map((c) => [
                  c.day + c.path,
                  c,
                ]),
              ).values(),
            ]
              .sort((a, b) => b.day.localeCompare(a.day))
              .slice(0, 5000),
          );
        setLocalCitations((prev) => [
          ...new Map(
            [...prev, ...rows].map((c) => [c.day + c.path, c]),
          ).values(),
        ]);
      }
    },
    onMutate: () => setNotice(""),
    onSuccess: async () => {
      if (!persist) {
        setNotice("נקלט לתצוגה המקומית. ייצאו דוח לפני יציאה מהמסך.");
        return;
      }
      await Promise.all([
        state.refetch(),
        organic.refetch(),
        catalog.refetch(),
      ]);
      setNotice("הפעולה הושלמה. הנתונים נטענו מחדש.");
    },
    onError: () =>
      setNotice(
        "הפעולה לא נשמרה. בדקו הרשאה, תקינות קובץ וגרסת העמוד ונסו שוב.",
      ),
  });
  const data = state.data,
    report = data?.report,
    pages = catalog.data ?? [],
    google = organic.data;
  const end = google?.endDate ?? report?.end;
  const eligible =
    !!google &&
    google.pageDays === 28 &&
    google.prevPageDays === 28 &&
    !google.unavailable;
  const current =
    !!report &&
    (report.end === end || report.end === shift(end, -1)) &&
    report.coverage === 56 &&
    Date.now() - Date.parse(report.at) < 48 * 3600000;
  const period = report?.end ?? end;
  const observations = combineSamples(data?.samples ?? [], localSamples);
  const signals =
    report?.signals ??
    weeklySignals(observations, new Date().toISOString().slice(0, 10));
  const samples = observations.filter(
    (s) => s.day >= shift(new Date().toISOString().slice(0, 10), -27),
  );
  const selection = samples.filter(
    (s) => filter === "all" || s.engine === filter,
  );
  const rivals = new Map<string, number>();
  selection.forEach((s) =>
    s.competitors.forEach((d) => rivals.set(d, (rivals.get(d) ?? 0) + 1)),
  );
  const citations =
    [
      ...new Map(
        [...(data?.citations ?? []), ...localCitations].map((c) => [
          c.day + c.path,
          c,
        ]),
      ).values(),
    ].filter((c) => period && c.day >= shift(period, -27) && c.day <= period) ??
    [];
  const proposals = eligible
    ? current
      ? report.proposals
      : rank(
          pages,
          google.opportunities.map((o) => ({
            page_path: o.pagePath,
            impressions: o.impressions,
            clicks: o.clicks,
            avg_position: o.position,
            prev_impressions: o.trend.prevImpressions,
            prev_clicks: o.trend.prevClicks,
          })),
          {
            ai: null,
            aiDaily: null,
            leads: null,
            referrals: null,
            bing: null,
            bingStatus: "missing",
            bingDays: 0,
          },
          end,
          56,
        )
    : [];
  const ai = report?.aiDaily ? Object.values(report.aiDaily) : [];
  const leads = report?.leads ? Object.values(report.leads) : null;
  const totals = google?.totals;
  const ready =
    (GEO_RUN_APPROVED ? !!data : pages.length > 0) && !action.isPending;
  const template =
    kind === "samples"
      ? {
          day: "YYYY-MM-DD",
          engine: "ChatGPT",
          question: 0,
          mentioned: false,
          cited: "",
          competitors: [],
          accurate: null,
        }
      : { day: "YYYY-MM-DD", path: "/services", citations: 0 };
  const [pending, setPending] = useState("");
  const busy = state.isFetching || organic.isFetching || action.isPending;
  return (
    <div
      dir="rtl"
      className="space-y-5 text-sm [&_summary]:cursor-pointer [&_summary]:font-semibold [&_summary]:py-3"
    >
      <section className="border rounded-2xl overflow-hidden bg-card">
        <div className="flex flex-wrap gap-4 items-center justify-between p-5 bg-[#104844] text-white">
          <div>
            <h2 className="text-xl font-bold flex gap-2 items-center">
              <Telescope className="w-5 h-5" />
              GEO Autopilot
            </h2>
            <p className="text-teal-50 mt-1">
              {report
                ? "סריקה אחרונה " + new Date(report.at).toLocaleString("he-IL")
                : GEO_RUN_APPROVED
                  ? "ממתינים לדוח הסריקה הראשון"
                  : "תצוגה מקומית על בסיס נתוני החיפוש הקיימים"}{" "}
              · פרסום דרך Git בלבד
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                edge && data
                  ? action.mutate({ action: "run" })
                  : void Promise.all([
                      GEO_RUN_APPROVED && state.refetch(),
                      organic.refetch(),
                      catalog.refetch(),
                    ])
              }
            >
              <RefreshCw
                className={
                  busy ? "animate-spin motion-reduce:animate-none" : ""
                }
                size={15}
              />
              {busy
                ? "מעדכן נתונים"
                : !edge
                  ? "רענון נתונים"
                  : data
                    ? "עדכון וסריקה"
                    : GEO_RUN_APPROVED
                      ? "ניסיון חיבור נוסף"
                      : "רענון נתונים"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!end}
              onClick={() =>
                download(
                  {
                    end,
                    totals,
                    report,
                    proposals,
                    samples,
                    citations,
                    audience: data?.audience,
                    sources: data?.sources,
                    discovery: data?.discovery,
                    verified: data?.verified,
                    organicDays: data?.organicDays,
                    organicSessions: data?.organicSessions,
                  },
                  "geo-" + end,
                )
              }
            >
              <Download size={15} />
              ייצוא דוח
            </Button>
          </div>
        </div>
        <dl className="grid grid-cols-2 lg:grid-cols-4 p-5 gap-5">
          {(
            [
              ["חשיפות בגוגל", totals?.impressions],
              ["קליקים בגוגל", totals?.clicks],
              !edge
                ? [
                    "ביקורים מחיפוש אורגני ב־GA4",
                    data?.organicSessions ?? undefined,
                  ]
                : [
                    "חשיפות בתשובות AI של גוגל",
                    ai.length
                      ? ai.reduce((a, b) => a + b.impressions, 0)
                      : undefined,
                  ],
              !edge
                ? ["עמודים שאומתו בסריקה", report?.verified.length]
                : [
                    "טפסים וזימונים מחיפוש",
                    leads?.reduce(
                      (n, l) =>
                        n + l.contact_form_submitted + l.booking_submitted,
                      0,
                    ),
                  ],
            ] satisfies Array<[string, number | undefined]>
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-bold text-xl sm:text-2xl mt-1 tabular-nums">
                {fmt(value)}
              </dd>
            </div>
          ))}
        </dl>
        <div className="px-5 pb-4 text-muted-foreground">
          {end && (
            <>
              Google · {date(shift(end, -27))} עד {date(end)} ·{" "}
            </>
          )}
          {period && period !== end && <>דוח המקורות עד {date(period)} · </>}
          {edge
            ? "נתוני AI כלולים בסך החיפוש. אירועי פנייה אינם ספירת מטופלים."
            : "כניסות מעוזרי AI מתעדכנות מדי יום. דוח החשיפות בתכונות AI של גוגל מוצג בנפרד עם תאריכי המדידה."}
        </div>
      </section>
      <div aria-live="polite" className="space-y-2">
        {notice && <p className="font-semibold">{notice}</p>}
        {!GEO_RUN_APPROVED && (
          <p className="bg-muted p-3 rounded-lg">
            הרצות השרת החדשות כבויות עד לאישור עלות ההפעלה. תצפיות וייבוא זמינים
            במסך זה בלבד עד ליציאה. ניתן לייצא דוח.
          </p>
        )}
        {GEO_RUN_APPROVED && !edge && report && (
          <p className="bg-muted p-3 rounded-lg">
            הסריקה רצה מדי יום ב־Supabase בין 04:48 ל־04:58 לפי UTC. הרענון מציג
            את הדוח שנשמר.{" "}
            {persist
              ? "תצפיות ודוחות מיובאים נשמרים לצוות."
              : "תצפיות וייבוא נשמרים במסך עד היציאה. אפשר לייצא אותם בדוח."}
          </p>
        )}
        {state.isError && (
          <p className="bg-amber-50 text-amber-950 p-3 rounded-lg">
            שירות Autopilot אינו זמין. מוצגת תצוגה מקדימה מהמידע הקיים, ללא
            שמירת החלטות.
          </p>
        )}
        {!eligible && !organic.isLoading && (
          <p className="bg-amber-50 text-amber-950 p-3 rounded-lg">
            התעדוף מושהה. התקבלו {google?.pageDays ?? 0} מתוך 28 ימים ו־
            {google?.prevPageDays ?? 0} בתקופת ההשוואה. אפשר להשלים דרך
            הזדמנויות אורגניות.
          </p>
        )}
        {catalog.isError && <p>טרם התקבל קטלוג העמודים מהגרסה שפורסמה.</p>}
        {report && !current && (
          <p>הדוח חלקי או ישן. אישור הצעות מושהה עד לסריקה עדכנית.</p>
        )}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(16rem,1fr)]">
        <section className="min-w-0">
          <h3 className="font-bold text-lg">
            הצעות השבוע {current ? "" : "· תצוגה מקדימה"}
          </h3>
          <p className="text-muted-foreground mb-3">
            עד שלוש הצעות. הציון מציין עדיפות לבדיקה. מקור חסר אינו מקבל משקל.
          </p>
          <div className="rounded-xl border divide-y bg-card overflow-hidden">
            {!proposals.length && (
              <p className="p-5">
                {busy
                  ? "בודקים את כיסוי הנתונים"
                  : "אין כרגע הצעות שעברו את סף הנתונים."}
              </p>
            )}
            {proposals.map((p, i) => {
              const decision = data?.reviews.find(
                (r) => r.proposal.id === p.id,
              );
              const valid =
                current &&
                report.hashes[p.path] === p.hash &&
                report.verified.includes(p.path) &&
                pages.some((x) => x.path === p.path && x.hash === p.hash);
              return (
                <details key={p.id} open={i === 0} className="group px-4">
                  <summary className="list-none flex gap-3 items-center">
                    <span className="font-bold text-lg text-primary tabular-nums">
                      {p.score}
                    </span>
                    <span className="flex-1">
                      {p.title}
                      <small className="block font-normal text-muted-foreground mt-1">
                        {fmt(p.impressions)} חשיפות · {fmt(p.clicks)} קליקים ·{" "}
                        {date(p.day)}
                      </small>
                    </span>
                    <ChevronDown
                      size={16}
                      className="group-open:rotate-180 shrink-0"
                    />
                  </summary>
                  <div className="space-y-3 pb-4">
                    <p>{p.why}</p>
                    <div className="border-s-2 border-primary/60 ps-3 space-y-1">
                      <p className="text-muted-foreground">תיאור נוכחי</p>
                      <p>{p.description || "ללא תיאור"}</p>
                      <p className="text-primary font-bold pt-2">
                        טיוטה לאישור אנה
                      </p>
                      <strong>{p.suggested}</strong>
                      <p>
                        {p.suggestedDescription === p.description
                          ? "התיאור נשאר ללא שינוי"
                          : p.suggestedDescription}
                      </p>
                      {p.link && (
                        <p>
                          קישור מוצע אל <bdi>{p.link}</bdi>
                        </p>
                      )}
                    </div>
                    <details>
                      <summary>פירוט הציון</summary>
                      <Measurements
                        items={p.components.map((c) => [
                          c.label,
                          c.points + " / " + c.max,
                        ])}
                      />
                    </details>
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={p.path}
                        className="text-primary underline inline-flex items-center"
                        target="_blank"
                        rel="noreferrer"
                      >
                        פתיחת העמוד
                        <ArrowUpLeft size={15} />
                      </a>
                      {decision ? (
                        <span>
                          {decision.state === "approved"
                            ? "אושר ליישום דרך Git"
                            : "נדחה"}{" "}
                          · {date(decision.at)}
                        </span>
                      ) : !valid ? (
                        <span>ממתין לאימות גרסה</span>
                      ) : !edge && data ? (
                        <GeoMailReview key={p.id} item={p} admin={isAdmin} />
                      ) : !data?.canReview ? (
                        <span>ממתין לאנה</span>
                      ) : pending !== p.id ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPending(p.id)}
                        >
                          החלטת רופאה
                        </Button>
                      ) : (
                        <>
                          {(["approved", "rejected"] as const).map((s) => (
                            <Button
                              variant={s === "approved" ? "default" : "outline"}
                              key={s}
                              size="sm"
                              disabled={!ready}
                              onClick={() =>
                                action.mutate({
                                  action: "review",
                                  id: p.id,
                                  state: s,
                                })
                              }
                            >
                              {s === "approved"
                                ? "אישור טיוטה ללא פרסום"
                                : "דחיית הצעה"}
                            </Button>
                          ))}
                          <button onClick={() => setPending("")}>ביטול</button>
                        </>
                      )}
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
          <div className="mt-5">
            <h3 className="text-base font-bold">טיוטות מהעורך לאישור אנה</h3>
            {data?.queue?.length === 0 && (
              <p className="text-muted-foreground">
                אין טיוטות שמורות שממתינות לבדיקה.
              </p>
            )}
            {data && !data.queue && <p>רשימת הטיוטות אינה זמינה כרגע.</p>}
            {data?.queue?.map((d) => {
              const verdict = data.verdicts?.find((v) => v.hash === d.hash);
              return (
                <details key={d.hash} className="border-b">
                  <summary>
                    {d.sections[0]?.heading || d.pageId} · {date(d.updated)} ·{" "}
                    {verdict
                      ? verdict.state === "approved"
                        ? "אושרה ליישום"
                        : "נדחתה"
                      : edge
                        ? "ממתינה לבדיקה"
                        : "בדיקת גרסה"}
                  </summary>
                  <div className="space-y-3 pb-3">
                    {d.sections.map((section, index) => (
                      <div key={index}>
                        <b>{section.heading}</b>
                        <p className="whitespace-pre-wrap break-words">
                          {section.content}
                        </p>
                      </div>
                    ))}
                    {!edge && <GeoMailReview item={d} admin={isAdmin} />}
                    {data.canReview &&
                      !verdict &&
                      (pending !== d.hash ? (
                        <Button size="sm" onClick={() => setPending(d.hash)}>
                          החלטת רופאה על הגרסה הזו
                        </Button>
                      ) : (
                        <div className="flex gap-3 flex-wrap">
                          <Button
                            disabled={!ready}
                            onClick={() =>
                              action.mutate({
                                action: "draft",
                                state: "approved",
                                hash: d.hash,
                              })
                            }
                          >
                            אישור ללא פרסום
                          </Button>
                          <Button
                            disabled={!ready}
                            variant="outline"
                            onClick={() =>
                              action.mutate({
                                action: "draft",
                                state: "rejected",
                                hash: d.hash,
                              })
                            }
                          >
                            דחיית הגרסה
                          </Button>
                          <button onClick={() => setPending("")}>ביטול</button>
                        </div>
                      ))}
                    {verdict?.state === "approved" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          download(
                            { draft: d, verdict },
                            "review-" + d.hash.slice(0, 10),
                          )
                        }
                      >
                        ייצוא גרסה מאושרת ליישום דרך Git
                      </Button>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
          <p className="flex items-start gap-2 mt-3 text-muted-foreground">
            <ShieldCheck size={18} className="shrink-0" />
            {!edge
              ? "רק החלטה עם חתימה תקפה מחשבונה של אנה תואמת לגרסה שנבדקה. אישור אינו מפרסם תוכן."
              : !data?.configured
                ? "אישורים חסומים."
                : "רק אנה יכולה לאשר נוסח. שום שינוי רפואי אינו מתפרסם אוטומטית."}
          </p>
        </section>
        <aside className="space-y-4 min-w-0">
          {!edge && (
            <>
              {" "}
              <GeoFeed
                sources={data?.sources}
                admin={!!persist && !!data}
              />{" "}
              <GeoSources audience={data?.audience} verified={data?.verified} />
            </>
          )}
          <div>
            <h3 className="font-bold text-lg">מקורות ופניות</h3>
            <Measurements
              items={[
                ...(!edge && data
                  ? [
                      [
                        "GA4 · ביקורים מחיפוש אורגני (" +
                          data.organicDays +
                          " ימים)",
                        data.organicSessions ?? "אין נתון",
                      ] as [string, string | number],
                    ]
                  : []),
                ...(edge
                  ? ([
                      [
                        "Google AI · קליקים",
                        ai.length
                          ? ai.reduce((n, r) => n + r.clicks, 0)
                          : "אין נתון",
                      ],
                      [
                        "Bing · חשיפות",
                        report?.bing?.impressions ??
                          (report?.bingStatus === "missing"
                            ? "נדרש חיבור"
                            : "אין נתון"),
                      ],
                      ["Bing · קליקים", report?.bing?.clicks ?? "אין נתון"],
                    ] as [string, number | string][])
                  : []),
                [
                  "ציטוטים לפי עמוד בקובץ ידני",
                  citations.length
                    ? citations.reduce((n, r) => n + r.citations, 0)
                    : "ללא דוח",
                ],
                ...(edge
                  ? ([
                      [
                        "לחיצות טלפון",
                        leads?.reduce((n, r) => n + r.phone_click, 0) ??
                          "אין נתון",
                      ],
                      [
                        "לחיצות WhatsApp",
                        leads?.reduce((n, r) => n + r.whatsapp_click, 0) ??
                          "אין נתון",
                      ],
                      [
                        "שליחות טופס",
                        leads?.reduce(
                          (n, r) => n + r.contact_form_submitted,
                          0,
                        ) ?? "אין נתון",
                      ],
                      [
                        "שליחות זימון",
                        leads?.reduce((n, r) => n + r.booking_submitted, 0) ??
                          "אין נתון",
                      ],
                    ] as [string, number | string][])
                  : []),
              ]}
            />
            {!!report?.bingDays && (
              <span>כיסוי Bing של {report.bingDays} ימים</span>
            )}
            {edge && (
              <details>
                <summary>ביקורים לפי מקור ב־GA4</summary>
                {Object.keys(report?.referrals ?? {}).length ? (
                  <Measurements items={Object.entries(report.referrals)} />
                ) : (
                  <p>טרם התקבלו ביקורים מיוחסים.</p>
                )}
              </details>
            )}
          </div>
          <div className="bg-muted/40 rounded-xl p-4">
            <h3 className="font-bold">בדיקת פרסום</h3>
            <p className="mt-1">
              {report
                ? "אומתו " +
                  report.verified.length +
                  " מתוך " +
                  report.checked +
                  " עמודים"
                : "בקטלוג " + pages.length + " עמודים"}
            </p>
            <p>IndexNow · {report?.indexNow ?? "ממתין לאימות"}</p>
            {report?.issues.map((issue) => (
              <p className="text-amber-800 break-words" key={issue}>
                {issue}
              </p>
            ))}
            <details>
              <summary>כל העמודים</summary>
              <ul className="space-y-2 max-h-72 overflow-auto">
                {pages.map((p) => (
                  <li key={p.path}>
                    <a
                      className="underline"
                      href={p.path}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {p.title}
                    </a>
                    <p>
                      {fmt(p.characters)} תווים · {p.headings} כותרות משנה ·{" "}
                      {p.sources} אתרים מקושרים
                    </p>
                    <p>
                      {report?.verified.includes(p.path) &&
                      report.hashes[p.path] === p.hash
                        ? "גרסה אומתה"
                        : "טרם אומת"}{" "}
                      · {fmt(report?.ai?.[p.path]?.impressions)} בחשיפות AI
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </aside>
      </div>
      <GeoDiscovery source={data?.discovery} />
      {!edge && !!persist && !!data && <LocalMentions />}
      <section className="border-t pt-4 space-y-3">
        <div className="flex flex-wrap gap-3 justify-between">
          <h3 className="font-bold text-lg">מדגם תשובות ומתחרים</h3>
          <select
            aria-label="סינון מנוע"
            value={filter}
            className={field}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">כל המנועים</option>
            {engines.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </div>
        <p>
          {selection.length
            ? "מתוך " +
              selection.length +
              " תשובות ב־28 הימים האחרונים, אנה הוזכרה ב־" +
              selection.filter((s) => s.mentioned).length +
              " והאתר צוטט ב־" +
              selection.filter((s) => s.cited).length
            : "אין תצפיות מתועדות ב־28 הימים האחרונים."}{" "}
          המדגם מבוסס על תשובות שסופקו לניתוח או תועדו ידנית. אין הפעלת מודלים
          בתשלום.
        </p>
        <AnswerAnalyzer
          paths={new Set(pages.map((p) => p.path))}
          disabled={!ready}
          save={(rows) =>
            action.mutate({ action: "import", kind: "samples", rows })
          }
        />
        {signals && (
          <details>
            <summary>השוואה אוטומטית לשבוע הקודם</summary>
            <p>
              בשבוע שהתחיל ב־{date(signals.start)} נמדדו {signals.total} צירופי
              שאלה ומנוע מתוך {prompts.length * engines.length}. לכל צירוף נספרה
              התצפית האחרונה בלבד.
            </p>
            {signals.total > 0 && (
              <p>
                אזכורים {signals.mentioned} · ציטוטים {signals.cited}
              </p>
            )}
            {signals.losses.map((s) => (
              <p key={s}>ציטוט שהופיע שבוע קודם ונעלם · {s}</p>
            ))}
            {signals.corrections.map((s) => (
              <p key={s}>פרטים לבדיקה מול אנה · {s}</p>
            ))}
            {!!Object.keys(signals.competitors).length && (
              <>
                <h4>אתרים שצוטטו כשהמרפאה לא צוטטה</h4>
                <Measurements items={Object.entries(signals.competitors)} />
              </>
            )}
          </details>
        )}
        {!!rivals.size && (
          <Measurements
            items={[...rivals].sort((a, b) => b[1] - a[1]).slice(0, 8)}
          />
        )}
        <details>
          <summary>שאלות לבדיקת השבוע ותוצאות</summary>
          <ol className="space-y-2">
            {prompts.map((q, i) => (
              <li key={q}>
                <button
                  className="text-start font-semibold underline"
                  onClick={() => setQuestion(i)}
                >
                  {q}
                </button>
                <p>
                  {engines
                    .filter((e) => filter === "all" || filter === e)
                    .map((e) => {
                      const s = selection.find(
                        (s) => s.question === i && s.engine === e,
                      );
                      return (
                        <span className="inline-block me-3" key={e}>
                          {e} ·{" "}
                          {s
                            ? date(s.day) +
                              " " +
                              (s.cited
                                ? "צוטט"
                                : s.mentioned
                                  ? "אזכור"
                                  : "ללא אזכור") +
                              (s.accurate === false ? " · נדרש תיקון" : "")
                            : "טרם נבדק"}
                        </span>
                      );
                    })}
                </p>
              </li>
            ))}
          </ol>
        </details>
        <details>
          <summary>תיעוד תצפית</summary>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              action.mutate({
                action: "import",
                kind: "samples",
                rows: [
                  {
                    day: f.get("day"),
                    engine: f.get("engine"),
                    question,
                    mentioned: f.has("mentioned"),
                    cited: f.get("cited"),
                    competitors: String(f.get("domains"))
                      .split(",")
                      .map((d) => d.trim().toLowerCase())
                      .filter(Boolean),
                    accurate:
                      f.get("accuracy") === ""
                        ? null
                        : f.get("accuracy") === "yes",
                  },
                ],
              });
            }}
          >
            <select
              aria-label="שאלה"
              className={field + " sm:col-span-2"}
              value={question}
              onChange={(e) => setQuestion(Number(e.target.value))}
            >
              {prompts.map((p, i) => (
                <option key={p} value={i}>
                  {p}
                </option>
              ))}
            </select>
            <select className={field} aria-label="מנוע" name="engine">
              {engines.map((e) => (
                <option key={e}>{e}</option>
              ))}
            </select>
            <input
              type="date"
              className={field}
              name="day"
              aria-label="תאריך תצפית"
              required
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <select className={field} name="cited" aria-label="עמוד שצוטט">
              <option value="">ללא ציטוט האתר</option>
              {pages.map((p) => (
                <option key={p.path} value={p.path}>
                  {p.title}
                </option>
              ))}
            </select>
            <select className={field} name="accuracy" aria-label="דיוק">
              <option value="">דיוק לא נבדק</option>
              <option value="yes">הפרטים מדויקים</option>
              <option value="no">נמצאה טעות</option>
            </select>
            <input
              className={field}
              name="domains"
              aria-label="דומיינים מתחרים"
              placeholder="דומיינים בלבד, מופרדים בפסיק"
            />
            <label>
              <input type="checkbox" name="mentioned" /> אנה הוזכרה בתשובה
            </label>
            <Button disabled={!ready}>
              {persist ? "שמירת תצפית" : "הוספה לתצוגה"}
            </Button>
            <p>תצפית באותו יום, מנוע ושאלה תוחלף. אין להזין מידע אישי.</p>
          </form>
        </details>
        <details>
          <summary>ייבוא מדגמים ודוחות ציטוט</summary>
          <select
            className={field}
            aria-label="סוג ייבוא"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="samples">מדגם תשובות</option>
            <option value="citations">Microsoft AI Performance</option>
          </select>
          <p className="my-2">
            יש להמיר את הקובץ למערך JSON לפי התבנית. עד 500 שורות. מספר השאלה
            מתחיל ב־0. בדוח ציטוטים יש להזין סך לכל עמוד ויום.
          </p>
          <Button
            variant="outline"
            onClick={() => download([template], "geo-" + kind)}
          >
            הורדת תבנית
          </Button>
          <input
            className="max-w-full p-2"
            type="file"
            accept=".json"
            aria-label="ייבוא דוח"
            disabled={!ready}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 160000) throw Error();
                const rows = JSON.parse(await file.text());
                action.mutate({ action: "import", kind, rows });
              } catch {
                setNotice("קובץ שגוי או גדול מדי");
              }
            }}
          />
        </details>
      </section>
      <details className="border-t">
        <summary>החלטות, תוצאות ודוחות חודשיים</summary>
        {Boolean(data?.prior) && (
          <Button
            variant="outline"
            onClick={() => download(data?.prior, "geo-previous-month")}
          >
            ייצוא דוח החודש הקודם
          </Button>
        )}
        {data?.reviews.map((r) => (
          <p key={r.proposal.id}>
            {date(r.at)} · {r.proposal.title} ·{" "}
            {r.state === "approved" ? "אושר ליישום" : "נדחה"}
          </p>
        ))}
        {!report?.experiments.length && (
          <p>
            טרם זוהה פרסום מאומת של הצעה שאושרה. ההשוואות יופיעו אחרי 28, 56
            ו־90 ימים מלאים.
          </p>
        )}
        {report?.experiments.map((e) => (
          <div key={e.id} className="mt-3">
            <b>
              {e.path} · {date(e.published)}
            </b>
            {e.changed && <p>זוהה שינוי נוסף, המשך ההשוואה הושהה.</p>}
            {e.outcomes.map((o) => (
              <p key={o.day}>
                {o.day} ימים · קליקים מ־{o.before.clicks} ל־{o.after.clicks} ·
                חשיפות מ־{o.before.impressions} ל־{o.after.impressions} · קליקים
                בשאר עמודי ההשוואה מ־{o.controlBefore.clicks} ל־
                {o.controlAfter.clicks}
              </p>
            ))}
          </div>
        ))}
        <p className="text-muted-foreground mt-2">
          עונתיות ושינויים בחיפוש עשויים להשפיע על התוצאות. ההשוואה אינה מוכיחה
          סיבתיות.
        </p>
      </details>
    </div>
  );
}
