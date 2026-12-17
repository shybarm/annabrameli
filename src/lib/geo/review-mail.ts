// Narrow signed-subject protocol. Only the signed subject constitutes a decision.
// No MIME rendering, mail body, links, author-supplied key URLs or From display names.
import type {
  Draft,
  Proposal,
} from "../../../supabase/functions/_shared/geo-model.ts";

const encoder = new TextEncoder();
const physician =
  "02b57b764be5a44c1725b4ab8110690074d63ae8425c2d77360ba8bfa622d481";
const recipient =
  "8760910f494b9a833080913d2611e34d10a900ea49eb53b66aa219f611d22ba6";
const sha = async (s: string) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(s)));
const hex = async (s: string) =>
  Array.from(await sha(s), (v) => v.toString(16).padStart(2, "0")).join("");
const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/[+]/g, "-")
    .replace(/[/]/g, "_")
    .replace(/=+$/, "");
const bytes = (s: string) =>
  Uint8Array.from(atob(s.replace(/[ \t]/g, "")), (v) => v.charCodeAt(0));
function requireValid(test: unknown): asserts test {
  if (!test) throw Error("Unverified decision");
}

export type Item = Proposal | Draft;
export function copyForReview(item: Item): string {
  return "path" in item
    ? JSON.stringify([
        "ihaveallergy.com/seo-v1",
        item.id,
        item.path,
        item.hash,
        item.title,
        item.description,
        item.suggested,
        item.suggestedDescription,
        item.link,
      ])
    : JSON.stringify([
        "ihaveallergy.com/draft-v1",
        item.pageId,
        item.updated,
        item.sections.map((s) => [s.tag, s.heading, s.content]),
      ]);
}
export async function revision(item: Item) {
  return b64(await sha(copyForReview(item)));
}
export type Proof = { signature: string; fields: Record<string, string> };
const permitted = new Set([
  "from",
  "to",
  "subject",
  "date",
  "message-id",
  "mime-version",
  "content-type",
  "content-transfer-encoding",
]);
function tagsOf(signature: string) {
  const fields = new Map<string, string>();
  requireValid(
    typeof signature === "string" &&
      signature.length < 4096 &&
      !/[\r\n]/.test(signature),
  );
  for (const field of signature.split(";")) {
    if (!field.trim()) continue;
    const pair = /^([a-z]+)\s*=\s*(.+)$/.exec(field.trim());
    requireValid(pair && !fields.has(pair[1]));
    fields.set(pair[1], pair[2]);
  }
  return fields;
}
export function readProof(raw: string): Proof {
  requireValid(raw.length <= 1000000);
  const head = raw.split(/\r?\n\r?\n/, 1)[0];
  requireValid(head.length < 64000);
  const headers = new Map<string, string[]>();
  for (const line of head.replace(/\r?\n(?=[ \t])/g, "").split(/\r?\n/)) {
    const match = /^([\x21-\x39\x3b-\x7e]+):(.*)$/.exec(line);
    requireValid(match);
    const k = match[1].toLowerCase(),
      v = match[2].replace(/[ \t]+/g, " ").replace(/^ | $/g, "");
    headers.set(k, [...(headers.get(k) ?? []), v]);
  }
  const signatures = headers
    .get("dkim-signature")
    ?.filter((s) => tagsOf(s).get("d") === "gmail.com");
  requireValid(signatures?.length === 1);
  const signature = signatures[0];
  const keys = tagsOf(signature)
    .get("h")
    ?.split(":")
    .map((s) => s.trim().toLowerCase());
  requireValid(keys);
  const fields: Record<string, string> = {};
  for (const key of keys) {
    const values = headers.get(key);
    if (!values) continue;
    requireValid(permitted.has(key) && values.length === 1);
    fields[key] = values[0];
  }
  return { signature, fields };
}
function address(v: string) {
  requireValid(typeof v === "string" && /^[\x20-\x7e]+$/.test(v));
  const m =
    /^(?:[^@<>,;:()]*<([\w.+-]+@gmail\.com)>|([\w.+-]+@gmail\.com))$/i.exec(v);
  requireValid(m);
  return (m[1] || m[2]).toLowerCase();
}
export async function gmailKey(selector: string) {
  requireValid(/^\d{8}$/.test(selector));
  const name = selector + "._domainkey.gmail.com";
  const r = await fetch(
    "https://dns.google/resolve?name=" + name + "&type=TXT",
    {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    },
  );
  requireValid(r.ok);
  const data = await r.json();
  const records = (data.Answer ?? []).filter(
    (a: { type: number; name: string }) =>
      a.type === 16 && a.name.replace(/\.$/, "") === name,
  );
  requireValid(data.Status === 0 && records.length === 1);
  const txt = records[0].data.replace(/"\s*"/g, "").replace(/^"|"$/g, "");
  const key = /(?:^|;)\s*p=([a-zA-Z0-9+/=]+)/.exec(txt);
  requireValid(key && !/\bt=[^;]*y/.test(txt));
  return crypto.subtle.importKey(
    "spki",
    bytes(key[1]),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
}
export function verifyDecision(proof: Proof, id: string) {
  return verifySignedSubject(
    proof,
    id,
    { physician, recipient, keyFor: gmailKey },
    Date.now(),
  );
}
export async function verifySignedSubject(
  proof: Proof,
  id: string,
  {
    physician,
    recipient,
    keyFor,
  }: { physician: string; recipient: string; keyFor: typeof gmailKey },
  now: number,
) {
  requireValid(/^[A-Za-z0-9_-]{43}$/.test(id));
  const { signature, fields } = proof;
  const tags = tagsOf(signature);
  requireValid(
    tags.get("v") === "1" &&
      tags.get("d") === "gmail.com" &&
      tags.get("a") === "rsa-sha256" &&
      tags.get("c") === "relaxed/relaxed" &&
      !tags.has("l"),
  );
  const t = Number(tags.get("t")) * 1000,
    x = Number(tags.get("x")) * 1000;
  requireValid(
    Number.isSafeInteger(t) &&
      t <= now + 60000 &&
      now - t < 7 * 86400000 &&
      x > now &&
      x > t,
  );
  const list = tags
    .get("h")!
    .split(":")
    .map((s) => s.trim().toLowerCase());
  for (const name of ["from", "subject", "to", "date", "message-id"])
    requireValid(
      list.includes(name) && Object.prototype.hasOwnProperty.call(fields, name),
    );
  for (const [key, v] of Object.entries(fields))
    requireValid(
      permitted.has(key) &&
        list.includes(key) &&
        typeof v === "string" &&
        v.length < 1000 &&
        !/[\r\n\0]/.test(v),
    );
  requireValid(
    (await hex(address(fields.from))) === physician &&
      (await hex(address(fields.to))) === recipient,
  );
  requireValid(
    fields.subject === "GEO APPROVE " + id ||
      fields.subject === "GEO REJECT " + id,
  );
  const seen = new Set<string>();
  let input = "";
  for (const name of list) {
    if (seen.has(name) || !Object.prototype.hasOwnProperty.call(fields, name))
      continue;
    seen.add(name);
    input += name + ":" + fields[name] + "\r\n";
  }
  requireValid(/;\s*b\s*=\s*[a-zA-Z0-9+/= ]+;?$/.test(signature));
  input +=
    "dkim-signature:" +
    signature.replace(/(;\s*b\s*=)[a-zA-Z0-9+/= ]+(;?)$/, "$1$2");
  const selector = tags.get("s");
  requireValid(selector && /^\d{8}$/.test(selector));
  const key = await keyFor(selector);
  requireValid((key.algorithm as RsaHashedKeyAlgorithm).modulusLength >= 2048);
  requireValid(
    await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      bytes(tags.get("b")!),
      encoder.encode(input),
    ),
  );
  return {
    state: fields.subject.startsWith("GEO APPROVE ")
      ? ("approved" as const)
      : ("rejected" as const),
    at: new Date(t).toISOString(),
    expires: Math.min(x, t + 7 * 86400000),
  };
}
