import { strict as assert } from "node:assert";
import {
  canApprove,
  changedPages,
  combineSamples,
  due,
  inspectDraft,
  inventory,
  parseCitations,
  parseSample,
  publicPath,
  rank,
  shift,
  weekOf,
  weeklySignals,
  type Page,
  type Report,
  type Metrics,
  type Sample,
  type Experiment,
} from "../../supabase/functions/_shared/geo-model.ts";
const today = "2026-12-17";
const page: Page = {
  path: "/services",
  hash: "b".repeat(64),
  title: "שירותי המרפאה",
  h1: "ייעוץ",
  description: "תיאור",
  characters: 450,
  headings: 1,
  byline: true,
  sources: 0,
  links: [],
  missing: [],
};
const paths = new Set([page.path, "/", "/blog/בדיקה"]);
const metrics: Metrics = {
  ai: null,
  aiDaily: null,
  leads: null,
  referrals: null,
  bing: null,
  bingStatus: "missing",
  bingDays: 0,
};
const row = {
  page_path: page.path,
  clicks: 4,
  impressions: 256,
  avg_position: 6,
  prev_clicks: 1,
  prev_impressions: 150,
};
Deno.test(
  "Only same-site public pages survive, query strings are removed",
  () => {
    for (const bad of [
      "//another.test/",
      "/portal",
      "/admin",
      "/auth",
      "/intake/112",
      "https://other.test/services",
      "(not set)",
      "/%ZZ",
      "",
    ])
      assert.equal(publicPath(bad, paths), "");
    assert.equal(publicPath("/services?x=5#intro", paths), "/services");
    assert.equal(
      publicPath(encodeURI("https://ihaveallergy.com/blog/בדיקה"), paths),
      "/blog/בדיקה",
    );
    assert.throws(() => inventory([{ ...page, path: "/admin" }]));
    assert.throws(() => inventory([page, page]));
    assert.deepEqual(inventory([page]), [page]);
  },
);
Deno.test("Incomplete coverage or small samples prevent prioritization", () => {
  assert.equal(rank([page], [row], metrics, today, 55).length, 0);
  assert.equal(
    rank([page], [{ ...row, impressions: 29 }], metrics, today, 56).length,
    0,
  );
  assert.equal(rank([page], [row], metrics, today, 56, [page.path]).length, 0);
});
Deno.test(
  "No invented AI or conversion observations, no double counting, three suggestions per week",
  () => {
    const items = Array.from({ length: 6 }, (_, i) => ({
      ...page,
      path: "/item-" + i,
    }));
    const rows = items.map((p) => ({ ...row, page_path: p.path }));
    const result = rank(items, rows, metrics, today, 56);
    assert.equal(result.length, 3);
    assert.equal(
      result[0].components.reduce((n, c) => n + c.max, 0),
      60,
    );
    const [first] = rank(
      [page],
      [row],
      {
        ...metrics,
        ai: { "/services": { impressions: 20, clicks: 2 } },
        leads: {},
      },
      today,
      56,
    );
    assert.equal(
      first.components.reduce((n, c) => n + c.max, 0),
      100,
    );
    assert.equal(first.impressions, 256);
    assert.equal(first.clicks, 4);
    assert.ok(first.score >= 0 && first.score <= 100);
    assert.equal(first.suggestedDescription, page.description);
    assert.equal(weekOf(today), "2026-12-14");
    assert.equal(weekOf("2026-12-20"), "2026-12-14");
  },
);
Deno.test(
  "IndexNow skips baseline, unverified changes and unchanged pages, retries pending submission",
  () => {
    const previous = {
      hashes: { [page.path]: page.hash },
      pending: [],
    } as unknown as Report;
    const verified = [page.path];
    assert.deepEqual(changedPages(null, [page], verified), []);
    assert.deepEqual(changedPages(previous, [page], verified), []);
    assert.deepEqual(
      changedPages(previous, [{ ...page, hash: "other" }], []),
      [],
    );
    assert.deepEqual(
      changedPages(previous, [{ ...page, hash: "other" }], verified),
      verified,
    );
    assert.deepEqual(
      changedPages({ ...previous, pending: verified }, [page], verified),
      verified,
    );
  },
);
Deno.test("An unset or mismatched physician never grants approval", () => {
  assert.equal(canApprove(undefined, undefined), false);
  assert.equal(canApprove("admin", undefined), false);
  assert.equal(canApprove("admin", "anna"), false);
  assert.equal(canApprove("anna", "anna"), true);
});
Deno.test(
  "Only validated observations, no free text persisted and reimport is idempotent",
  () => {
    const s: Sample = {
      day: today,
      question: 2,
      engine: "Gemini",
      cited: page.path,
      mentioned: true,
      accurate: null,
      competitors: ["example.com"],
    };
    const input = { ...s, patient: "discard" };
    assert.deepEqual(parseSample(input, paths, today), s);
    assert.equal(combineSamples([s], [s]).length, 1);
    for (const invalid of [
      { day: "2026-02-30" },
      { question: 123 },
      { competitors: ["x@gmail.com"] },
      { cited: "/portal" },
      { engine: "not-supported" },
    ])
      assert.throws(() => parseSample({ ...s, ...invalid }, paths, today));
    const c = { day: today, path: page.path, citations: 4 };
    assert.throws(() => parseCitations([c, c], paths, today));
    assert.throws(() =>
      parseCitations([{ ...c, citations: -1 }], paths, today),
    );
    assert.deepEqual(parseCitations([c], paths, today), [c]);
  },
);
Deno.test("Full draft checker reads beyond 4000 characters", () => {
  const d = inspectDraft([
    { tag: "h1", heading: "כותרת", content: "א".repeat(4800) + "מקורות" },
  ]);
  assert.equal(d.dimensions.medicalTrust.score, 10);
  assert.equal(Object.keys(d.dimensions).length, 10);
});
Deno.test(
  "Outcomes wait for closed windows and stop when the page is changed again",
  () => {
    const e: Experiment = {
      id: "test",
      path: page.path,
      published: today,
      hash: page.hash,
      outcomes: [],
    };
    assert.deepEqual(due(e, shift(today, 27)), []);
    assert.deepEqual(due(e, shift(today, 28)), [28]);
    assert.deepEqual(due(e, shift(today, 56)), [28, 56]);
    assert.deepEqual(due(e, shift(today, 90)), [28, 56, 90]);
    assert.deepEqual(due({ ...e, changed: true }, shift(today, 90)), []);
  },
);

Deno.test(
  "Weekly comparison only flags measured losses and counts each question once",
  () => {
    const s: Sample = {
      day: "2026-12-02",
      engine: "Gemini",
      question: 0,
      cited: "/services",
      mentioned: true,
      competitors: [],
      accurate: true,
    };
    const t = {
      ...s,
      day: "2026-12-10",
      cited: "",
      competitors: ["example.org"],
    };
    const weekly = weeklySignals([s, { ...s, question: 1 }, t, t], today);
    assert.equal(weekly.total, 1);
    assert.equal(weekly.losses.length, 1);
    assert.equal(weekly.competitors["example.org"], 1);
  },
);

import { cronReport, type Daily } from "../../src/lib/geo/cron-report.ts";
Deno.test(
  "Daily scans require matched releases and complete weekly measurements",
  () => {
    const snapshot: Daily = {
      at: "2026-12-17T05:00:00Z",
      day: today,
      end: shift(today, -3),
      week: weekOf(today),
      month: "2026-12",
      coverage: 56,
      checked: 2,
      hashes: { [page.path]: page.hash },
      pending: [],
      failed: ["/about"],
      weekly: [row],
      indexNow: "baseline",
      organicDays: 28,
      organicSessions: 100,
    };
    const result = cronReport(snapshot, [page]);
    assert.equal(result.proposals.length, 1);
    assert.equal(result.issues.length, 1);
    assert.equal(result.aiDaily, null);
    assert.equal(
      cronReport({ ...snapshot, coverage: 55 }, [page]).proposals.length,
      0,
    );
    assert.equal(
      cronReport(snapshot, [{ ...page, hash: "c".repeat(64) }]).proposals
        .length,
      0,
    );
  },
);
