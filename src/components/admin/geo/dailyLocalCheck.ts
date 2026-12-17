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
  const rows = samples(data?.value ?? [], day);
  const api = (window as unknown as { LanguageModel?: LocalAPI }).LanguageModel;
  const { status, added } = await collectLocal(api, day, rows);
  if (added.length) {
    const row = {
      key,
      value: rows.concat(added),
      updated_at: new Date().toISOString(),
    };
    const write = data
      ? table().update(row).eq("key", key).eq("updated_at", data.updated_at)
      : table().insert(row);
    const saved = await write.select("value").single();
    if (saved.error) throw saved.error;
    const verified = samples(saved.data?.value, day);
    if (
      !added.every((a) =>
        verified.some(
          (v) => a.day === v.day && v.q === a.q && v.named === a.named,
        ),
      )
    )
      throw Error("Save");
    return { status, rows: verified };
  }
  return { status, rows };
}
export type Report = Awaited<ReturnType<typeof run>>;
let pending: Promise<Report> | undefined;
export function dailyLocalCheck() {
  if (!pending) {
    const task = navigator.locks ? navigator.locks.request(key, run) : run();
    pending = Promise.resolve(task)
      .then(async (r) => await r)
      .finally(() => {
        pending = undefined;
      });
  }
  return pending;
}
