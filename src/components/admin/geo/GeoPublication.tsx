import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { getRegistryEntry, GEO_PAGE_REGISTRY } from "@/data/geo-page-registry";
import { Button } from "@/components/ui/button";
import {
  checkPages,
  checkTargets,
  planned,
  pendingLabel,
} from "@/lib/geo/publication";
import { useGeoSnapshot } from "./useGeoSnapshot";
import { GeoDraftLabel } from "./GeoDraftLabel";
import { PublicationContext, usePublication } from "./usePublication";

export function PublicationLabel({
  id,
  hasDraft = false,
}: {
  id: string;
  hasDraft?: boolean;
}) {
  const { pages, drafts, checks } = usePublication();
  const entry = getRegistryEntry(id);
  const draft = drafts?.find(
    (d) => d.pageId === id || d.pageId === entry?.overrideKey,
  );
  const isNew = planned(id, pages);
  const status = entry && checks[entry.pagePath];
  return (
    <>
      {(isNew || draft || hasDraft) && (
        <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
          {draft ? <GeoDraftLabel draft={draft} /> : pendingLabel}
        </span>
      )}
      {!isNew && status === "404" && (
        <span className="font-bold text-xs text-destructive">
          העמוד הציבורי מחזיר 404
        </span>
      )}
      {!isNew && status === "unverified" && (
        <span className="text-xs text-amber-800">
          הכתובת הציבורית דורשת אימות
        </span>
      )}
    </>
  );
}
export function GeoPublication({ children }: { children: ReactNode }) {
  const { catalog, state } = useGeoSnapshot();
  const pages = catalog.data;
  const failed = state.data?.failed ?? [];
  const key = [
    "geo-public-check",
    pages?.map((p) => [p.path, p.hash, p.missing]),
  ];
  const targets = pages ? checkTargets(pages, failed, false) : [];
  const automatic = useQuery({
    queryKey: [...key, "suspect", targets],
    enabled: targets.length > 0,
    queryFn: () => checkPages(pages!, targets),
    staleTime: 60000,
    retry: false,
  });
  const all = useQuery({
    queryKey: [...key, "all"],
    enabled: false,
    queryFn: () => checkPages(pages!, checkTargets(pages!, failed, true)),
    retry: false,
  });
  const checks =
    automatic.dataUpdatedAt > all.dataUpdatedAt
      ? { ...all.data, ...automatic.data }
      : { ...automatic.data, ...all.data };
  const items = Object.entries(checks);
  const errors = items.filter(([, v]) => v === "404");
  const unknown = items.filter(([, v]) => v === "unverified");
  const newPages = GEO_PAGE_REGISTRY.filter((p) => planned(p.geoPageId, pages));
  const busy = automatic.isFetching || all.isFetching;
  return (
    <PublicationContext.Provider
      value={{ pages, drafts: state.data?.queue, checks }}
    >
      <section
        dir="rtl"
        className="space-y-2 rounded-xl border p-4 text-sm"
        aria-label="מצב פרסום וכתובות"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <details>
              <summary className="cursor-pointer font-medium">
                טיוטות לדפים חדשים ({newPages.length})
              </summary>
              <ul className="mt-2 space-y-2">
                {newPages.map((p) => (
                  <li
                    key={p.geoPageId}
                    className="flex items-center gap-2 flex-wrap"
                  >
                    {p.titleHe}
                    <PublicationLabel id={p.geoPageId} />
                  </li>
                ))}
              </ul>
            </details>
            <span
              role="status"
              className={
                errors.length
                  ? "font-bold text-destructive"
                  : "text-muted-foreground"
              }
            >
              {busy
                ? "בודק כתובות ציבוריות"
                : catalog.isPending
                  ? "טוען קטלוג פרסום"
                  : !pages
                    ? "קטלוג הפרסום אינו זמין"
                    : items.length
                      ? "נבדקו " +
                        items.length +
                        " כתובות · " +
                        (errors.length === 1
                          ? "שגיאת 404 מאומתת אחת"
                          : errors.length + " שגיאות 404 מאומתות") +
                        " · " +
                        (unknown.length === 1
                          ? "כתובת אחת דורשת אימות"
                          : unknown.length + " דורשות אימות")
                      : "טרם בוצעה בדיקת כתובות ישירה"}
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !pages}
            onClick={() => void all.refetch()}
          >
            בדיקת כתובות באתר החי
          </Button>
        </div>
        {items.length > 0 && (
          <p className="text-xs text-muted-foreground">
            בדיקה אחרונה ב־
            {new Date(
              Math.max(automatic.dataUpdatedAt, all.dataUpdatedAt),
            ).toLocaleString("he-IL")}{" "}
            · רק תגובת HTTP 404 נספרת כשגיאת 404.
          </p>
        )}
        {[...errors, ...unknown].map(([path, check]) => (
          <p
            key={path}
            className={check === "404" ? "text-destructive" : "text-amber-800"}
          >
            {pages?.some((p) => p.missing.includes(path))
              ? "קישור מעמוד ציבורי"
              : "עמוד ציבורי"}{" "}
            ·{" "}
            <bdi dir="ltr" className="break-all">
              {path}
            </bdi>{" "}
            ·{" "}
            {check === "404"
              ? "השרת החזיר 404"
              : "לא אומת. יש לבדוק את התגובה והגרסה שהוגשו."}
          </p>
        ))}
      </section>
      {children}
    </PublicationContext.Provider>
  );
}
