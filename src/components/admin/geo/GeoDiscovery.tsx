import { summarizeDiscovery, type Discovery } from "@/lib/geo/discovery";
export function GeoDiscovery({ source }: { source?: Discovery }) {
  if (!source) return null;
  const end = new Date().toISOString().slice(0, 10);
  return (
    <section className="border-t pt-5 space-y-3">
      <h3 className="text-lg font-bold">
        ניטור אוטומטי של אזכורים במקורות חיפוש AI
      </h3>
      <p>
        חמש שאלות קבועות ללא שם הרופאה נבדקות מדי יום ב־05:04 עד 05:22 לפי UTC.
        בכל בדיקה נבחנות עד עשר תוצאות. הנתונים מתארים את המקורות שמנוע החיפוש
        החזיר. אזכורים בתוך תשובות שנוצרו מוצגים במדגם הנפרד.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {(["exa", "you"] as const).map((engine) => {
          const stats = summarizeDiscovery(source, engine, end);
          return (
            <div key={engine} className="p-4 rounded-xl bg-muted/40 space-y-3">
              <h4 className="font-bold" dir="ltr">
                {engine === "exa" ? "Exa" : "You.com"}
              </h4>
              {stats.total > 0 ? (
                <>
                  <p>{stats.total} בדיקות תקינות ב־28 הימים האחרונים</p>
                  <dl className="space-y-1">
                    {(
                      [
                        ["השם הופיע בתוצאות", stats.named],
                        ["האתר הופיע בתוצאות", stats.site],
                        ["אזכור השם באתר חיצוני", stats.external],
                      ] as const
                    ).map(([name, n]) => (
                      <div key={name} className="flex justify-between gap-2">
                        <dt>{name}</dt>
                        <dd className="font-semibold tabular-nums whitespace-nowrap">
                          {n} מתוך {stats.total}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p>
                    בדיקה תקינה אחרונה ב־
                    {new Date(stats.latest).toLocaleDateString("he-IL", {
                      timeZone: "UTC",
                    })}
                  </p>
                </>
              ) : (
                <p>אין עדיין בדיקות תקינות</p>
              )}
              {stats.missing > 0 && (
                <p className="text-amber-800">
                  בדיקות ללא נתונים שהוצאו מהחישוב · {stats.missing}
                </p>
              )}
              <details>
                <summary>התוצאה האחרונה לכל שאלה</summary>
                <ol className="divide-y">
                  {stats.rows.map(({ question, check }) => (
                    <li className="py-2" key={question}>
                      <strong>{question}</strong>
                      {!check ? (
                        <p>טרם נבדק</p>
                      ) : (
                        <p>
                          {check.day} ·{" "}
                          {check.status === "ok"
                            ? `השם הופיע ב־${check.named} מתוך ${check.n} תוצאות · ` +
                              (check.first
                                ? `האתר הופיע ב־${check.pages} תוצאות, לראשונה במקום ${check.first}`
                                : "האתר לא הופיע")
                            : "המקור לא החזיר מדגם שמיש"}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </details>
            </div>
          );
        })}
      </div>
    </section>
  );
}
