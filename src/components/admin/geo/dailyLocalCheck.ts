import { supabase } from "@/integrations/supabase/client";
import {
  collectLocal,
  questions,
  type LocalAPI,
  type LocalSample,
} from "@/lib/geo/local-mentions";
import { shift } from "../../../../supabase/functions/_shared/geo-model";

const key = "geo_autopilot:nano-en-v1";
export const today = () => new Date().toISOString().slice(0, 10);
function samples(input: unknown, day: string) {
  const start = shift(day, -27);
  const unique = new Map<string, LocalSample>();
  if (!Array.isArray(input)) throw Error("Bad sample");
  for (const s of input) {
    if (
      typeof s?.day === "string" &&
      /^20\d\d-\d\d-\d\d$/.test(s.day) &&
      s.day >= start &&
      s.day <= day &&
      Number.isInteger(s.q) &&
      questions[s.q] &&
      typeof s.named === "boolean"
    ) {
      unique.set(s.day + ":" + s.q, { day: s.day, q: s.q, named: s.named });
    }
  }
  return [...unique.values()];
}
async function run() {
  const day = today();
  const table = () => supabase.from("clinic_settings");
  const { data, error } = await table()
    .select("value,updated_at")
    .eq("key", key)
    .maybeSingle();
  if (error) throw error;
  let rows = samples(data?.value ?? [], day);
  let stamp = data?.updated_at;
  const api = (window as unknown as { LanguageModel?: LocalAPI }).LanguageModel;
  const { status } = await collectLocal(api, day, rows, async (sample) => {
    const row = {
      key,
      value: rows.concat(sample),
      updated_at: new Date().toISOString(),
    };
    const write = stamp
      ? table().update(row).eq("key", key).eq("updated_at", stamp)
      : table().insert(row);
    const saved = await write.select("value,updated_at").single();
    if (saved.error) throw saved.error;
    rows = samples(saved.data?.value, day);
    stamp = saved.data.updated_at;
    if (
      !rows.some(
        (v) =>
          sample.day === v.day && v.q === sample.q && v.named === sample.named,
      )
    )
      throw Error("Save");
    window.dispatchEvent(
      new CustomEvent("geo-local-progress", { detail: rows }),
    );
  });
  return { status, rows };
}
export type Report = Awaited<ReturnType<typeof run>>;
let pending: Promise<Report> | undefined;
export function dailyLocalCheck() {
  if (!pending) {
    const task = async () =>
      navigator.locks ? await navigator.locks.request(key, run) : await run();
    pending = task().finally(() => {
      pending = undefined;
    });
  }
  return pending;
}
