import assert from "node:assert/strict";
import {
  checkPage,
  checkTargets,
  planned,
} from "../../src/lib/geo/publication.ts";
import {
  GEO_PAGE_REGISTRY,
  detectMismatches,
  isScanTrustworthy,
} from "../../src/data/geo-page-registry.ts";
const live = GEO_PAGE_REGISTRY.filter((p) => p.routeExists).map((p) => ({
  path: p.pagePath,
  hash: "release",
  missing: [] as string[],
}));
const milk = "/knowledge/אלרגיה-לחלב-בילדים";
Deno.test(
  "planned pages are not errors or scan targets, regardless of previous scans",
  () => {
    assert.equal(live.length, 5);
    for (const id of ["milk-allergy", "atopic-dermatitis"]) {
      assert.equal(planned(id, live), true);
      assert.deepEqual(detectMismatches(id), []);
      assert.equal(isScanTrustworthy(id).trustworthy, false);
    }
    assert.deepEqual(
      checkTargets(live, [milk], true),
      live.map((p) => p.path),
    );
    assert.equal(detectMismatches("unknown")[0].type, "unverified");
    assert.equal(planned("unknown", live), false);
  },
);
Deno.test(
  "published inventory supersedes a proposed address; draft does not mask public failures",
  () => {
    const released = [...live, { path: milk, hash: "release", missing: [] }];
    assert.equal(planned("milk-allergy", released), false);
    assert.deepEqual(checkTargets(released, [milk, "/about"], false), [
      "/about",
      milk,
    ]);
    assert.deepEqual(
      checkTargets(
        live.filter((p) => p.path !== "/about"),
        [],
        false,
      ),
      ["/about"],
    );
  },
);
Deno.test(
  "broken public links are checked even if the destination is still a draft",
  () => {
    const links = live.map((p) => ({
      ...p,
      missing: [milk, milk, "//example.com", "/admin"],
    }));
    assert.deepEqual(checkTargets(links, [], false), [milk]);
  },
);
const body =
  '<meta name="geo-revision" content="release"><div data-ssr="true">';
const response =
  (status: number, html = body) =>
  async () =>
    new Response(html, { status });
Deno.test(
  "only explicit HTTP 404 counts; recovery and no-cache requests",
  async () => {
    assert.equal(await checkPage("/about", "release", response(404)), "404");
    assert.equal(await checkPage(milk, undefined, response(404)), "404");
    let options: RequestInit | undefined;
    assert.equal(
      await checkPage("/about", "release", async (_url, init) => {
        options = init;
        return new Response(body);
      }),
      "ok",
    );
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.cache, "no-store");
    assert.equal(options?.redirect, "error");
  },
);
Deno.test(
  "failed requests, homepage fallback, mismatch, noindex and redirects are inconclusive",
  async () => {
    for (const request of [
      response(200, "homepage"),
      response(200, body + '<meta name="robots" content="noindex">'),
      response(200, body.replace("release", "other")),
      response(302),
      response(403),
      response(500),
      async () => {
        throw Error("timeout");
      },
    ]) {
      assert.equal(await checkPage("/about", "release", request), "unverified");
    }
    let calls = 0;
    for (const path of [
      "//other",
      "/admin/geo",
      "/portal",
      "/../about",
      "/api",
      "https://example.com",
    ]) {
      assert.equal(
        await checkPage(path, "release", async () => {
          calls++;
          return new Response("", { status: 404 });
        }),
        "unverified",
      );
    }
    assert.equal(calls, 0);
  },
);
