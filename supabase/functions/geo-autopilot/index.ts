import { GEO_RUN_APPROVED, GEO_EDGE_ENABLED } from "../_shared/geo-release.ts";
import type { DraftVerdict } from "../_shared/geo-model.ts";
import { drafts } from "../_shared/geo-drafts.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, verifyStaffAuth } from "../_shared/security-utils.ts";
import { getGoogleAccessToken } from "../_shared/google-auth.ts";
import {
  canApprove,
  combineSamples,
  parseSample,
  parseCitations,
  shift,
  type Citation,
  type Report,
  type Sample,
  type Decision,
} from "../_shared/geo-model.ts";
import {
  decisions,
  load,
  publicPages,
  runGeo,
  sign,
  store,
} from "../_shared/geo-run.ts";

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { ...corsHeaders, "Cache-Control": "no-store" },
  });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  if (!GEO_RUN_APPROVED || !GEO_EDGE_ENABLED) return reply({ error: "disabled" }, 403);
  const { isStaff, userId } = await verifyStaffAuth(req);
  if (!isStaff || !userId) return reply({ error: "staff" }, 403);
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const doctor = Deno.env.get("GEO_PHYSICIAN_USER_ID");
  const canReview = canApprove(userId, doctor);
  try {
    const raw = await req.text();
    if (raw.length > 160000) return reply({ error: "size" }, 413);
    const body = JSON.parse(raw);
    const today = new Date().toISOString().slice(0, 10);
    const [report, reviews, samples, citations] = await Promise.all([
      load<Report>(db, "report"),
      decisions(db),
      load<Sample[]>(db, "samples"),
      load<Citation[]>(db, "citations"),
    ]);
    if (body.action === "draft" || body.action === "read") {
      const queue = await drafts(db);
      const stored = (await load<DraftVerdict[]>(db, "draft-reviews")) ?? [];
      const verdicts: DraftVerdict[] = [];
      for (const { signature, ...r } of stored)
        if (signature === (await sign(r))) verdicts.push({ ...r, signature });
      if (body.action === "draft") {
        if (!canReview) return reply({ error: "physician" }, 403);
        const draft = queue.find((d) => d.hash === body.hash);
        if (
          !draft ||
          verdicts.some((v) => v.hash === draft.hash) ||
          !["approved", "rejected"].includes(body.state)
        )
          return reply({ error: "stale" }, 409);
        const item = {
          pageId: draft.pageId,
          hash: draft.hash,
          by: userId,
          state: body.state,
          at: new Date().toISOString(),
        };
        await store(
          db,
          "draft-reviews",
          [{ ...item, signature: await sign(item) }, ...verdicts].slice(0, 200),
        );
        return reply({ ok: true });
      }
      const prior = await load<Report>(
        db,
        "month:" + shift(today.slice(0, 7) + "-01", -1).slice(0, 7),
      );
      return reply({
        report,
        queue,
        verdicts,
        reviews,
        samples: samples ?? [],
        citations: citations ?? [],
        canReview,
        configured: !!doctor,
        prior,
      });
    }
    if (body.action === "run") {
      if (report && Date.now() - Date.parse(report.at) < 300000)
        return reply({ ok: true });
      const token = await getGoogleAccessToken(
        "https://www.googleapis.com/auth/analytics.readonly",
      );
      const property = Deno.env.get("GA4_PROPERTY_ID");
      if (!property) return reply({ error: "ga4" }, 503);
      await runGeo(db, token, property);
      return reply({ ok: true });
    }
    if (body.action === "review") {
      if (!canReview) return reply({ error: "physician" }, 403);
      const proposal = report?.proposals.find((p) => p.id === body.id);
      if (
        !report ||
        !proposal ||
        report.coverage !== 56 ||
        report.hashes[proposal.path] !== proposal.hash ||
        !report.verified.includes(proposal.path) ||
        reviews.some((r) => r.proposal.id === body.id) ||
        !["approved", "rejected"].includes(body.state) ||
        Date.now() - Date.parse(report.at) > 48 * 3600000
      )
        return reply({ error: "stale" }, 409);
      const pages = await publicPages();
      if (
        !pages.some((p) => p.path === proposal.path && p.hash === proposal.hash)
      )
        return reply({ error: "changed" }, 409);
      const item: Omit<Decision, "signature"> = {
        proposal,
        state: body.state,
        by: userId,
        at: new Date().toISOString(),
      };
      await store(
        db,
        "reviews",
        [{ ...item, signature: await sign(item) }, ...reviews].slice(0, 180),
      );
      return reply({ ok: true });
    }
    if (body.action === "import") {
      const paths = new Set((await publicPages()).map((p) => p.path));
      if (
        !Array.isArray(body.rows) ||
        !body.rows.length ||
        body.rows.length > 500
      )
        return reply({ error: "rows" }, 400);
      if (body.kind === "samples") {
        const rows = body.rows.map((s: Sample) => parseSample(s, paths, today));
        await store(db, "samples", combineSamples(samples ?? [], rows));
      } else if (body.kind === "citations") {
        const rows = parseCitations(body.rows, paths, today);
        const merged = [
          ...new Map(
            [...(citations ?? []), ...rows].map((c) => [c.day + c.path, c]),
          ).values(),
        ];
        await store(
          db,
          "citations",
          merged.sort((a, b) => b.day.localeCompare(a.day)).slice(0, 5000),
        );
      } else return reply({ error: "kind" }, 400);
      return reply({ ok: true });
    }
    return reply({ error: "action" }, 400);
  } catch {
    return reply({ error: "unavailable" }, 422);
  }
});
