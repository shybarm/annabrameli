import assert from "node:assert/strict";
import {
  summarizeDiscovery,
  tracked,
  type Observation,
} from "../../src/lib/geo/discovery.ts";
Deno.test(
  "Discovery isolates search hits from generated answers, no-data, branded queries, and other providers",
  () => {
    assert.equal(tracked.length, 5);
    assert(!tracked.some((t) => /ברמלי|אנה|ihaveallergy/.test(t)));
    const day = "2026-12-17";
    const row: Observation = {
      day,
      q: 1,
      engine: "exa",
      n: 10,
      pages: 3,
      named: 3,
      first: 2,
      external: 0,
      status: "ok",
    };
    const observations: Record<string, Observation> = {
      a: row,
      b: { ...row, engine: "you" },
      c: { ...row, q: 2, status: "no_data", n: null },
      d: { ...row, q: 5 },
      e: { ...row, day: "2026-11-19" },
      f: { ...row, q: 4, named: 0, pages: 0, first: null },
    };
    const result = summarizeDiscovery({ at: day, observations }, "exa", day);
    assert.deepEqual(
      [
        result.total,
        result.site,
        result.named,
        result.external,
        result.missing,
      ],
      [2, 1, 1, 0, 1],
    );
    assert.equal(result.rows[1].check?.first, 2);
  },
);
