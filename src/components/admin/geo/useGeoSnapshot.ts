import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cronSnapshot } from "./cronSnapshot";
import type { Discovery } from "@/lib/geo/discovery";
import type { Sources } from "./GeoFeed";
import type { Audience, Verified } from "./GeoSources";
import {
  GEO_RUN_APPROVED,
  GEO_EDGE_ENABLED,
} from "../../../../supabase/functions/_shared/geo-release";
import {
  inventory,
  type Draft,
  type DraftVerdict,
  type Decision,
  type Page,
  type Report,
  type Sample,
  type Citation,
} from "../../../../supabase/functions/_shared/geo-model";
type Snapshot = {
  failed?: string[];
  report: Report | null;
  prior: unknown;
  audience?: Audience;
  sources?: Sources;
  discovery?: Discovery;
  verified?: Verified;
  organicDays?: number;
  organicSessions?: number | null;
  queue?: Draft[];
  verdicts?: DraftVerdict[];
  reviews: Decision[];
  samples?: Sample[];
  citations?: Citation[];
  canReview: boolean;
  configured: boolean;
};
export async function invoke(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("geo-autopilot", {
    body,
  });
  if (error || data?.error)
    throw Error("הפעולה לא הושלמה. יש לבדוק הרשאה, נתונים וזמינות שירות.");
  return data;
}
export function useGeoSnapshot() {
  const catalog = useQuery<Page[]>({
    queryKey: ["geo-inventory"],
    queryFn: async () =>
      inventory(
        await (
          await fetch("/geo-inventory.json", { cache: "no-store" })
        ).json(),
      ),
    retry: false,
    staleTime: 60000,
  });
  const edge = GEO_RUN_APPROVED && GEO_EDGE_ENABLED;
  const state = useQuery<Snapshot>({
    queryKey: ["geo-autopilot", edge, catalog.data?.map((p) => p.hash)],
    enabled: GEO_RUN_APPROVED && (edge || !!catalog.data),
    queryFn: () =>
      edge ? invoke({ action: "read" }) : cronSnapshot(catalog.data ?? []),
    retry: false,
    staleTime: 60000,
  });
  return { catalog, edge, state };
}
