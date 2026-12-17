import type { Counts } from "../../../../supabase/functions/_shared/geo-model";
export type Audience = {
  at: string;
  end: string;
  coverage: number;
  fetched: string;
  daily: Record<string, number>;
  referrals: Record<string, number>;
};
export type Verified = {
  start: string;
  end: string;
  totals: Record<string, Counts>;
  pages: Record<string, Counts>;
  counts: Record<string, number>;
  bing?: Record<string, Counts & { citations: number }>;
};
const date = (day: string) => new Date(day).toLocaleDateString("he-IL");
export function GeoSources({
  audience,
  verified,
}: {
  audience?: Audience;
  verified?: Verified;
}) {
  const totals = Object.values(verified?.totals ?? {});
  const bing = Object.values(verified?.bing ?? {});
  const valid =
    audience?.coverage === 28 &&
    Date.now() - Date.parse(audience.fetched) < 48 * 3600000;
  return (
    <div className="space-y-4">
      <section className="p-4 rounded-xl bg-muted/40 space-y-2">
        <h3 className="font-bold">ביקורים מעוזרי AI</h3>
        {audience && audience.daily ? (
          <>
            <p>
              <strong className="text-2xl tabular-nums">
                {Object.values(audience.daily).reduce((a, b) => a + b, 0)}
              </strong>{" "}
              ביקורים ב־{audience.coverage} ימים עד {date(audience.end)}
            </p>
            <p className="text-muted-foreground">
              ערוץ AI Assistant ב־GA4 · עדכון יומי. ביקור אינו הוכחה לציטוט.
            </p>
            {!valid && (
              <p className="text-amber-800">נתוני המקור חלקיים או ישנים.</p>
            )}
            <details>
              <summary>ימים עם כניסות ופירוט מקורות</summary>
              {Object.entries(audience.daily)
                .filter(([, n]) => n > 0)
                .sort()
                .map(([day, n]) => (
                  <div key={day}>
                    {date(day)} · {n}
                  </div>
                ))}
              <p className="mt-2">
                הפניות שזוהו בנפרד לפי דומיין, כולל Bing. מוצג מינימום של כניסה
                אחת לכל עמוד, יום וערוץ. אין לחבר לסך הביקורים.
              </p>
              {Object.entries(audience.referrals).map(([source, n]) => (
                <div key={source}>
                  {source} · {n}
                </div>
              ))}
              {!Object.keys(audience.referrals).length && (
                <p>טרם נקלטו סמני מקור.</p>
              )}
            </details>
          </>
        ) : (
          <p>טרם נקלט דוח יומי</p>
        )}
      </section>
      <section className="border rounded-xl p-4 space-y-2">
        <details>
          <summary className="font-bold">ארכיון דוח מקורות מאומת</summary>
          {verified && totals.length > 0 ? (
            <>
              <p className="text-muted-foreground">
                {date(verified.start)} עד {date(verified.end)} · נתוני ייבוא
              </p>
              <p>תכונות AI של Google בחיפוש</p>
              <p className="font-semibold">
                {totals.reduce((a, r) => a + r.impressions, 0)} חשיפות ·{" "}
                {totals.reduce((a, r) => a + r.clicks, 0)} קליקים
              </p>
              {bing.length > 0 && (
                <>
                  <p>Bing Webmaster Tools</p>
                  <p className="font-semibold">
                    {bing.reduce((a, r) => a + r.impressions, 0)} חשיפות ·{" "}
                    {bing.reduce((a, r) => a + r.clicks, 0)} קליקים
                  </p>
                  <p>
                    Microsoft AI · {bing.reduce((a, r) => a + r.citations, 0)}{" "}
                    ציטוטים
                  </p>
                </>
              )}
              {Object.entries(verified.counts).map(([source, n]) => (
                <p key={source}>
                  {source} · {n} ביקורים ב־GA4
                </p>
              ))}
              <p className="text-muted-foreground">
                נתוני Google ו־Microsoft לתקופה המוצגת. נתוני Google AI כלולים
                בחיפוש הכללי. ביקורי Bing הם מחיפוש אורגני.
              </p>
            </>
          ) : (
            <p>טרם נקלט דוח מפורט</p>
          )}
        </details>
        <a
          href="https://www.bing.com/webmasters?siteUrl=https%3A%2F%2Fihaveallergy.com%2F"
          target="_blank"
          rel="noreferrer"
          className="block underline"
        >
          פתיחת Bing Webmaster Tools
        </a>
      </section>
    </div>
  );
}
