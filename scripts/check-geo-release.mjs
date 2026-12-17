// Public, read-only smoke test. Run from the Git checkout after publishing.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";

async function bytes(path) {
  const res = await fetch("https://ihaveallergy.com" + path, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(res.status, 200, path);
  return Buffer.from(await res.arrayBuffer());
}
const sha = (b) => createHash("sha256").update(b).digest("hex");
const release = JSON.parse(await bytes("/geo-release.json"));
assert.equal(release.version, 2);
assert.match(release.entry, /^\/assets\/main-[\w-]+\.js$/);
const [entry, catalog, root, admin] = await Promise.all(
  [release.entry, "/geo-inventory.json", "/", "/admin/geo"].map(bytes),
);
assert.equal(sha(entry), release.bundle);
assert.equal(sha(catalog), release.inventory);
assert.equal(JSON.parse(catalog).length, release.pages);
assert.ok(root.includes(release.entry) && admin.includes(release.entry));
const moduleName = entry.toString().match(/GeoOptimizationPage-[\w-]+\.js/)?.[0];
assert.ok(moduleName);
const geo = await bytes("/assets/" + moduleName);
assert.ok(geo.includes("geo_autopilot:daily") && geo.includes("GEO Autopilot"));
console.log("Live GEO release verified", release.entry, moduleName, release.pages);
