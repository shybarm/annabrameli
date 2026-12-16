import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

type Data = Record<string, any>;
type Provider = (method: string, data?: unknown) => Promise<any>;
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const mediaTypes = new Set(["imageMessage", "videoMessage", "audioMessage", "documentMessage", "stickerMessage"]);
const text = (value: unknown, limit = 100000) => typeof value === "string" ? value.slice(0, limit) : "";
const object = (value: unknown): Data => value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};

export function validPrivateChat(chat: unknown): chat is string {
  return typeof chat === "string" && /^[1-9]\d{7,20}@(c\.us|lid)$/.test(chat);
}

// A LID is an opaque WhatsApp identity, never a telephone number.
export function chatPhone(chat: string) { return /^[1-9]\d{7,14}@c\.us$/.test(chat) ? chat.split("@")[0] : ""; }

export function parseWhatsAppMessage(input: Data, history = false) {
  const data = history ? input : object(input.messageData);
  const file = history ? input : object(data.fileMessageData);
  const type = text(data.typeMessage, 80) || "unknown";
  const chat = text(history ? input.chatId : input.senderData?.chatId, 100);
  const id = text(input.idMessage, 200);
  const timestamp = Number(input.timestamp);
  if (!validPrivateChat(chat) || !id || !Number.isFinite(timestamp) || timestamp < 0 || timestamp > 8640000000000) return null;
  const incoming = history ? input.type === "incoming" : input.typeWebhook === "incomingMessageReceived";
  const name = incoming ? text(history ? (input.senderContactName || input.senderName) : (input.senderData?.senderContactName || input.senderData?.senderName), 120).trim() : "";
  let body = text(history ? (data.textMessage || data.extendedTextMessage?.text) : (data.textMessageData?.textMessage || data.extendedTextMessageData?.text));
  const isMedia = mediaTypes.has(type) || Object.keys(object(data.fileMessageData)).length > 0;
  if (isMedia) body = text(file.caption) || "קובץ מצורף";
  if (!body) {
    // Keep contacts, location, interactive replies, edits, polls and future types
    // as readable structured content; omit encoded thumbnails and private media URLs.
    const omitted = new Set(["jpegThumbnail", "thumbnail", "downloadUrl", "mediaKey", "directPath", "fileEncSha256", "fileSha256", "mediaKeyTimestamp", "authorization", "token"]);
    const detail = JSON.stringify(data, (key, value) => omitted.has(key) ? undefined : value);
    body = "הודעה מסוג " + type + "\n" + detail.slice(0, 99000);
  }
  const size = Number(file.fileSize);
  return {
    chat, id, phone: chatPhone(chat), name, body, type, incoming,
    occurredAt: new Date(timestamp * 1000).toISOString(),
    status: incoming ? "received" : (["sent", "delivered", "read", "failed", "noAccount"].includes(input.statusMessage) ? input.statusMessage : "sent"),
    media: isMedia ? {
      fileName: text(file.fileName, 240).replace(/[\\/\x00-\x1f]/g, "_") || "קובץ מוואטסאפ",
      mimeType: text(file.mimeType, 150) || "application/octet-stream",
      fileSize: Number.isSafeInteger(size) && size >= 0 ? size : null,
      downloadUrl: text(file.downloadUrl, 3000),
    } : null,
  };
}

type ParsedMessage = NonNullable<ReturnType<typeof parseWhatsAppMessage>>;

export async function persistWhatsAppLead(client: SupabaseClient, message: ParsedMessage, messageId: string | null) {
  // Ordinary phone messages are already mirrored by the SQL trigger. This profile
  // event retains the provider name without replacing a submitted patient's name.
  const nameDigest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message.name))), b => b.toString(16).padStart(2, "0")).join("");
  const { data: leadId, error } = await client.rpc("record_clinic_lead", {
    p_phone: message.phone, p_name: message.name, p_email: "", p_subject: "", p_body: message.phone ? "" : message.body,
    p_channel: "whatsapp", p_source_key: message.phone ? "whatsapp-profile:" + message.chat + ":" + nameDigest : "whatsapp-unresolved:" + message.id,
    p_occurred_at: message.occurredAt,
    p_metadata: { kind: message.phone ? "profile" : "message", contact_key: "whatsapp:" + message.chat, provider_id: message.id, direction: message.incoming ? "incoming" : "outgoing", message_type: message.type },
  });
  if (error || !leadId) throw new Error("Lead persistence failed");
  if (message.media) {
    const saved = await client.rpc("register_clinic_lead_media", {
      p_lead: leadId, p_message: messageId, p_source_key: "whatsapp-media:" + message.id,
      p_file_name: message.media.fileName, p_mime_type: message.media.mimeType, p_file_size: message.media.fileSize,
      p_provider: { chat_id: message.chat, message_id: message.id, download_url: message.media.downloadUrl },
    });
    if (saved.error) throw new Error("Attachment registration failed");
  }
  return leadId;
}

// Never fetch a message-supplied arbitrary URL or follow an unchecked redirect.
// GREEN API documents DigitalOcean file hosting for 7XXX instances:
// https://green-api.com/en/docs/news/2024/09/10/
// The two exact 7107 bucket hosts below are returned by this instance's verified
// history responses. Other DigitalOcean buckets, clusters and regions stay blocked.
const approvedStorageHosts = new Set([
  "sw-media.storage.greenapi.net", "sw-media.storage.yandexcloud.net",
  "do-media-7107.fra1.digitaloceanspaces.com",
  "do-mediaout-7107.fra1.digitaloceanspaces.com",
]);
export function approvedMediaUrl(value: unknown): string | null {
  try {
    const url = new URL(String(value));
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return null;
    const host = url.hostname.toLowerCase();
    const approved = approvedStorageHosts.has(host) ||
      /^(?:\d+\.)?api\.green-?api\.com$/.test(host) || /^(?:\d+\.)?media\.green-?api\.com$/.test(host);
    return approved ? url.href : null;
  } catch { return null; }
}

export async function downloadBounded(url: string, fetcher: typeof fetch = fetch): Promise<Uint8Array> {
  let current = approvedMediaUrl(url);
  if (!current) throw new Error("media_url_rejected");
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetcher(current, { redirect: "manual", signal: AbortSignal.timeout(25000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      current = approvedMediaUrl(new URL(response.headers.get("location") || "", current).href);
      if (!current) throw new Error("media_url_rejected");
      continue;
    }
    if (!response.ok || !response.body) throw new Error("media_download_unavailable");
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_MEDIA_BYTES) {
      await response.body.cancel(); throw new Error("media_too_large");
    }
    const reader = response.body.getReader(); const parts: Uint8Array[] = []; let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        total += value.length;
        if (total > MAX_MEDIA_BYTES) { await reader.cancel(); throw new Error("media_too_large"); }
        parts.push(value);
      }
    } finally { reader.releaseLock(); }
    if (!total) throw new Error("media_empty");
    const bytes = new Uint8Array(total); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return bytes;
  }
  throw new Error("media_redirect_limit");
}

export async function processLeadMedia(client: SupabaseClient, provider: Provider, maximum = 2) {
  let stored = 0; let failed = 0;
  for (let n = 0; n < maximum; n++) {
    const { data: job, error } = await client.rpc("claim_clinic_lead_media");
    if (error) throw new Error("Media queue unavailable");
    if (!job) break;
    let path: string | null = null; let size: number | null = null; let failure: string | null = null;
    try {
      if (job.file_size > MAX_MEDIA_BYTES) throw new Error("media_too_large");
      let bytes: Uint8Array;
      try {
        const savedUrl = approvedMediaUrl(job.provider?.download_url);
        if (!savedUrl) throw new Error("media_url_missing");
        bytes = await downloadBounded(savedUrl);
      } catch (error) {
        if (error instanceof Error && error.message === "media_too_large") throw error;
        if (!validPrivateChat(job.provider?.chat_id) || !job.provider?.message_id) throw new Error("media_reference_missing");
        const refreshed = await provider("downloadFile", { chatId: job.provider.chat_id, idMessage: job.provider.message_id });
        const freshUrl = approvedMediaUrl(refreshed.downloadUrl);
        if (!freshUrl) throw new Error("media_url_rejected");
        bytes = await downloadBounded(freshUrl);
      }
      // Opaque deterministic paths make a lease retry safe; provider names cannot
      // affect routing and HTML/SVG is served as a download through the UI.
      path = job.lead_id + "/" + job.id + "/original";
      const uploaded = await client.storage.from("clinic-lead-documents").upload(path, bytes, {
        contentType: /^[\w.+-]+\/[\w.+-]+$/.test(job.mime_type) ? job.mime_type : "application/octet-stream", upsert: true,
      });
      if (uploaded.error) throw new Error("media_storage_unavailable");
      size = bytes.length; stored++;
    } catch (error) {
      path = null; failed++;
      failure = error instanceof Error && /^media_[a-z_]+$/.test(error.message) ? error.message : "media_unavailable";
    }
    const result = await client.rpc("finish_clinic_lead_media", {
      p_attachment: job.id, p_claim: job.claim, p_storage_path: path, p_file_size: size, p_error: failure,
    });
    if (result.error) throw new Error("Media result persistence failed");
  }
  return { stored, failed };
}

export async function persistHistoricalMessage(client: SupabaseClient, message: ParsedMessage) {
  // History is archival ingestion, never a call into receive_clinic_whatsapp or
  // the bot/outbox. Importing old messages cannot send any new patient messages.
  const textTypes = new Set(["textMessage", "extendedTextMessage"]);
  const messageType = textTypes.has(message.type) ? "text" : message.type;
  let messageId: string | null = null;
  if (message.phone) {
    const created = await client.from("whatsapp_conversations").upsert({ phone: message.phone, name: message.name, created_at: message.occurredAt, updated_at: message.occurredAt, unread: false, bot_stage: "human" }, { onConflict: "phone", ignoreDuplicates: true });
    if (created.error) throw new Error("History contact persistence failed");
    const conversation = await client.from("whatsapp_conversations").select("id").eq("phone", message.phone).single();
    if (conversation.error) throw new Error("History contact unavailable");
    if (message.incoming) {
      const saved = await client.from("whatsapp_messages").upsert({
        conversation_id: conversation.data.id, provider_id: message.id, direction: "incoming",
        body: message.body, message_type: messageType, status: message.status, created_at: message.occurredAt,
      }, { onConflict: "provider_id", ignoreDuplicates: true });
      if (saved.error) throw new Error("History message persistence failed");
    } else {
      // A provider echo can arrive before our sending worker records its ID. The
      // transaction binds it to the in-flight original instead of creating a duplicate.
      const archived = await client.rpc("archive_clinic_whatsapp_api_message", {
        p_phone: message.phone, p_provider_id: message.id, p_body: message.body,
        p_type: messageType, p_timestamp: message.occurredAt, p_status: message.status,
      });
      if (archived.error || !archived.data) throw new Error("Outgoing archive awaiting sender completion");
    }
    const existing = await client.from("whatsapp_messages").select("id,body,message_type").eq("provider_id", message.id).single();
    if (existing.error) throw new Error("History message unavailable");
    messageId = existing.data.id;
    // Recover legacy placeholders/truncated text without overwriting a human edit.
    if (existing.data.body === "[התקבלה הודעת מדיה. לצפייה יש לפתוח את WhatsApp של המרפאה.]" ||
        (message.body.length > 4000 && existing.data.body === message.body.slice(0, 4000))) {
      const updated = await client.from("whatsapp_messages").update({ body: message.body, message_type: messageType }).eq("id", messageId);
      if (updated.error) throw new Error("History message recovery failed");
    } else if (messageType === "text" && textTypes.has(existing.data.message_type)) {
      // Reimports also correct an earlier provider type without changing an edited body.
      const updated = await client.from("whatsapp_messages").update({ message_type: "text" }).eq("id", messageId);
      if (updated.error) throw new Error("History message type recovery failed");
    }
  }
  await persistWhatsAppLead(client, message, messageId);
}

export async function importWhatsAppHistory(client: SupabaseClient, provider: Provider, input: Data) {
  const count = Math.max(100, Math.min(10000, Number.isSafeInteger(input.count) ? input.count : 1000));
  if (input.chat_id) {
    if (!validPrivateChat(input.chat_id) || input.chat_id === "972555070399@c.us") throw new Error("Invalid history chat");
    const messages = await provider("getChatHistory", { chatId: input.chat_id, count });
    if (!Array.isArray(messages)) throw new Error("History provider response invalid");
    let saved = 0; let rejected = 0;
    for (const raw of messages) {
      const parsed = parseWhatsAppMessage(raw, true);
      if (!parsed || parsed.chat !== input.chat_id || !["incoming", "outgoing"].includes(raw.type)) { rejected++; continue; }
      if (!parsed.name && typeof input.name === "string") parsed.name = text(input.name, 120).trim();
      await persistHistoricalMessage(client, parsed); saved++;
    }
    return { retrieved: messages.length, saved, rejected, requested: count, saturated: messages.length >= count, scope: "provider_available_history" };
  }
  const chats = await provider("getChats");
  if (!Array.isArray(chats)) throw new Error("History chat list invalid");
  const direct = chats.filter(c => validPrivateChat(c.id) && c.id !== "972555070399@c.us").map(c => ({ chat_id: c.id, name: text(c.name, 120) }));
  return { chats: direct, total: direct.length, scope: "provider_available_history" };
}
