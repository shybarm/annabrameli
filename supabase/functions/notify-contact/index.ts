import { readLeadAttribution } from "../_shared/lead-attribution.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const COPY_TO_EMAIL = "shy@createit.tv";

const clean = (v: unknown, max = 200) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method === "GET") {
    return new Response(JSON.stringify({ service: "notify-contact", version: "2026-12-01-durable-leads-v1" }), {
      status: 200, headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const name = clean(body.name, 120);
    const phone = clean(body.phone, 40);
    const email = clean(body.email, 160);
    const subject = clean(body.subject, 200);
    const message = clean(body.message, 100000);
    const attribution = readLeadAttribution(body);
    const inquiryReference = typeof body.request_id === "string" && /^[0-9a-f-]{36}$/i.test(body.request_id)
      ? body.request_id : crypto.randomUUID();

    if (typeof body.message === "string" && body.message.length > 100000) {
      return new Response(JSON.stringify({ error: "Message is too long" }), { status: 413, headers: corsHeaders });
    }
    if (!name || !phone) {
      return new Response(JSON.stringify({ error: "Missing name or phone" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Basic abuse protection - 5 requests per phone per 10 minutes
    const { data: allowed, error: rateError } = await supabase.rpc("check_rate_limit", {
      _identifier: phone,
      _endpoint: "notify-contact",
      _max_requests: 5,
      _window_seconds: 600,
    });
    if (rateError) throw new Error("Contact storage unavailable");
    if (allowed === false) {
      return new Response(JSON.stringify({ error: "Too many requests" }), {
        status: 429,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // The patient's inquiry is durable before notifications or optional automation.
    const { data: leadId, error: leadError } = await supabase.rpc("record_clinic_lead", {
      p_phone: phone, p_name: name, p_email: email, p_subject: subject, p_body: message,
      p_channel: "form", p_source_key: "contact-form:" + inquiryReference,
      p_occurred_at: new Date().toISOString(),
      p_metadata: { form_source: attribution.source, attribution, request_id: inquiryReference },
    });
    if (leadError || !leadId) throw new Error("Contact storage unavailable");

    const { data: settingsData } = await supabase
      .from("clinic_settings")
      .select("value")
      .eq("key", "notification_email")
      .maybeSingle();

    const { data: clinicData } = await supabase
      .from("clinics")
      .select("email, name")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    const notificationEmail = settingsData?.value || clinicData?.email ||
      "info@ihaveallergy.com";
    const senderName = 'ד"ר אנה ברמלי';

    const recipients = Array.from(
      new Set([notificationEmail, COPY_TO_EMAIL].filter(Boolean)),
    );

    const row = (label: string, value: string) =>
      value
        ? `<p style="margin:5px 0;color:#4b5563;"><strong>${label}:</strong> ${
          escapeHtml(value)
        }</p>`
        : "";

    let notificationSent = false;
    try {
    const emailResponse = await resend.emails.send({
      from: `${senderName} <info@ihaveallergy.com>`,
      to: recipients,
      reply_to: email || undefined,
      subject: `פנייה חדשה מהאתר - ${name}`,
      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h1 style="color:#9c6b86; margin-bottom:20px;">פנייה חדשה מטופס "צור קשר"</h1>
          <div style="background-color:#f7f3f5; padding:20px; border-radius:8px;">
            ${row("שם", name)}
            ${row("טלפון", phone)}
            ${row("דוא\u201dל", email)}
            ${row("נושא", subject)}
            ${row("פרטים", message)}
            ${row("תאריך", new Date().toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" }))}
            ${row("מזהה פנייה", inquiryReference)}
            ${row("טופס מקור", attribution.source)}
            ${row("מקור מתויג", attribution.labels.utm_source || "לא מתויג")}
            ${row("ערוץ", attribution.labels.utm_medium || "")}
            ${row("קמפיין", attribution.labels.utm_campaign || "")}
            ${row("קישור מתויג", attribution.labels.utm_content || "")}
            ${row("אתר מפנה", attribution.referrer)}
          </div>
          <p style="color:#9ca3af; font-size:12px; margin-top:24px;">הודעה זו נשלחה אוטומטית מאתר המרפאה.</p>
        </div>
      `,
    });

    notificationSent = !emailResponse.error;
    if (!notificationSent) console.warn("notify_contact_notification", "failed_after_save");
    } catch {
      console.warn("notify_contact_notification", "unavailable_after_save");
    }

    // A submitted phone starts the service route; the scheduler preserves opt-outs,
    // existing conversations, service hours and duplicate suppression.
    try {
    if (phone) {
      const normalizedPhone = phone.replace(/[^0-9]/g, "").replace(/^0/, "972");
      const { error: queueError } = await supabase.rpc("schedule_clinic_contact", {
        p_phone: normalizedPhone, p_name: name, p_subject: subject, p_message: message.slice(0, 2000),
      });
      if (queueError) console.warn("contact_whatsapp_schedule_unavailable", queueError.code);
    }
    } catch { console.warn("contact_whatsapp_schedule_unavailable", "unavailable_after_save"); }

    return new Response(JSON.stringify({ success: true, saved: true, lead_id: leadId, inquiry_reference: inquiryReference, notification_sent: notificationSent }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("notify-contact", "intake_failed");
    return new Response(JSON.stringify({ error: "Contact storage unavailable. Please retry." }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
