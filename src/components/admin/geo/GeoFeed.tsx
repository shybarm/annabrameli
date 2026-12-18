import { useQuery } from "@tanstack/react-query";
import { dailyLocalCheck } from "./dailyLocalCheck";
import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  extensionId,
  requestBing,
  validateBing,
  validateGoogle,
  sameFeed,
} from "@/lib/geo/bing-extension";
import {
  engines,
  prompts,
  type Sample,
} from "../../../../supabase/functions/_shared/geo-model";
import { analyzeAnswer } from "@/lib/geo/answer";
import { Button } from "@/components/ui/button";
type Series = {
  start: string;
  end: string;
  at: string;
  source: string;
  latest: string;
  history: number;
  clicks: number;
  impressions: number;
  citations: number;
};
export type Sources = {
  at: string;
  cutoff: string;
  reports: Record<string, Series>;
  mentions: Record<string, { n: number; named: number; cited: number }>;
};
const day = (d: string) =>
  new Date(d).toLocaleDateString("he-IL", { timeZone: "UTC" });
const labels = {
  google: "Google AI בחיפוש",
  bing: "Bing בחיפוש",
  microsoft: "Microsoft AI",
};
const modes: Record<string, string> = {
  "gsc-api": "Search Console API",
  "windsor-gsc": "ייבוא Search Console",
  "google-extension": "סנכרון מדפדפן · Search Console",
  "bing-extension": "סנכרון מדפדפן",
  "bing-tables": "ייבוא Bing Webmaster Tools",
};
async function saveReports(
  feeds: Record<string, ReturnType<typeof validateBing>["bing"]>,
) {
  const rows = [];
  for (const [source, value] of Object.entries(feeds)) {
    const key = "geo_autopilot:feed:" + source;
    const { data, error } = await supabase
      .from("clinic_settings")
      .select("value,updated_at")
      .eq("key", key)
      .maybeSingle();
    if (error) throw error;
    const old = data?.value as
      | { days?: Record<string, unknown>; last?: string; source?: string }
      | undefined;
    if (source === "google" && old?.source === "gsc-api") throw Error("api");
    if (sameFeed(old, value)) continue;
    if (old?.last && old.last > value.last) throw Error();
    const newest = (s: Record<string, unknown>) =>
      Object.keys(s).sort().pop() || "";
    if (newest(old?.days ?? {}) > newest(value.days)) throw Error();
    rows.push({ key, value, stamp: data?.updated_at });
  }
  for (const { stamp, ...row } of rows) {
    const table = supabase.from("clinic_settings");
    const next = { ...row, updated_at: new Date().toISOString() };
    const r = await (
      stamp
        ? table.update(next).eq("key", row.key).eq("updated_at", stamp)
        : table.insert(next)
    )
      .select("key")
      .single();
    if (r.error || r.data?.key !== row.key) throw Error();
  }
  for (const [source, feed] of Object.entries(feeds)) {
    const { data, error } = await supabase
      .from("clinic_settings")
      .select("value,updated_at")
      .eq("key", "geo_autopilot:feed:" + source)
      .maybeSingle();
    if (error || !sameFeed(data?.value, feed)) throw Error("storage");
  }
}
async function updateGoogle(input: unknown) {
  if (!input)
    return "Google AI · ממתינים לטבלה היומית מ־Search Console. בדקו חיבור לחשבון הסטודיו.";
  const { google, id } = validateGoogle(input);
  await saveReports({ google });
  const confirmed = await requestBing({ kind: "google-saved", id }).catch(
    () => false,
  );
  if (confirmed && location.hash === "#google-sync") {
    void dailyLocalCheck()
      .catch(() => {})
      .then(() => requestBing({ kind: "google-done", id }))
      .catch(() => {});
  }
  return (
    "Google AI · הדוח אומת בשרת עד " +
    day(Object.keys(google.days).sort().pop()!) +
    (confirmed ? "" : " · ממתינים לאישור התוסף")
  );
}
async function updateBing(res: unknown) {
  if (!res)
    return "תוסף Bing מחובר. עדיין לא התקבלו שני הדוחות. בדקו כניסה ל־Bing ולחצו על סמל התוסף.";
  const feeds = validateBing(res);
  await saveReports(feeds);
  const confirmed = await requestBing("saved").catch(() => false);
  const until = (v: typeof feeds.bing) =>
    day(Object.keys(v.days).sort().pop()!);
  return (
    "הדוחות נקלטו מתוסף Bing ואומתו בשרת. חיפוש עד " +
    until(feeds.bing) +
    " · ציטוטים עד " +
    until(feeds.microsoft) +
    (confirmed ? "" : " · התוסף לא אישר קבלה") +
    " · סיכום חדש נבדק מדי חמש דקות."
  );
}
// Read only the aggregate after the scheduled delivery check. Never run
// provider requests or a new AI sample as a side effect of this refresh.
export function GeoFeed({
  sources: snapshot,
  admin,
}: {
  sources?: Sources;
  admin: boolean;
}) {
  const summary = useQuery({
    queryKey: ["geo-source-summary", snapshot?.at],
    enabled: !!snapshot && admin,
    initialData: snapshot,
    initialDataUpdatedAt: snapshot ? Date.parse(snapshot.at) : undefined,
    staleTime: 30000,
    retry: false,
    refetchInterval: () => {
      const interval = 5 * 60000;
      return interval - ((Date.now() - 30000) % interval);
    },
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clinic_settings")
        .select("value")
        .eq("key", "geo_autopilot:sources")
        .maybeSingle();
      if (error || !data) throw Error("report");
      const next = data.value as unknown as Sources;
      if (!next?.reports || !Number.isFinite(Date.parse(next.at)))
        throw Error("report");
      return next;
    },
  });
  const sources = summary.data ?? snapshot;
  const [legacy, setLegacy] = useState(false);
  const [status, setStatus] = useState("");
  const [googleStatus, setGoogleStatus] = useState("");
  const [checking, setChecking] = useState(false);
  const running = useRef(false);
  const sync = useCallback(async () => {
    if (!admin || running.current) return;
    running.current = true;
    setChecking(true);
    try {
      const payload = (await requestBing("daily")) as {
        version?: number;
        googleFeed?: unknown;
        batch?: unknown;
      } | null;
      setLegacy(!!payload?.batch && payload.version !== 2);
      if (payload?.version === 2) {
        // Independent writes. A bad feed cannot suppress the other browser report.
        const result = await updateGoogle(payload.googleFeed).catch((e) =>
          e?.message === "api"
            ? "Google AI · סנכרון השרת מקבל עדיפות."
            : "Google AI · הדוח לא אומת. הדוח הקודם נשמר.",
        );
        setGoogleStatus(result);
      } else {
        setGoogleStatus(
          payload?.batch
            ? "בפרופיל הזה התוסף ענה עבור Bing בלבד. טרם התקבל דוח Google AI מהתוסף בחיבור הנוכחי."
            : "טרם התקבלה תשובה עם נתוני Google AI מהתוסף.",
        );
      }
      setStatus(await updateBing(payload?.batch ? payload : null));
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "runtime" || code === "receiver") {
        setLegacy(false);
        setGoogleStatus(
          "לא ניתן לבדוק את החיבור האוטומטי ל־Google AI בפרופיל הזה.",
        );
      }
      setStatus(
        code === "runtime"
          ? "חיבור לתוספי Chrome אינו זמין בעמוד זה. פתחו את הלוח בפרופיל שבו הותקן התוסף ורעננו."
          : code === "receiver"
            ? "תוסף Bing לא ענה בפרופיל הזה. בדקו שהתוסף פעיל, פתחו את לוח GEO ישירות ונסו שוב."
            : ["Old report", "Coverage", "Gap", "Counts"].includes(code)
              ? "התוסף ענה עם דוח ישן או חלקי. יש להפעיל סנכרון מהתוסף."
              : "לא ניתן לאמת שמירה בשרת. בדקו הרשאת מנהל ונסו שוב.",
      );
    } finally {
      setChecking(false);
      running.current = false;
    }
  }, [admin]);
  useEffect(() => {
    if (!admin) return;
    void sync();
    const id = setInterval(sync, 3600000);
    const retry = () => {
      if (document.visibilityState === "visible") void sync();
    };
    document.addEventListener("visibilitychange", retry);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [admin, sync]);
  return (
    <section className="p-4 rounded-xl border space-y-3">
      <h3 className="font-bold">חשיפות וציטוטים לפי מקור</h3>
      <p className="text-muted-foreground">
        28 ימים רצופים לכל מקור. חישוב אחרון{" "}
        {sources ? new Date(sources.at).toLocaleString("he-IL") : "טרם בוצע"}
      </p>
      {summary.isError && (
        <p role="status" className="text-amber-800">
          עדכון הסיכום נכשל. מוצג החישוב האחרון שנשמר.
        </p>
      )}
      {Object.entries(labels).map(([key, label]) => {
        const r = sources?.reports[key];
        return (
          <div key={key} className="border-t pt-2">
            <strong>{label}</strong>
            {!r ? (
              <p>ממתין לנתונים</p>
            ) : (
              <>
                <p className="text-base font-semibold tabular-nums">
                  {key === "microsoft"
                    ? r.citations + " ציטוטים"
                    : r.impressions + " חשיפות · " + r.clicks + " קליקים"}
                </p>
                <p>
                  {day(r.start)} עד {day(r.end)}
                </p>
                <p className="text-muted-foreground">
                  {modes[r.source] ?? "מקור חיצוני"} · נקלט ב־{day(r.at)} ·{" "}
                  {r.history} ימים
                </p>
                {(r.end < sources.cutoff ||
                  Date.now() - Date.parse(r.at) > 48 * 3600000) && (
                  <p className="text-amber-800">
                    מוצג חלון קודם. ממתינים לנתוני מקור עדכניים.
                  </p>
                )}
              </>
            )}
          </div>
        );
      })}
      <p>
        Google מדווחת על הופעת קישור בחיפוש AI. Microsoft מדווחת על ציטוטים.
        אזכור שם הרופאה נבדק בנפרד.
      </p>
      {admin && (
        <div className="space-y-2">
          <p role="status" className="text-muted-foreground">
            {checking ? "בודק את החיבור לתוסף" : status}
          </p>
          {!checking && googleStatus && (
            <p className="text-muted-foreground" role="status">
              {googleStatus}
            </p>
          )}
          {!checking && legacy && (
            <details className="text-sm">
              <summary className="cursor-pointer">
                בדיקת גרסת התוסף ב־Chrome
              </summary>
              <p>
                באותו פרופיל פתחו את ניהול התוספים ובדקו שהכרטיס Anna GEO כולל
                את Google AI. לחצו על החץ המעגלי בכרטיס ואז בדקו שוב את החיבור
                כאן.
              </p>
              <p>
                מזהה התוסף{" "}
                <bdi dir="ltr" className="break-all">
                  {extensionId}
                </bdi>
              </p>
            </details>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={checking}
            onClick={() => {
              void sync();
              if (snapshot) void summary.refetch();
            }}
          >
            בדיקת חיבור וקליטת דוחות Bing ו־Google AI
          </Button>
        </div>
      )}
    </section>
  );
}
export function AnswerAnalyzer({
  paths,
  save,
  disabled,
}: {
  paths: Set<string>;
  save: (rows: Sample[]) => void;
  disabled: boolean;
}) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [error, setError] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  function preview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      const file = String(form.get("text")).trim();
      const rows = form.has("batch")
        ? JSON.parse(file)
        : [
            {
              text: file,
              engine: form.get("engine"),
              question: Number(form.get("question")),
              day: form.get("day"),
            },
          ];
      if (!Array.isArray(rows) || !rows.length || rows.length > 100)
        throw Error();
      const result = rows.map((r) =>
        analyzeAnswer(r.text, r.engine, r.question, r.day, paths, today),
      );
      if (
        new Set(result.map((r) => [r.day, r.engine, r.question].join(":")))
          .size !== result.length
      )
        throw Error();
      setSamples(result);
      setError(false);
    } catch {
      setSamples([]);
      setError(true);
    }
  }
  return (
    <details className="rounded-lg border p-3">
      <summary>זיהוי אוטומטי של אזכורים וקישורים בתשובות</summary>
      <p>
        הדביקו תשובה ציבורית מלאה עם כתובות הקישורים. אין לכלול מידע אישי. הטקסט
        מנותח בדפדפן בלבד. נשמרים פרטי המדגם, זיהוי השם והקישור הראשון לעמוד
        מוכר באתר.
      </p>
      <form
        className="grid gap-2 mt-2"
        onSubmit={preview}
        onChange={() => {
          setSamples([]);
          setError(false);
        }}
      >
        <select
          className="p-2 border rounded min-w-0 w-full"
          name="question"
          aria-label="שאלה לניתוח"
        >
          {prompts.map((q, i) => (
            <option key={q} value={i}>
              {q}
            </option>
          ))}
        </select>
        <select
          className="p-2 border rounded"
          name="engine"
          aria-label="מנוע לניתוח"
        >
          {engines.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
        <input
          aria-label="תאריך התשובה"
          type="date"
          name="day"
          defaultValue={today}
          max={today}
        />
        <label>
          <input type="checkbox" name="batch" /> ניתוח מערך JSON עם השדות
          engine, day, question, text. מספר השאלה מתחיל ב־0.
        </label>
        <textarea
          className="border p-2 rounded w-full"
          name="text"
          required
          autoComplete="off"
          spellCheck={false}
          rows={4}
          maxLength={500000}
          aria-label="תשובה מלאה לניתוח"
        />
        <Button type="submit" disabled={disabled}>
          ניתוח מקומי
        </Button>
        {error && (
          <p role="alert">
            בדקו את התשובה, התאריך, המנוע ומספר השאלה. אין לכלול שורות כפולות.
          </p>
        )}
        {samples.length > 0 && (
          <>
            <p role="status">
              נותחו {samples.length} תשובות ·{" "}
              {samples.filter((s) => s.mentioned).length} אזכורי שם ·{" "}
              {samples.filter((s) => s.cited).length} קישורים לאתר
            </p>
            <ul className="max-h-52 overflow-auto break-words">
              {samples.map((s, i) => (
                <li key={i}>
                  {s.engine} · {day(s.day)} · {prompts[s.question]} ·{" "}
                  {s.mentioned ? "השם מופיע" : "השם לא זוהה"} ·{" "}
                  {s.cited || "לא זוהה קישור"}
                </li>
              ))}
            </ul>
            <p>שמירה תחליף תצפית קיימת לאותו יום, מנוע ושאלה.</p>
            <Button
              type="button"
              disabled={disabled}
              onClick={() => save(samples)}
            >
              שמירת תוצאות הניתוח
            </Button>
          </>
        )}
      </form>
    </details>
  );
}
