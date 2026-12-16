import { readLeadAttribution } from "../_shared/lead-attribution.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const COPY_TO_EMAIL = "shy@createit.tv";

const clean = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: { ...corsHeaders, "X-Waitlist-Attribution": "1" } });
  }

  if (req.method !== "POST") return new Response(null, { status: 405, headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const attribution = readLeadAttribution(body, "waitlist");
    const name = clean(body.name, 120);
    const phone = clean(body.phone, 40);
    const email = clean(body.email, 160);
    const clinicName = clean(body.clinicName, 120);
    const notes = clean(body.notes, 1000);
    const inquiryReference = typeof body.request_id === "string" && /^[0-9a-f-]{36}$/i.test(body.request_id)
      ? body.request_id : crypto.randomUUID();

    if (!name || !phone) {
      return new Response(JSON.stringify({ error: "Missing name or phone" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Basic abuse protection - 5 requests per phone per 10 minutes
    const { data: allowed, error: rateError } = await supabase.rpc("check_rate_limit", {
      _identifier: phone,
      _endpoint: "notify-waitlist",
      _max_requests: 5,
      _window_seconds: 600,
    });
    if (rateError) throw new Error("Waitlist storage unavailable");
    if (allowed === false) {
      return new Response(JSON.stringify({ error: "Too many requests" }), {
        status: 429,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const normalizedPhone = phone.replace(/[\s()+-]/g, "").replace(/^0(?=\d{8,9}$)/, "972");
    if (!/^9725\d{8}$/.test(normalizedPhone)) {
      return new Response(JSON.stringify({ error: "Invalid mobile number" }), {
        status: 400, headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    const { data: leadId, error: leadError } = await supabase.rpc("record_clinic_lead", {
      p_phone: phone, p_name: name, p_email: email, p_subject: "בקשה לרשימת המתנה", p_body: notes,
      p_channel: "waitlist", p_source_key: "waitlist-form:" + inquiryReference,
      p_occurred_at: new Date().toISOString(),
      p_metadata: { form_source: attribution.source, attribution, clinic_name: clinicName, request_id: inquiryReference },
    });
    if (leadError || !leadId) throw new Error("Waitlist storage unavailable");

    // Registration includes service follow-up; stored opt-outs and existing flows remain protected.
    try {
      const { error: registrationError } = await supabase.rpc("register_whatsapp_waitlist", {
        p_name: name,
        p_phone: normalizedPhone,
        p_clinic: "b53104e3-a21b-490b-bdc2-7636ce7d094c",
        p_start: true,
      });
      if (registrationError) console.warn("waitlist_schedule", "unavailable_after_save");
    } catch { console.warn("waitlist_schedule", "unavailable_after_save"); }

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

    const notificationEmail = settingsData?.value || clinicData?.email || "info@ihaveallergy.com";
    const senderName = 'ד"ר אנה ברמלי';

    const row = (label: string, value: string) =>
      value ? `<p style="margin:5px 0;color:#4b5563;"><strong>${label}:</strong> ${escapeHtml(value)}</p>` : "";

    let notificationSent = false;
    try {
    const emailResponse = await resend.emails.send({
      from: `${senderName} <info@ihaveallergy.com>`,
      to: Array.from(new Set([notificationEmail, COPY_TO_EMAIL].filter(Boolean))),
      subject: `בקשה חדשה לרשימת המתנה - ${name}`,
      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h1 style="color:#9c6b86; margin-bottom:20px;">בקשה להצטרפות לרשימת המתנה</h1>
          <div style="background-color:#f7f3f5; padding:20px; border-radius:8px;">
            ${row("שם", name)}
            ${row("טלפון", phone)}
            ${row("דוא\u201dל", email)}
            ${row("מרפאה", clinicName)}
            ${row("הערות", notes)}
            ${row("מקור מתויג", attribution.labels.utm_source || "לא מתויג")}
            ${row("ערוץ", attribution.labels.utm_medium || "")}
            ${row("קמפיין", attribution.labels.utm_campaign || "")}
            ${row("אתר מפנה", attribution.referrer)}
            ${row("מזהה פנייה", inquiryReference)}
            ${row("תאריך", new Date().toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" }))}
          </div>
          <p style="color:#9ca3af; font-size:12px; margin-top:24px;">הודעה זו נשלחה אוטומטית מאתר המרפאה.</p>
        </div>
      `,
    });

    notificationSent = !emailResponse.error;
    } catch {
      console.warn("waitlist_notification", "unavailable_after_save");
    }
    return new Response(JSON.stringify({ success: true, saved: true, lead_id: leadId, inquiry_reference: inquiryReference, notification_sent: notificationSent }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("notify-waitlist", "intake_failed");
    return new Response(JSON.stringify({ error: "Waitlist storage unavailable. Please retry." }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});

// Persist waitlist intake before sending staff notifications.
