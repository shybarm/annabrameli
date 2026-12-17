import {
  prompts,
  shift,
} from "../../../supabase/functions/_shared/geo-model.ts";
export type Observation = {
  day: string;
  engine: "exa" | "you";
  q: number;
  status: "ok" | "unavailable" | "no_data";
  n: number | null;
  pages: number | null;
  first: number | null;
  named: number | null;
  external: number | null;
};
export type Discovery = {
  at: string;
  observations: Record<string, Observation>;
};
export const tracked = prompts.slice(0, 5);
export function summarizeDiscovery(
  source: Discovery,
  engine: Observation["engine"],
  end: string,
) {
  const start = shift(end, -27);
  const checks = Object.values(source.observations)
    .filter(
      (r) =>
        r.engine === engine &&
        r.day <= end &&
        r.day >= start &&
        Number.isInteger(r.q) &&
        !!tracked[r.q],
    )
    .sort((a, b) => b.day.localeCompare(a.day) || a.q - b.q);
  const valid = checks.filter(
    (r) => r.status === "ok" && r.n !== null && r.n > 0,
  );
  return {
    total: valid.length,
    missing: checks.length - valid.length,
    site: valid.filter((r) => r.pages !== null && r.pages > 0).length,
    named: valid.filter((r) => r.named !== null && r.named > 0).length,
    external: valid.filter((r) => r.external !== null && r.external > 0).length,
    latest: valid[0]?.day,
    rows: tracked.map((question, i) => ({
      question,
      check: checks.find((r) => r.q === i),
    })),
  };
}
