import {
  GEO_PAGE_REGISTRY,
  getRegistryEntry,
} from "../../data/geo-page-registry.ts";

export type Check = "ok" | "404" | "unverified";
export type PageRef = { path: string; hash: string; missing: string[] };
export const pendingLabel = "טיוטה ממתינה לאישור אנה";
export function planned(id: string, catalog?: PageRef[]) {
  const entry = getRegistryEntry(id);
  return (
    entry?.contentSource === "planned" &&
    !catalog?.some((p) => p.path === entry.pagePath)
  );
}

// A proposed address is never probed just because it is in an editor.
// A public link to it, however, must be checked like any other published link.
export function checkTargets(
  pages: PageRef[],
  failed: string[],
  full: boolean,
) {
  const published = new Set(pages.map((p) => p.path));
  const targets = new Set<string>();
  for (const p of pages) {
    if (full || failed.includes(p.path)) targets.add(p.path);
    for (const path of p.missing)
      if (
        typeof path === "string" &&
        /^\/(?:knowledge|blog|guides)\/[a-z0-9א-ת-]+$/.test(path)
      )
        targets.add(path);
  }
  for (const page of GEO_PAGE_REGISTRY) {
    if (page.routeExists && !published.has(page.pagePath))
      targets.add(page.pagePath);
  }
  return [...targets];
}
export async function checkPage(
  path: string,
  hash: string | undefined,
  request: typeof fetch = fetch,
): Promise<Check> {
  if (
    !/^\/(?:[a-z0-9א-ת-]+(?:\/[a-z0-9א-ת-]+)?)?$/.test(path) ||
    /^\/(admin|auth|portal|magic|join|patient|verify|intake|reset|api)/.test(
      path,
    )
  )
    return "unverified";
  try {
    const res = await request(path, {
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(9000),
    });
    if (res.status === 404) return "404";
    if (res.status !== 200 || !hash) return "unverified";
    const html = await res.text();
    // The host serves its homepage with status 200 on unknown SPA routes.
    return html.includes('name="geo-revision" content="' + hash + '"') &&
      html.includes('data-ssr="true"') &&
      !/<meta[^>]*name="robots"[^>]*noindex/i.test(html)
      ? "ok"
      : "unverified";
  } catch {
    return "unverified";
  }
}
export async function checkPages(pages: PageRef[], paths: string[]) {
  const queue = [...paths],
    checks: Record<string, Check> = {};
  const hashes = new Map(pages.map((p) => [p.path, p.hash]));
  await Promise.all(
    Array.from({ length: Math.min(4, paths.length) }, async () => {
      while (queue.length) {
        const path = queue.shift()!;
        checks[path] = await checkPage(path, hashes.get(path));
      }
    }),
  );
  return checks;
}
