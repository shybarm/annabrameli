import { createHash, createHmac } from "node:crypto";

// Invoked only after the bot endpoint verifies its private dispatch token.
// Recovery only reads providers and records history. It never schedules a reply.
type Db = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
type Item = Record<string, unknown>;
const clinicPhone = "972555070399";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const value = (input: unknown, max = 2000) => typeof input === "string" ? input.trim().slice(0, max) : "";
const json = (input: unknown): Item => input && typeof input === "object" && !Array.isArray(input) ? input as Item : {};
const pause = () => new Promise(resolve => setTimeout(resolve, 550));

export function plainEmailText(html: string): string {
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (full, part: string) => {
      if (!part.startsWith("#")) return entities[part.toLowerCase()] || full;
      const n = part[1].toLowerCase() === "x" ? parseInt(part.slice(2), 16) : parseInt(part.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : full;
    }).replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").trim();
}

export function parseLeadNotification(email: Item) {
  const from = value(email.from, 500);
  const subject = value(email.subject, 500);
  if (!/(?:^|<)info@ihaveallergy\.com(?:>|$)/i.test(from)) return null;
  const channel = subject.startsWith("פנייה חדשה מהאתר") ? "form"
    : subject.startsWith("בקשה חדשה לרשימת המתנה") ? "waitlist" : null;
  if (!channel) return null;
  const html = value(email.html, 100000);
  const fields: Record<string, string> = {};
  for (const match of html.matchAll(/<p\b[^>]*>\s*<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>([\s\S]*?)<\/p>/gi)) {
    const label = plainEmailText(match[1]).replace(/[:\s]+$/, "");
    fields[label] = plainEmailText(match[2]);
  }
  const text = plainEmailText(html) || value(email.text, 100000);
  const created = value(email.created_at, 60);
  if (!created || !Number.isFinite(Date.parse(created))) throw new Error("history_email_missing_timestamp");
  const id = value(email.id, 100);
  if (!id) throw new Error("history_email_missing_id");
  const reference = fields["מזהה פנייה"] || "";
  const requestKey = uuid.test(reference)
    ? `${channel === "form" ? "contact-form" : "waitlist-form"}:${reference}` : `resend:${id}`;
  return {
    p_phone: fields["טלפון"] || "", p_name: fields["שם"] || "",
    p_email: fields['דוא”ל'] || fields['דוא״ל'] || fields['דוא"ל'] || fields["אימייל"] || "",
    p_subject: fields["נושא"] || (channel === "waitlist" ? "רשימת המתנה" : "פנייה מהאתר"),
    p_body: fields["פרטים"] || fields["הערות"] || text,
    p_channel: channel, p_source_key: requestKey, p_occurred_at: new Date(created).toISOString(),
    p_metadata: {
      source: "resend_history", contact_key: `resend:${id}`, provider_id: id, historical: true,
      original_notification: text, form_source: fields["טופס מקור"] || "",
      utm_source: fields["מקור מתויג"] || "", utm_medium: fields["ערוץ"] || "",
      utm_campaign: fields["קמפיין"] || "", utm_content: fields["קישור מתויג"] || "",
      identity_incomplete: !fields["טלפון"],
    },
  };
}

async function fetchJson(url: string, authorization: string) {
  const response = await fetch(url, {
    headers: { Authorization: authorization, Accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`history_provider_http_${response.status}`);
  return json(await response.json());
}

async function emailPage(db: Db, body: Item) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { available: false, reason: "email_history_not_configured" };
  const after = value(body.after, 100);
  if (after && !uuid.test(after)) throw new Error("history_invalid_cursor");
  const url = new URL("https://api.resend.com/emails");
  url.searchParams.set("limit", "20");
  if (after) url.searchParams.set("after", after);
  const page = await fetchJson(url.href, `Bearer ${key}`);
  if (!Array.isArray(page.data)) throw new Error("history_email_invalid_list");
  let saved = 0;
  for (const raw of page.data) {
    const item = json(raw);
    if (!/^(פנייה חדשה מהאתר|בקשה חדשה לרשימת המתנה)/.test(value(item.subject, 500))
      || !/(?:^|<)info@ihaveallergy\.com(?:>|$)/i.test(value(item.from, 500))) continue;
    const id = value(item.id, 100);
    if (!uuid.test(id)) throw new Error("history_email_invalid_id");
    await pause();
    const email = await fetchJson(`https://api.resend.com/emails/${encodeURIComponent(id)}`, `Bearer ${key}`);
    const record = parseLeadNotification(email);
    if (!record) continue;
    const { error } = await db.rpc("record_clinic_lead", record);
    if (error) throw new Error("history_email_save_failed");
    saved++;
  }
  const last = json(page.data.at(-1));
  const hasMore = page.has_more === true;
  if (hasMore && !last.id) throw new Error("history_email_missing_cursor");
  return { available: true, scanned: page.data.length, saved, has_more: hasMore,
    next_after: hasMore ? last.id : null, scope: "provider_retained_notifications" };
}

export function zadarmaAuthorization(path: string, query: string, key: string, secret: string) {
  const hash = createHash("md5").update(query).digest("hex");
  const signature = createHmac("sha1", secret).update(path + query + hash).digest("hex");
  return `${key}:${btoa(signature)}`;
}

async function zadarma(path: string, params: Record<string, string>, key: string, secret: string) {
  const query = new URLSearchParams(Object.entries(params).sort(([a], [b]) => a.localeCompare(b))).toString();
  const result = await fetchJson(`https://api.zadarma.com${path}${query ? `?${query}` : ""}`,
    zadarmaAuthorization(path, query, key, secret));
  if (result.status !== "success") throw new Error("history_call_provider_failed");
  return result;
}

export function callTimestamp(local: string, timezone: string) {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(local)) throw new Error("history_call_invalid_timestamp");
  const zone = /^UTC([+-])(\d{1,2})(?::(\d{2}))?$/.exec(timezone);
  if (!zone || Number(zone[2]) > 14 || Number(zone[3] || "0") > 59) throw new Error("history_call_unknown_timezone");
  const timestamp = `${local.replace(" ", "T")}${zone[1]}${zone[2].padStart(2, "0")}:${zone[3] || "00"}`;
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) throw new Error("history_call_invalid_timestamp");
  return date.toISOString();
}

async function callWindow(db: Db, body: Item) {
  const key = Deno.env.get("ZADARMA_API_KEY"), secret = Deno.env.get("ZADARMA_API_SECRET");
  if (!key || !secret) return { available: false, reason: "call_history_credentials_unavailable" };
  const start = value(body.start, 19), end = value(body.end, 19);
  const valid = (s: string) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) && Number.isFinite(Date.parse(s.replace(" ", "T") + "Z"));
  if (!valid(start) || !valid(end) || start > end || Date.parse(end) - Date.parse(start) > 30 * 86400000)
    throw new Error("history_call_invalid_window");
  const skip = Number(body.skip || 0);
  if (!Number.isSafeInteger(skip) || skip < 0 || skip > 1000000) throw new Error("history_invalid_cursor");
  const zone = await zadarma("/v1/info/timezone/", {}, key, secret);
  const timezone = value(zone.timezone, 30);
  const page = await zadarma("/v1/statistics/incoming-calls/", { start, end, skip: String(skip), limit: "250" }, key, secret);
  if (!Array.isArray(page.stats)) throw new Error("history_call_invalid_list");
  let saved = 0, otherNumbers = 0;
  for (const raw of page.stats) {
    const item = json(raw);
    if (String(item.to || "").replace(/\D/g, "") !== clinicPhone) { otherNumbers++; continue; }
    const id = String(item.id || "");
    if (!/^[\w.-]{1,150}$/.test(id)) throw new Error("history_call_missing_id");
    const occurred = callTimestamp(value(item.callstart, 19), timezone);
    const { error } = await db.rpc("record_clinic_lead", {
      p_phone: String(item.from || ""), p_name: "", p_email: "", p_subject: "שיחה נכנסת למרפאה",
      p_body: "שיחת טלפון שנשמרה מהיסטוריית ספק הטלפוניה.", p_channel: "phone",
      p_source_key: `zadarma-history:${id}`, p_occurred_at: occurred,
      p_metadata: { historical: true, source: "zadarma_history", contact_key: `zadarma:${id}`,
        provider_id: id, direction: "incoming", called_number: clinicPhone, provider_callstart: item.callstart,
        provider_timezone: timezone, call_status: value(item.disposition, 100),
        duration_seconds: Number.isFinite(Number(item.billseconds)) ? Number(item.billseconds) : null },
    });
    if (error) throw new Error("history_call_save_failed");
    saved++;
  }
  return { available: true, scanned: page.stats.length, saved, excluded_other_numbers: otherNumbers,
    start: page.start, end: page.end, has_more: page.stats.length === 250,
    next_skip: page.stats.length === 250 ? skip + 250 : null, scope: "provider_available_call_history" };
}

export async function handleLeadRecovery(db: Db, body: Item) {
  if (body.action === "history_sources") return {
    email: Boolean(Deno.env.get("RESEND_API_KEY")),
    calls: Boolean(Deno.env.get("ZADARMA_API_KEY") && Deno.env.get("ZADARMA_API_SECRET")),
  };
  if (body.action === "history_email_page") return await emailPage(db, body);
  if (body.action === "history_call_window") return await callWindow(db, body);
  throw new Error("history_invalid_action");
}
