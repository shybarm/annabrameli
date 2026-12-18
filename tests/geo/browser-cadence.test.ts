import assert from "node:assert/strict";
import { shouldCollect } from "../../tools/bing-geo/cadence.js";
const day = "2026-12-18";
const overnight = Date.parse(day + "T00:52:00Z");
const morning = Date.parse(day + "T08:52:00Z");

Deno.test("a new profile collects reports; overnight delivery allows one morning refresh", () => {
  assert.ok(shouldCollect(undefined, undefined, false, morning));
  assert.equal(shouldCollect(overnight, day, false, morning - 3600000), false);
  assert.ok(shouldCollect(overnight, day, false, morning));
  assert.equal(shouldCollect(morning, day, false, morning + 8 * 3600000), false);
  assert.ok(shouldCollect(morning, day, false, morning + 86400000));
});

Deno.test("a failed feed retries independently with a cooldown; manual clicks do not overlap", () => {
  assert.equal(shouldCollect(morning, null, false, morning + 3600000), false);
  assert.ok(shouldCollect(morning, null, false, morning + 4 * 3600000));
  assert.equal(shouldCollect(morning, null, true, morning + 89999), false);
  assert.ok(shouldCollect(morning, day, true, morning + 90000));
});
