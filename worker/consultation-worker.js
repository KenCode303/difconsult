// DIF Consult — consultation form backend (Cloudflare Worker).
//
// Receives the consultation form POST from difconsult.com, then via Resend:
//   1. emails the lead to info@difconsult.com (Reply-To = the submitter, so
//      you reply straight to them), and
//   2. sends the submitter a branded auto-reply — both FROM info@difconsult.com.
//
// The Resend API key lives as a Worker secret (RESEND_API_KEY), so it never
// reaches the browser. Deploy + secret steps are in CONSULTATION-FORM-SETUP.md.

const TO_INBOX = "info@difconsult.com";
const FROM = "DIF Consult <info@difconsult.com>";
const ALLOWED_ORIGINS = ["https://difconsult.com", "https://www.difconsult.com"];

// Rate limit: max submissions per IP within the window (needs the RATE_LIMIT
// KV binding; if it's not bound, rate-limiting is simply skipped).
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_SECONDS = 600; // 10 minutes

// Verify a Cloudflare Turnstile token. Returns true if the visitor passed.
async function verifyTurnstile(secret, token, ip) {
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const out = await res.json().catch(() => ({ success: false }));
  return out.success === true;
}

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function sendViaResend(apiKey, payload) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return res.json();
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = { ...corsHeaders(origin), "Content-Type": "application/json" };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });
    }

    let data;
    try {
      data = JSON.parse(await request.text());
    } catch {
      return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400, headers });
    }

    // Spam honeypot: real users never see/fill the hidden "company" field.
    // If it's filled, silently pretend success so bots don't learn anything.
    if (data.company) {
      return new Response(JSON.stringify({ success: true }), { status: 200, headers });
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";

    // Rate limit per IP (skipped automatically if the KV binding is absent).
    if (env.RATE_LIMIT) {
      const key = `rl:${ip}`;
      const count = parseInt((await env.RATE_LIMIT.get(key)) || "0", 10);
      if (count >= RATE_LIMIT_MAX) {
        return new Response(
          JSON.stringify({ error: "Too many requests. Please try again later." }),
          { status: 429, headers }
        );
      }
      await env.RATE_LIMIT.put(key, String(count + 1), {
        expirationTtl: RATE_LIMIT_WINDOW_SECONDS,
      });
    }

    // Cloudflare Turnstile (skipped automatically if the secret isn't set yet).
    if (env.TURNSTILE_SECRET) {
      const passed = await verifyTurnstile(env.TURNSTILE_SECRET, data.turnstileToken, ip);
      if (!passed) {
        return new Response(
          JSON.stringify({ error: "Verification failed. Please try again." }),
          { status: 403, headers }
        );
      }
    }

    const firstName = String(data.firstName || "").trim();
    const lastName = String(data.lastName || "").trim();
    const email = String(data.email || "").trim();
    const subject = String(data.subject || "").trim();
    const message = String(data.message || "").trim();
    const fullName = `${firstName} ${lastName}`.trim();

    if (!firstName || !message || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return new Response(
        JSON.stringify({ error: "Please add your name, a valid email, and a message." }),
        { status: 400, headers }
      );
    }

    if (!env.RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: "Email is not configured yet." }), { status: 500, headers });
    }

    try {
      // 1) Notify DIF Consult (reply-to = the lead, so you reply to them)
      await sendViaResend(env.RESEND_API_KEY, {
        from: FROM,
        to: [TO_INBOX],
        reply_to: email,
        subject: `New consultation request: ${subject || "(no subject)"}`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111827;line-height:1.5;">
          <h2 style="margin:0 0 12px;">New consultation request</h2>
          <table style="border-collapse:collapse;font-size:14px;">
            <tr><td style="padding:4px 14px 4px 0;color:#6b7280;">Name</td><td>${esc(fullName)}</td></tr>
            <tr><td style="padding:4px 14px 4px 0;color:#6b7280;">Email</td><td>${esc(email)}</td></tr>
            <tr><td style="padding:4px 14px 4px 0;color:#6b7280;">Subject</td><td>${esc(subject) || "—"}</td></tr>
          </table>
          <p style="margin:16px 0 4px;color:#6b7280;font-size:13px;">Message</p>
          <p style="white-space:pre-wrap;background:#f6f6f6;padding:12px;border-radius:8px;margin:0;">${esc(message)}</p>
          <p style="font-size:12px;color:#888;margin-top:14px;">Reply to this email to respond to ${esc(firstName)} directly.</p>
        </div>`,
      });

      // 2) Branded auto-reply to the submitter, FROM info@difconsult.com
      await sendViaResend(env.RESEND_API_KEY, {
        from: FROM,
        to: [email],
        reply_to: TO_INBOX,
        subject: "Thanks for reaching out to DIF Consult",
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111827;line-height:1.6;">
          <h2 style="margin:0 0 12px;">Thank you, ${esc(firstName)}.</h2>
          <p>We've received your consultation request and a member of the DIF Consult team will get back to you within <strong>1&ndash;3 working days</strong>.</p>
          <p style="margin:16px 0 4px;color:#6b7280;font-size:13px;">For your records, here's what you sent:</p>
          <p style="margin:0 0 6px;"><strong>Subject:</strong> ${esc(subject) || "—"}</p>
          <p style="white-space:pre-wrap;background:#f6f6f6;padding:12px;border-radius:8px;margin:0;">${esc(message)}</p>
          <p style="margin-top:16px;">If anything is urgent, just reply to this email &mdash; it reaches us directly.</p>
          <p style="margin-top:18px;">Warm regards,<br/>The DIF Consult Team<br/>
            <a href="https://difconsult.com" style="color:#0a58ca;text-decoration:none;">difconsult.com</a></p>
        </div>`,
      });

      return new Response(JSON.stringify({ success: true }), { status: 200, headers });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: "Could not send right now. Please email info@difconsult.com." }),
        { status: 502, headers }
      );
    }
  },
};
