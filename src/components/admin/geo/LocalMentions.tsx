import { useEffect, useState } from "react";
import { dailyLocalCheck, today, type Report } from "./dailyLocalCheck";
import {
  enableLocalModel,
  questions,
  type LocalAPI,
} from "@/lib/geo/local-mentions";
export function LocalMentions() {
  const [downloading, setDownloading] = useState(false);
  const [report, setReport] = useState<Report>();
  useEffect(() => {
    let cancelled = false;
    const refresh = () =>
      void dailyLocalCheck()
        .then((r) => {
          if (!cancelled) setReport(r);
        })
        .catch(() => {
          if (!cancelled) setReport({ status: "error", rows: [] });
        });
    const progress = (e: Event) =>
      setReport({ status: "running", rows: (e as CustomEvent).detail });
    window.addEventListener("geo-local-progress", progress);
    refresh();
    const timer = setInterval(refresh, 3600000);
    return () => {
      window.removeEventListener("geo-local-progress", progress);
      cancelled = true;
      clearInterval(timer);
    };
  }, []);
  const rows = report?.rows ?? [];
  const current = rows.filter((r) => r.day === today());
  const status = report?.status;
  return (
    <section className="space-y-2 border-t pt-4">
      <h3 className="font-bold text-lg">
        אזכורים בתשובות מקומיות של Gemini Nano
      </h3>
      <p>
        מדגם נפרד של חמש שאלות באנגלית, ללא שם הרופאה וללא חיפוש ברשת. הבדיקה
        רצה ב־Chrome עם פתיחת הלוח כשמודל מקומי זמין. התוצאות אינן מייצגות את
        Gemini באינטרנט. נשמרים רק תאריך, מספר שאלה וזיהוי שם מלא.
      </p>
      <p role="status">
        {status === "running"
          ? "הבדיקה המקומית מתבצעת. כל תשובה תקינה נשמרת בנפרד."
          : downloading
            ? "Chrome מכין את המודל ומפעיל את הבדיקה."
            : !status
              ? "בודק זמינות ומריץ שאלות חסרות במכשיר"
              : status === "complete"
                ? "המדגם היומי נשמר ואומת"
                : status === "partial"
                  ? "חלק מהתשובות חסרות או לא ניתנות לניתוח. הן הוצאו מהחישוב."
                  : status === "error"
                    ? "לא ניתן לאמת את המדגם כעת."
                    : status === "downloadable"
                      ? "המודל דורש הורדה במכשיר. לא התחלנו הורדה."
                      : status === "downloading"
                        ? "Chrome מכין את המודל. ננסה שוב בהמשך."
                        : "המודל המקומי אינו זמין בדפדפן הזה."}
      </p>
      {(status === "downloadable" || downloading) && (
        <button
          type="button"
          className="rounded-md border px-3 py-2"
          disabled={downloading}
          onClick={async () => {
            setDownloading(true);
            try {
              await enableLocalModel(
                (window as unknown as { LanguageModel: LocalAPI })
                  .LanguageModel,
              );
              setReport(await dailyLocalCheck());
            } catch {
              setReport({ status: "error", rows });
            } finally {
              setDownloading(false);
            }
          }}
        >
          {downloading
            ? "הורדה ובדיקה במכשיר"
            : "הורדת מודל חינמי ל־Chrome ובדיקה מקומית (מספר GB)"}
        </button>
      )}
      {rows.length > 0 && (
        <p className="font-medium">
          ב־28 הימים האחרונים השם הופיע ב־{rows.filter((r) => r.named).length}{" "}
          מתוך {rows.length} תשובות תקינות. היום התקבלו {current.length} מתוך 5.
        </p>
      )}
      <details>
        <summary>תוצאות לפי שאלה להיום</summary>
        <ul className="divide-y">
          {questions.map((text, q) => {
            const answer = current.find((r) => r.q === q);
            return (
              <li key={q} className="py-2">
                <bdi dir="ltr">{text}</bdi> ·{" "}
                {!answer
                  ? "אין מדידה"
                  : answer.named
                    ? "השם הופיע"
                    : "השם לא זוהה"}
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}
