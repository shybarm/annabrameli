import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  changedPages,
  due,
  inventory,
  prefix,
  rank,
  shift,
  site,
  weekOf,
  weeklySignals,
  type Sample,
  type Decision,
  type Page,
  type Report,
  type Search,
} from "./geo-model.ts";
import { metrics, response } from "./geo-sources.ts";

const property = "sc-domain:ihaveallergy.com";
const key = "e648c462dbbd1efbbd6f24b76bbac284";
export async function load<T>(
  db: SupabaseClient,
  name: string,
): Promise<T | null> {
  const { error, data } = await db
    .from("clinic_settings")
    .select("value")
    .eq("key", prefix + name)
    .maybeSingle();
  if (error) throw Error("read");
  return data?.value ?? null;
}
export async function store(db: SupabaseClient, name: string, value: unknown) {
  const { error } = await db
    .from("clinic_settings")
    .upsert(
      { key: prefix + name, value, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
  if (error) throw Error("write");
}
export async function publicPages() {
  return inventory(await (await response(site + "/geo-inventory.json")).json());
}
async function verify(pages: Page[]) {
  const queue = pages.slice(),
    verified: string[] = [],
    issues: string[] = [];
  const stop = Date.now() + 38000;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length && Date.now() < stop) {
        const p = queue.shift()!;
        try {
          const html = await (await response(site + encodeURI(p.path))).text();
          if (
            !html.includes('name="geo-revision" content="' + p.hash + '"') ||
            !html.includes('data-ssr="true"') ||
            html.includes("\0") ||
            /<meta[^>]*name="robots"[^>]*noindex/i.test(html)
          )
            throw Error("html");
          verified.push(p.path);
          for (const link of p.missing) issues.push(p.path + " ← " + link);
        } catch {
          issues.push("נדרש אימות לגרסת " + p.path);
        }
      }
    }),
  );
  if (queue.length) issues.push("הסריקה חלקית. ייבדק שוב בריצה הבאה");
  return { verified, issues };
}
async function submit(paths: string[]) {
  if ((await (await response(site + "/" + key + ".txt")).text()).trim() !== key)
    throw Error("key");
  await response("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      host: "ihaveallergy.com",
      key,
      urlList: paths.map((p) => site + encodeURI(p)),
    }),
  });
}
async function search(db: SupabaseClient, end: string, days: number) {
  const [coverage, report] = await Promise.all([
    db
      .from("gsc_dataset_sync_cursor")
      .select("date")
      .eq("property", property)
      .eq("dataset", "page")
      .eq("status", "ok")
      .gte("date", shift(end, 1 - 2 * days))
      .lte("date", end),
    db.rpc("geo_page_window", {
      p_host: "ihaveallergy.com",
      p_end_date: end,
      p_window_days: days,
    }),
  ]);
  if (coverage.error || report.error) throw Error("search");
  return {
    coverage: new Set((coverage.data ?? []).map((r) => r.date)).size,
    currentDays: new Set(
      (coverage.data ?? [])
        .filter((r) => r.date >= shift(end, 1 - days))
        .map((r) => r.date),
    ).size,
    rows: (report.data ?? []) as Search[],
  };
}
// JSONB canonicalizes key order. Sign the full immutable revision, including the proposed copy.
function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  return (
    "{" +
    Object.entries(v)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => JSON.stringify(k) + ":" + canonical(x))
      .join(",") +
    "}"
  );
}
export async function sign(
  item:
    | Omit<Decision, "signature">
    | Omit<import("./geo-model.ts").DraftVerdict, "signature">,
) {
  const enc = new TextEncoder();
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret) throw Error("configuration");
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = await crypto.subtle.sign(
    "HMAC",
    k,
    enc.encode("geo-review-v1:" + canonical(item)),
  );
  return Array.from(new Uint8Array(bytes))
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export async function decisions(db: SupabaseClient) {
  const records = (await load<Decision[]>(db, "reviews")) ?? [];
  const valid: Decision[] = [];
  for (const { signature, ...item } of records)
    if ((await sign(item)) === signature) valid.push({ ...item, signature });
  return valid;
}
export async function runGeo(
  db: SupabaseClient,
  gaToken: string,
  gaProperty: string,
) {
  const now = new Date(),
    at = now.toISOString();
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const end = shift(day, -3),
    week = weekOf(day),
    month = day.slice(0, 7);
  const [previous, pages, reviews, regular] = await Promise.all([
    load<Report>(db, "report"),
    publicPages(),
    decisions(db),
    search(db, end, 28),
  ]);
  const paths = new Set(pages.map((p) => p.path));
  const [{ verified, issues }, m] = await Promise.all([
    verify(pages),
    metrics(end, paths, gaProperty, gaToken),
  ]);
  if (!verified.length) throw Error("no verified pages");
  const hashes = { ...previous?.hashes };
  for (const p of pages) if (verified.includes(p.path)) hashes[p.path] = p.hash;
  const changed = changedPages(previous, pages, verified);
  const pending = (previous?.pending ?? []).filter(
    (p) => paths.has(p) && !verified.includes(p),
  );
  let indexNow = previous ? "אין שינויים מאומתים" : "נוצר בסיס להשוואה";
  if (changed.length) {
    try {
      await submit(changed);
      indexNow = "נשלחו " + changed.length + " כתובות";
    } catch {
      pending.push(...changed);
      indexNow = "ממתין לניסיון חוזר";
    }
  }
  const experiments = previous?.experiments ?? [];
  for (const r of reviews) {
    if (
      r.state !== "approved" ||
      experiments.some((e) => e.id === r.proposal.id)
    )
      continue;
    const p = pages.find((p) => p.path === r.proposal.path);
    if (
      p &&
      verified.includes(p.path) &&
      p.hash !== r.proposal.hash &&
      p.title === r.proposal.suggested &&
      p.description === r.proposal.suggestedDescription
    ) {
      experiments.push({
        id: r.proposal.id,
        path: p.path,
        published: day,
        hash: p.hash,
        outcomes: [],
      });
    }
  }
  for (const e of experiments) {
    if (verified.includes(e.path) && hashes[e.path] !== e.hash)
      e.changed = true;
    for (const n of due(e, end)) {
      // Exclude the partially published day from both windows.
      const [window, prior] = await Promise.all([
        search(db, shift(e.published, n), n),
        search(db, shift(e.published, -1), n),
      ]);
      if (window.coverage !== 2 * n || prior.currentDays !== n) continue;
      const row = window.rows.find((p) => p.page_path === e.path);
      const baseline = prior.rows.find((p) => p.page_path === e.path);
      if (!row || !baseline) continue;
      const controls = window.rows.filter(
        (p) =>
          paths.has(p.page_path) &&
          prior.rows.some((before) => before.page_path === p.page_path) &&
          p.page_path !== e.path &&
          !experiments.some((other) => other.path === p.page_path),
      );
      const peers = prior.rows.filter((p) =>
        controls.some((c) => c.page_path === p.page_path),
      );
      const sum = (
        k: "clicks" | "impressions" | "prev_clicks" | "prev_impressions",
      ) => controls.reduce((a, p) => a + p[k], 0);
      e.outcomes.push({
        day: n,
        before: { clicks: baseline.clicks, impressions: baseline.impressions },
        after: { clicks: row.clicks, impressions: row.impressions },
        controlBefore: {
          clicks: peers.reduce((n, p) => n + p.clicks, 0),
          impressions: peers.reduce((n, p) => n + p.impressions, 0),
        },
        controlAfter: {
          clicks: sum("clicks"),
          impressions: sum("impressions"),
        },
      });
    }
  }
  const blocked = [
    ...experiments
      .filter((e) => !e.changed && shift(e.published, 90) > end)
      .map((e) => e.path),
    ...reviews
      .filter(
        (r) =>
          r.state === "approved" && hashes[r.proposal.path] === r.proposal.hash,
      )
      .map((r) => r.proposal.path),
  ];
  const proposals =
    previous?.week === week && previous.proposals.length
      ? previous.proposals
      : rank(
          pages.filter((p) => verified.includes(p.path)),
          regular.rows,
          m,
          day,
          regular.coverage,
          blocked,
          experiments,
        );
  const signals = weeklySignals(
    (await load<Sample[]>(db, "samples")) ?? [],
    day,
  );
  const report: Report = {
    signals,
    ...m,
    at,
    week,
    month,
    end,
    coverage: regular.coverage,
    checked: pages.length,
    verified,
    issues,
    hashes,
    indexNow,
    pending,
    proposals,
    experiments,
  };
  if (previous && previous.month !== month)
    await store(db, "month:" + previous.month, previous);
  await store(db, "report", report);
  return report;
}
