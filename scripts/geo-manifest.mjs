// Inspect exactly what is shipped, without running page scripts or contacting providers.
import { Window } from "happy-dom";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const site = "https://ihaveallergy.com";
const paths = [
  ...readFileSync("dist/sitemap.xml", "utf8").matchAll(/<loc>([^<]+)<\/loc>/g),
].map((m) => decodeURI(new URL(m[1]).pathname));
const pages = [];
const win = new Window({
  url: site,
  settings: {
    disableJavaScriptEvaluation: true,
    disableCSSFileLoading: true,
    disableJavaScriptFileLoading: true,
    disableIframePageLoading: true,
  },
});
const titles = new Set();
const publicPaths = new Set(
  JSON.parse(readFileSync("dist/prerendered-routes.json", "utf8")).routes,
);
for (const path of paths) {
  const html = readFileSync(
    "dist" + (path === "/" ? "" : encodeURI(path)) + "/index.html",
    "utf8",
  );
  if (html.includes("\0")) throw Error("NUL in " + path);
  const doc = new win.DOMParser().parseFromString(html, "text/html");
  const main = doc.querySelector("main") ?? doc.body;
  for (const el of main.querySelectorAll("br, h1 span"))
    el.before(doc.createTextNode(" "));
  const text = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const title = text(doc.querySelector("title"));
  const h1 = text(main.querySelector("h1"));
  const canonical = doc
    .querySelector("link[rel=canonical]")
    ?.getAttribute("href");
  const schema = [
    ...doc.querySelectorAll('script[type="application/ld+json"]'),
  ];
  schema.forEach((s) => JSON.parse(s.textContent));
  if (
    !title ||
    titles.has(title) ||
    !h1 ||
    main.querySelectorAll("h1").length !== 1 ||
    !canonical ||
    decodeURI(canonical) !== site + path ||
    /noindex/i.test(doc.querySelector("meta[name=robots]")?.content ?? "") ||
    !schema.length
  ) {
    throw Error("Invalid indexable page: " + path);
  }
  titles.add(title);
  const links = new Set(),
    external = new Set(),
    missing = new Set();
  for (const a of main.querySelectorAll("a[href]")) {
    const u = new URL(a.getAttribute("href"), site + path);
    if (u.origin !== site) {
      if (u.protocol === "https:") external.add(u.hostname);
      continue;
    }
    const target = decodeURI(u.pathname);
    if (publicPaths.has(target)) links.add(target);
    else if (/^\/(blog|knowledge|guides)\//.test(target)) missing.add(target);
  }
  const description =
    doc.querySelector("meta[name=description]")?.content ?? "";
  const content = [...main.querySelectorAll("h1,h2,h3,p,li,td,summary")]
    .map(text)
    .join("\n");
  const hash = createHash("sha256")
    .update([title, description, content].join("\n"))
    .digest("hex");
  // The deployed HTML and the inventory must refer to the same release.
  const file = "dist" + (path === "/" ? "" : encodeURI(path)) + "/index.html";
  writeFileSync(
    file,
    html
      .replace(/<meta name="geo-revision" content="[a-f0-9]+">/g, "")
      .replace(
        "</head>",
        '<meta name="geo-revision" content="' + hash + '"></head>',
      ),
  );
  pages.push({
    path,
    title,
    h1,
    description,
    hash,
    characters: content.length,
    headings: main.querySelectorAll("h2,h3").length,
    sources: external.size,
    byline: /אנה ברמלי/.test(content),
    links: [...links],
    missing: [...missing],
  });
}
await win.happyDOM.abort();
if (pages.length !== new Set(paths).size || !pages.length)
  throw Error("Invalid public route inventory");
writeFileSync("dist/geo-inventory.json", JSON.stringify(pages));
console.log("[GEO] " + pages.length + " public pages checked");

// Public fingerprints allow a rollout to be checked independently of the
// hosting console. Never include runtime settings or staff report data.
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const entry = readFileSync("dist/index.html", "utf8").match(
  /src="(\/assets\/main-[\w-]+\.js)"/,
)?.[1];
if (!entry) throw Error("No production entry script");
writeFileSync("dist/geo-release.json", JSON.stringify({
  version: 2,
  entry,
  bundle: sha256(readFileSync("dist" + entry)),
  inventory: sha256(readFileSync("dist/geo-inventory.json")),
  pages: pages.length,
}));
