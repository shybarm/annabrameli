import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  revision,
  readProof,
  verifyDecision,
  type Item,
  type Proof,
} from "@/lib/geo/review-mail";

function saveText(name: string, value: string) {
  const url = URL.createObjectURL(
    new Blob([value], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function brief(item: Item, id: string) {
  const lines =
    "path" in item
      ? [
          item.path,
          "כותרת נוכחית",
          item.title,
          "תיאור נוכחי",
          item.description,
          "כותרת מוצעת",
          item.suggested,
          "תיאור מוצע",
          item.suggestedDescription,
          "קישור מוצע",
          item.link ?? "ללא שינוי",
        ]
      : [
          item.pageId,
          item.updated,
          ...item.sections.flatMap((s) => [s.tag, s.heading, s.content]),
        ];
  return [
    "בדיקת תוכן לאנה · ihaveallergy.com",
    ...lines,
    "",
    "לאחר בדיקת הגרסה יש לשלוח הודעה חדשה מהחשבון האישי של אנה לחשבון Gmail של מנהל האתר.",
    "יש להעתיק שורה אחת בלבד לנושא ההודעה. אין לצרף מידע אישי. אין להשיב בשרשור.",
    "לאישור הנוסח בדיוק כפי שהוצג",
    "GEO APPROVE " + id,
    "לדחייה",
    "GEO REJECT " + id,
    "החלטה זו אינה מפרסמת תוכן. כל תיקון יצריך אישור חדש.",
  ].join("\n\n");
}
export function GeoMailReview({ item, admin }: { item: Item; admin: boolean }) {
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: id } = useQuery({
    queryKey: ["geo-review-revision", item],
    queryFn: () => revision(item),
    staleTime: Infinity,
  });
  const key = "geo_autopilot:proof:" + id;
  const result = useQuery({
    queryKey: ["geo-review-proof", id],
    enabled: !!id,
    retry: false,
    staleTime: 60000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clinic_settings")
        .select("value,updated_at")
        .eq("key", key)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      try {
        const proof = data.value as unknown as Proof;
        return {
          stamp: data.updated_at,
          verified: await verifyDecision(proof, id!),
          proof,
        };
      } catch {
        return { stamp: data.updated_at, verified: null, proof: null };
      }
    },
  });
  const signed = result.data?.verified;
  const valid = signed && signed.expires > Date.now();
  async function upload(file: File) {
    if (!id || !admin || saving || result.isFetching || result.isError) return;
    setNotice("");
    setSaving(true);
    try {
      if (file.size > 1000000) throw Error();
      const proof = readProof(await file.text());
      const next = await verifyDecision(proof, id);
      if (signed && next.at <= signed.at) throw Error();
      const row = { key, value: proof, updated_at: new Date().toISOString() };
      const table = supabase.from("clinic_settings");
      const request = result.data
        ? table.update(row).eq("key", key).eq("updated_at", result.data.stamp)
        : table.insert(row);
      const saved = await request.select("key").single();
      if (saved.error || saved.data?.key !== key) throw Error();
      const fresh = await result.refetch();
      if (fresh.data?.verified?.at !== next.at) throw Error();
      setNotice("ההחלטה נשמרה ונבדקה מחדש. אין פרסום אוטומטי.");
    } catch {
      setNotice(
        "לא ניתן לאמת ולשמור. בדקו את הקובץ המקורי, הגרסה, הנמען, תוקף החתימה והחיבור.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="w-full rounded-lg border p-3 space-y-2">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <strong>
          {result.isError
            ? "בדיקת החלטה אינה זמינה"
            : valid
              ? signed.state === "approved"
                ? "הנוסח אושר ליישום דרך Git"
                : "הגרסה נדחתה"
              : result.data
                ? "נדרש אימות חוזר"
                : "ממתין לאנה"}
        </strong>
        <Button
          size="sm"
          variant="outline"
          disabled={!id}
          onClick={() =>
            id &&
            saveText("geo-review-" + id.slice(0, 10) + ".txt", brief(item, id))
          }
        >
          הורדת נוסח לבדיקה
        </Button>
      </div>
      {valid && (
        <p>
          חתימה מאומתת עד {new Date(signed.expires).toLocaleString("he-IL")}
        </p>
      )}
      <details>
        <summary>אימות החלטה של אנה</summary>
        <p>
          הקובץ כולל את הנוסח ושתי אפשרויות החלטה. אנה שולחת הודעה חדשה מחשבון
          Gmail האישי שלה למנהל האתר. ההחלטה נקבעת רק לפי שורת הנושא החתומה.
        </p>
        <p>
          ב־Gmail יש להוריד את ההודעה שהתקבלה בפורמט EML. אין להעלות תכתובת
          מטופלים. נשמרות כותרות החתימה בלבד, ללא גוף ההודעה.
        </p>
        {admin && (
          <label className="block my-2 font-medium">
            אימות קובץ ההחלטה
            <input
              type="file"
              className="block max-w-full mt-2"
              accept=".eml,message/rfc822"
              disabled={!id || saving || result.isFetching || result.isError}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </label>
        )}
        <p role="status">{saving ? "בודק חתימה וגרסת תוכן" : notice}</p>
        {valid && signed.state === "approved" && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              saveText(
                "geo-approved.json",
                JSON.stringify({ item, proof: result.data?.proof }),
              )
            }
          >
            ייצוא להצלבה לפני פרסום
          </Button>
        )}
      </details>
    </div>
  );
}
