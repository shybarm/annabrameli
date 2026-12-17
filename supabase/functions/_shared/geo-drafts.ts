import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

import type { Draft } from "./geo-model.ts";
// Store no medical copy in analytics. Approval is tied to the exact draft in the editor.
export async function drafts(db: SupabaseClient): Promise<Draft[]> {
  const { data, error } = await db
    .from("page_content_overrides")
    .select("page_id,sections,updated_at")
    .eq("version_label", "draft");
  if (error) throw Error("drafts");
  return Promise.all(
    (data ?? []).map(async (r) => {
      const sections = r.sections.map((s: Draft["sections"][number]) => ({
        heading: s.heading,
        tag: s.tag,
        content: s.content,
      }));
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(
          JSON.stringify([r.page_id, r.updated_at, sections]),
        ),
      );
      const hash = Array.from(new Uint8Array(bytes), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
      return { pageId: r.page_id, updated: r.updated_at, sections, hash };
    }),
  );
}
