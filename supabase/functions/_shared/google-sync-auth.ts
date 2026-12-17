import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type Source = "ga4-sync" | "gsc-sync";
const MAX_AGE_MS = 120_000;

// verify_jwt remains enabled on both endpoints. The gateway's project anon JWT
// alone grants no sync access. The matching cron run must have committed a
// short-lived digest under an admin-write-only key. DELETE ... RETURNING means
// only one request can claim the job, including under concurrent retries.
export async function claimGoogleSync(
  db: SupabaseClient,
  source: Source,
  nonce: string,
): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(nonce)) return false;
  const input = new TextEncoder().encode(source + ":" + nonce);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  const proof = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  const key = "internal_job:" + source;
  const { data, error } = await db.from("clinic_settings").delete()
    .eq("key", key)
    .eq("value->>proof", proof)
    .gte("updated_at", new Date(now - MAX_AGE_MS).toISOString())
    .lte("updated_at", new Date(now + 5_000).toISOString())
    .select("key")
    .maybeSingle();
  return !error && data?.key === key;
}

export async function canSyncGoogle(
  db: SupabaseClient,
  headers: Headers,
  serviceRole: string,
): Promise<boolean> {
  const internal = Deno.env.get("REMINDER_INTERNAL_TOKEN");
  if (internal && headers.get("x-internal-token") === internal) return true;
  const bearer = (headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!bearer) return false;
  if (bearer === serviceRole) return true;

  // Never trust locally decoded JWT claims. Resolve the current staff role.
  const { data, error } = await db.auth.getUser(bearer);
  if (error || !data?.user?.id) return false;
  const staff = await db.rpc("is_staff", { _user_id: data.user.id });
  return !staff.error && staff.data === true;
}
