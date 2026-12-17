import assert from "node:assert/strict";
import { analyzeAnswer } from "../../src/lib/geo/answer.ts";
import { validateBing } from "../../src/lib/geo/bing-extension.ts";
import { googleAiFeed } from "../../supabase/functions/_shared/geo-google-daily.ts";
import { shift, prompts } from "../../supabase/functions/_shared/geo-model.ts";
const day = "2026-12-15",
  paths = new Set(["/about", "/"]);
Deno.test(
  "Analyze prose separately from the question, domain and private URL fields",
  () => {
    const sample = (s: string) =>
      analyzeAnswer(s, "Google AI Mode", 5, day, paths, day);
    const a = sample(
      prompts[5] +
        "\nMore information is available here https://ihaveallergy.com/about?private=123",
    );
    assert.equal(a.mentioned, false);
    assert.equal(a.cited, "/about");
    assert(!JSON.stringify(a).includes("private"));
    const b = sample(
      "ד״ר אנה ברמלי מופיעה בתשובה. https://ihaveallergy.com.example.org/about",
    );
    assert(b.mentioned);
    assert(!b.cited);
    assert(sample("Contact Anna Brameli in town").mentioned);
    assert(!sample("Other results for Anna Bramelix here").mentioned);
    assert.throws(() => sample(prompts[5]));
    assert.throws(() => sample("error unavailable"));
  },
);
const dates = Array.from({ length: 90 }, (_, i) => shift(day, i - 89));
const counts = { clicks: 2, impressions: 22 };
Deno.test(
  "Google sends only the fixed property, daily AI scope and safe output",
  async () => {
    const rows = dates.map((date) => ({
      keys: [date],
      ...counts,
      other: "ignored",
    }));
    const feed = await googleAiFeed("fixture", day, (async (url, options) => {
      assert(String(url).includes("sc-domain%3Aihaveallergy.com"));
      const body = JSON.parse(String(options?.body));
      assert.deepEqual(body.dimensions, ["date"]);
      assert.equal(body.scope, "generativeAi");
      assert.equal(body.startDate, dates[0]);
      assert.equal(body.dataState, "final");
      return Response.json({ rows });
    }) as typeof fetch);
    assert.equal(Object.keys(feed.days).length, 90);
    assert.deepEqual(feed.days[day], counts);
    for (const input of [
      [],
      [...rows, rows[0]],
      rows.slice(0, 2),
      [...rows.slice(0, 89), { keys: [day], clicks: -1, impressions: 0 }],
    ]) {
      await assert.rejects(() =>
        googleAiFeed("fixture", day, (async () =>
          Response.json({ rows: input })) as typeof fetch),
      );
    }
  },
);
Deno.test(
  "Bing requires consecutive dates and distinct search and citation metrics",
  () => {
    const bing = Object.fromEntries(dates.map((d) => [d, counts]));
    const microsoft = Object.fromEntries(
      dates.map((d) => [d, { citations: 0 }]),
    );
    const check = () =>
      validateBing(
        { last: day, batch: { bing, microsoft } },
        new Date("2026-12-17"),
      );
    assert.equal(
      (check().microsoft.days[day] as { citations: number }).citations,
      0,
    );
    assert.throws(() =>
      validateBing(
        { last: day, batch: { bing, microsoft } },
        new Date("2026-12-24"),
      ),
    );
    delete bing[dates[4]];
    assert.throws(check);
  },
);

import { sameFeed } from "../../src/lib/geo/bing-extension.ts";
Deno.test(
  "Bing readback detects same-day corrections, other sources and dropped rows",
  () => {
    const a = {
      last: day,
      source: "bing-extension",
      days: { [day]: { clicks: 2, impressions: 17 } },
    };
    assert(
      sameFeed({ ...a, days: { [day]: { impressions: 17, clicks: 2 } } }, a),
    );
    assert(!sameFeed({ ...a, source: "bing-tables" }, a));
    assert(!sameFeed({ ...a, days: {} }, a));
    assert(
      !sameFeed({ ...a, days: { [day]: { clicks: 3, impressions: 17 } } }, a),
    );
  },
);

import { validateGoogle } from "../../src/lib/geo/bing-extension.ts";
Deno.test(
  "Google browser feed accepts only 90 continuous daily totals and strips metadata",
  () => {
    const days = Object.fromEntries(
      dates.map((d) => [d, { ...counts, question: "not saved" }]),
    );
    const sample = {
      last: "2026-12-17",
      days,
      id: "aaaabbbb-0000-4444-8999-666666666666",
    };
    const check = (v: unknown) => validateGoogle(v, new Date("2026-12-17"));
    const { google } = check(sample);
    assert.equal(google.source, "google-extension");
    assert.deepEqual(google.days[day], counts);
    assert.throws(() => check({ ...sample, last: "2026-12-19" }));
    assert.throws(() => check({ ...sample, last: "2026-11-31" }));
    assert.throws(() => check({ ...sample, id: undefined }));
    for (const bad of [
      { citations: 3 },
      { clicks: -1, impressions: 2 },
      { clicks: 1, impressions: null },
    ]) {
      assert.throws(() => check({ ...sample, days: { ...days, [day]: bad } }));
    }
    delete days[dates[8]];
    assert.throws(() => check(sample));
    assert.throws(() =>
      check({ ...sample, days: { ...days, "2026-12-16": counts } }),
    );
  },
);
