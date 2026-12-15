/// <reference types="node" />
import React from "react";
import { renderToPipeableStream } from "react-dom/server";
import { PassThrough } from "node:stream";
import { StaticRouter } from "react-router-dom/server";
import { HelmetProvider, HelmetData } from "react-helmet-async";
import App from "./App";

// Re-exported so scripts/prerender.mjs can read the route table from the
// compiled SSR bundle instead of keeping its own copy in sync by hand.
export {
  PUBLIC_ROUTES,
  NOINDEX_ROUTES,
  SITEMAP_EXCLUDED,
  SAMPLE_ROUTES,
  CRITICAL_ROUTES,
  MIN_SUCCESSFUL_ROUTES,
} from "./data/public-routes";

// Force react-helmet-async into server mode (happy-dom provides a `window`
// at SSR time, otherwise Helmet tries to mutate document.head and crashes).
(HelmetProvider as unknown as { canUseDOM: boolean }).canUseDOM = false;

export interface RenderResult {
  html: string;
  head: {
    title: string;
    meta: string;
    link: string;
    script: string;
    htmlAttributes: string;
    bodyAttributes: string;
  };
}

export async function render(url: string): Promise<RenderResult> {
  // CRITICAL: A *fresh* HelmetData per render. react-helmet-async otherwise
  // falls back to a process-wide singleton, and head state accumulates across
  // routes (every route ends up with every prior route's <title>/JSON-LD).
  const helmetData = new (HelmetData as unknown as new (
    context: Record<string, unknown>,
    canUseDOM?: boolean,
  ) => { context: { helmet?: any } })({}, false);

  // Wait for lazy modules before writing static HTML. renderToString emits
  // unfinished Suspense boundaries, which hydrateRoot reports as React #419.
  const html = await new Promise<string>((resolve, reject) => {
    const output = new PassThrough();
    let result = "";
    output.setEncoding("utf8");
    output.on("data", (chunk: string) => { result += chunk; });
    output.on("end", () => { clearTimeout(timeout); resolve(result); });
    output.on("error", (error) => { clearTimeout(timeout); reject(error); });
    const stream = renderToPipeableStream(
      <HelmetProvider context={helmetData.context as Record<string, unknown>}>
        <StaticRouter location={url}>
          <App />
        </StaticRouter>
      </HelmetProvider>,
      {
        onAllReady() { stream.pipe(output); },
        onShellError(error) { clearTimeout(timeout); reject(error); },
        onError(error) { clearTimeout(timeout); reject(error); },
      },
    );
    const timeout = setTimeout(() => {
      stream.abort();
      reject(new Error(`Prerender timed out: ${url}`));
    }, 30_000);
  });

  const helmet = helmetData.context.helmet;
  return {
    html,
    head: {
      title: helmet?.title?.toString() ?? "",
      meta: helmet?.meta?.toString() ?? "",
      link: helmet?.link?.toString() ?? "",
      script: helmet?.script?.toString() ?? "",
      htmlAttributes: helmet?.htmlAttributes?.toString() ?? "",
      bodyAttributes: helmet?.bodyAttributes?.toString() ?? "",
    },
  };
}

