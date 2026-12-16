import { parseWhatsAppMessage, persistWhatsAppLead, persistHistoricalMessage, processLeadMedia, importWhatsAppHistory, validPrivateChat, chatPhone } from "./lead-media.ts";
import { handleLeadRecovery } from "./lead-recovery.ts";
import { processReferralAi } from "./referral-ai.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const base = "https://7107.api.greenapi.com/waInstance710722808546/";
const endpoint = "https://ftatmcyrmeyhghgckvbj.supabase.co/functions/v1/clinic-whatsapp-bot";
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
async function provider(method: string, data?: unknown) {
  const token = Deno.env.get("GREEN_API_TOKEN");
  if (!token) throw new Error("Provider unavailable");
  const response = await fetch(base + method + "/" + encodeURIComponent(token), {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    ...(data ? { body: JSON.stringify(data) } : {}),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("Provider rejected request");
  return await response.json();
}
async function drain() {
  const client = db();
  for (let n = 0; n < 8; n++) {
    const { data: job, error } = await client.rpc("claim_clinic_whatsapp_outbox");
    if (error) {
      console.warn("whatsapp_queue_code", error.code);
      throw new Error("Queue unavailable: " + error.code);
    }
    if (!job) return;
    let id: string | null = null;
    try {
      const result = job.reaction_target
        ? await provider("sendReaction", { chatId: job.phone + "@c.us", idMessage: job.reaction_target, reaction: "🙏" })
        : await provider("sendMessage", { chatId: job.phone + "@c.us", message: job.body, ...(job.typing_time === 3500 ? { typingTime: 3500 } : {}) });
      if (typeof result.idMessage === "string") id = result.idMessage;
    } catch {
      /* Never blindly retry an ambiguous send. */
    }
    const saved = await client.rpc("finish_clinic_whatsapp_outbox", {
      p_id: job.id,
      p_provider_id: id,
      p_error: id ? null : "delivery_uncertain",
    });
    if (saved.error) throw new Error("Delivery status unavailable");
  }
}
Deno.serve(async (request) => {
  if (request.method === "GET") return Response.json({ service: "clinic-whatsapp-bot", version: "2026-12-01-durable-leads-v2" });
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (Number(request.headers.get("content-length") || 0) > 1000000) return new Response(null, { status: 413 });
  const client = db();
  const { data: config, error: configError } = await client.rpc("whatsapp_bot_config");
  if (configError || !config) return new Response(null, { status: 503 });
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 1000000) return new Response(null, { status: 413 });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) return new Response(null, { status: 400 });
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    if (["import_history", "history_email_page", "history_call_window", "history_sources", "capture_media", "configure_capture", "capture_status"].includes(body.action)) {
      if (body.key !== config.dispatch_token) return new Response(null, { status: 403 });
      if (body.action === "import_history") return Response.json(await importWhatsAppHistory(client, provider, body));
      if (body.action === "capture_media") return Response.json(await processLeadMedia(client, provider, 2));
      if (body.action === "capture_status") {
        const settings = await provider("getSettings");
        return Response.json({ endpoint_matches: settings.webhookUrl === endpoint, incomingWebhook: settings.incomingWebhook, incomingCallWebhook: settings.incomingCallWebhook, outgoingCallWebhook: settings.outgoingCallWebhook, outgoingWebhook: settings.outgoingWebhook, outgoingMessageWebhook: settings.outgoingMessageWebhook, outgoingAPIMessageWebhook: settings.outgoingAPIMessageWebhook });
      }
      if (body.action === "configure_capture") {
        const settings = await provider("getSettings");
        if (settings.webhookUrl !== endpoint) return Response.json({ error: "existing_webhook_requires_review" }, { status: 409 });
        const changed = await provider("setSettings", { incomingWebhook: "yes", incomingCallWebhook: "yes", outgoingCallWebhook: "yes", outgoingWebhook: "yes", outgoingMessageWebhook: "yes", outgoingAPIMessageWebhook: "yes" });
        return Response.json({ configured: changed.saveSettings === true });
      }
      return Response.json(await handleLeadRecovery(client, body));
    }
    if (body.action === "tick") {
      if (body.key !== config.dispatch_token) return new Response(null, { status: 403 });
      if (config.setup_state === "pending") {
        const settings = await provider("getSettings");
        if (settings.webhookUrl && settings.webhookUrl !== endpoint) {
          await client
            .from("whatsapp_bot_settings")
            .update({ setup_state: "existing_webhook_requires_review" })
            .eq("singleton", true);
          return new Response(null, { status: 409 });
        }
        const result = await provider("setSettings", {
          webhookUrl: endpoint,
          webhookUrlToken: "Bearer " + config.webhook_secret,
          incomingWebhook: "yes",
          outgoingWebhook: "yes",
          outgoingMessageWebhook: "yes",
          outgoingAPIMessageWebhook: "yes",
          incomingCallWebhook: "yes",
          outgoingCallWebhook: "yes",
        });
        if (!result.saveSettings) throw new Error("Settings not saved");
        await client
          .from("whatsapp_bot_settings")
          .update({ setup_state: "configured", updated_at: new Date().toISOString() })
          .eq("singleton", true);
      }
      if (config.setup_state === "existing_webhook_requires_review") return new Response(null, { status: 409 });
      await Promise.all([processReferralAi(client).then(() => drain()), processLeadMedia(client, provider, 1)]);
      return new Response(null, { status: 200 });
    }
    if (request.headers.get("authorization") !== "Bearer " + config.webhook_secret)
      return new Response(null, { status: 403 });
    if (String(body.instanceData?.idInstance) !== "710722808546" || body.instanceData?.wid !== "972555070399@c.us")
      return new Response(null, { status: 403 });
    if (body.typeWebhook === "quotaExceeded") {
      await client
        .from("whatsapp_bot_settings")
        .update({ quota_exceeded_at: new Date().toISOString() })
        .eq("singleton", true);
      return new Response(null, { status: 200 });
    }
    if (body.typeWebhook === "outgoingMessageStatus") {
      const status = body.status;
      if (["sent", "delivered", "read", "failed", "noAccount"].includes(status) && typeof body.idMessage === "string") {
        // Monotonic delivery statuses: late "sent" must never replace "read".
        const { data: message } = await client
          .from("whatsapp_messages")
          .select("id,status,conversation_id")
          .eq("provider_id", body.idMessage)
          .maybeSingle();
        const rank: Record<string, number> = {
          pending: 0,
          processing: 1,
          accepted: 2,
          sent: 3,
          delivered: 4,
          read: 5,
          failed: 2,
          noAccount: 2,
        };
        if (
          message &&
          ((rank[status] ?? 0) > (rank[message.status] ?? 0) ||
            (["failed", "noAccount"].includes(status) && (rank[message.status] ?? 0) < 4))
        )
          await client.from("whatsapp_messages").update({ status }).eq("id", message.id);
        if (status === "delivered" || status === "read")
          await client
            .from("telephone_whatsapp_deliveries")
            .update({ state: "delivered" })
            .eq("provider_message_id", body.idMessage);
      }
    } else if (["incomingCall", "outgoingCall"].includes(body.typeWebhook)) {
      const chat = body.from || body.to || body.senderData?.chatId;
      if (validPrivateChat(chat) && typeof body.idMessage === "string") {
        const timestamp = Number(body.timestamp);
        const saved = await client.rpc("record_clinic_lead", {
          p_phone: chatPhone(chat), p_name: "", p_email: "", p_subject: "שיחת וואטסאפ",
          p_body: "שיחת וואטסאפ: " + String(body.status || "").slice(0, 100), p_channel: "phone",
          p_source_key: "whatsapp-call:" + body.idMessage + ":" + String(body.status || ""),
          p_occurred_at: Number.isFinite(timestamp) ? new Date(timestamp * 1000).toISOString() : new Date().toISOString(),
          p_metadata: { provider: "green_api", contact_key: "whatsapp:" + chat, status: body.status, direction: body.typeWebhook === "incomingCall" ? "incoming" : "outgoing", duration: body.duration ?? null },
        });
        if (saved.error) throw new Error("Call persistence failed");
      }
    } else if (["incomingMessageReceived", "outgoingMessageReceived", "outgoingAPIMessageReceived"].includes(body.typeWebhook)) {
      const parsed = parseWhatsAppMessage(body);
      if (!parsed) return new Response(null, { status: 200 });
      if (body.typeWebhook === "outgoingAPIMessageReceived") {
        // API echoes are archived without pausing/restarting an active bot.
        await persistHistoricalMessage(client, parsed);
      } else {
        let messageId: string | null = null;
        if (parsed.phone) {
          const received = await client.rpc("receive_clinic_whatsapp", {
            p_phone: parsed.phone, p_provider_id: parsed.id, p_body: parsed.body,
            p_type: ["textMessage", "extendedTextMessage"].includes(parsed.type) ? "text" : parsed.type,
            p_timestamp: parsed.occurredAt, p_from_staff: !parsed.incoming,
          });
          if (received.error) throw new Error("Incoming message not saved");
          const message = await client.from("whatsapp_messages").select("id").eq("provider_id", parsed.id).single();
          if (message.error) throw new Error("Incoming message unavailable");
          messageId = message.data.id;
          if (parsed.body.length > 4000) {
            const full = await client.from("whatsapp_messages").update({ body: parsed.body }).eq("id", messageId);
            if (full.error) throw new Error("Full message not saved");
          }
          if (parsed.name) {
            const named = await client.from("whatsapp_conversations").update({ name: parsed.name }).eq("phone", parsed.phone).eq("name", "");
            if (named.error) throw new Error("Contact name not saved");
          }
        }
        await persistWhatsAppLead(client, parsed, messageId);
      }
      await client.from("whatsapp_bot_settings").update({ last_incoming_at: new Date().toISOString() }).eq("singleton", true);
      // Files have their own durable queue and retries, independent of bot replies.
      const ownerPreview = parsed.incoming && parsed.phone === "972525916393";
      const dispatch = async () => {
        await Promise.all([
          processReferralAi(client),
          ownerPreview ? new Promise(resolve => setTimeout(resolve, 25500)) : Promise.resolve(),
        ]);
        await drain();
      };
      const background = Promise.all([processLeadMedia(client, provider, 1), dispatch()])
        .then(() => undefined).catch(() => console.warn("whatsapp_bot", "queue_pending"));
      const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil: (p: Promise<void>) => void } }).EdgeRuntime;
      if (runtime) runtime.waitUntil(background); else await background;
    }
    return new Response(null, { status: 200 });
  } catch (error) {
    const code =
      error instanceof Error &&
      /^(Queue unavailable|Delivery status unavailable|Provider unavailable|Provider rejected request|Settings not saved)/.test(
        error.message,
      )
        ? error.message
        : "operation_failed";
    console.error("whatsapp_bot", code);
    return Response.json({ error: code }, { status: 503 });
  }
});

// Clinic-owned WhatsApp intake and incoming messages.

// Delivery health is visible only to clinic staff.
