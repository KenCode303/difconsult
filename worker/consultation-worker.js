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

const LOGO_URL = "https://difconsult.com/assets/logo.png";

// Branded, table-based shell (inline styles for email-client compatibility).
// Navy + signal-orange palette to match difconsult.com.
function emailShell(inner) {
  return `<div style="margin:0;padding:0;background:#f7f9fc;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f9fc;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e4eaf3;border-radius:16px;overflow:hidden;font-family:'Helvetica Neue',Arial,sans-serif;">
        <tr><td style="padding:22px 32px;border-bottom:3px solid #f2670c;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="vertical-align:middle;padding-right:12px;">
              <img src="${LOGO_URL}" width="42" height="42" alt="DIF Consult" style="display:block;border:0;border-radius:8px;">
            </td>
            <td style="vertical-align:middle;">
              <div style="font-size:18px;font-weight:800;color:#0e1c33;letter-spacing:0.5px;">DIF<span style="color:#f2670c;">CONSULT</span></div>
              <div style="font-size:11px;color:#5b6b84;letter-spacing:1.5px;text-transform:uppercase;margin-top:2px;">Insights &middot; Strategy &middot; Impact</div>
            </td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:32px;color:#16233b;font-size:15px;line-height:1.65;">
          ${inner}
        </td></tr>
        <tr><td style="background:#0e1c33;padding:20px 32px;">
          <div style="color:#ffffff;font-size:13px;font-weight:700;">DIF Consult</div>
          <div style="color:#9fb0c9;font-size:12px;margin-top:5px;line-height:1.6;">
            Accra, Ghana<br>
            <a href="https://difconsult.com" style="color:#ff8a3d;text-decoration:none;">difconsult.com</a>
            &nbsp;&middot;&nbsp;
            <a href="mailto:info@difconsult.com" style="color:#ff8a3d;text-decoration:none;">info@difconsult.com</a>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</div>`;
}

// Shared styling snippets for body content.
const LABEL = 'style="margin:18px 0 6px;color:#5b6b84;font-size:12px;text-transform:uppercase;letter-spacing:0.6px;"';
const MSGBOX = 'style="white-space:pre-wrap;background:#f7f9fc;border:1px solid #e4eaf3;padding:14px 16px;border-radius:10px;margin:0;color:#16233b;"';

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
        html: emailShell(`
          <h1 style="margin:0 0 18px;font-size:21px;color:#0e1c33;font-weight:800;">New consultation request</h1>
          <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;width:100%;">
            <tr><td style="padding:5px 16px 5px 0;color:#5b6b84;white-space:nowrap;">Name</td><td style="color:#16233b;font-weight:600;">${esc(fullName)}</td></tr>
            <tr><td style="padding:5px 16px 5px 0;color:#5b6b84;white-space:nowrap;">Email</td><td><a href="mailto:${esc(email)}" style="color:#e25a08;text-decoration:none;font-weight:600;">${esc(email)}</a></td></tr>
            <tr><td style="padding:5px 16px 5px 0;color:#5b6b84;white-space:nowrap;">Subject</td><td style="color:#16233b;font-weight:600;">${esc(subject) || "&mdash;"}</td></tr>
          </table>
          <p ${LABEL}>Message</p>
          <p ${MSGBOX}>${esc(message)}</p>
          <p style="font-size:13px;color:#5b6b84;margin:20px 0 0;">Just hit <strong>Reply</strong> to respond to ${esc(firstName)} directly.</p>
        `),
      });

      // 2) Branded auto-reply to the submitter, FROM info@difconsult.com
      await sendViaResend(env.RESEND_API_KEY, {
        from: FROM,
        to: [email],
        reply_to: TO_INBOX,
        subject: "Thanks for reaching out to DIF Consult",
        html: emailShell(`
          <h1 style="margin:0 0 16px;font-size:22px;color:#0e1c33;font-weight:800;">Thank you, ${esc(firstName)}.</h1>
          <p style="margin:0 0 16px;">We&rsquo;ve received your consultation request, and a member of the DIF Consult team will get back to you within <strong style="color:#0e1c33;">1&ndash;3 working days</strong>.</p>
          <p ${LABEL}>For your records</p>
          <p style="margin:0 0 10px;"><strong style="color:#0e1c33;">Subject:</strong> ${esc(subject) || "&mdash;"}</p>
          <p ${MSGBOX}>${esc(message)}</p>
          <p style="margin:24px 0 0;">If anything is urgent, just reply to this email &mdash; it reaches us directly.</p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 4px;"><tr>
            <td style="background:#f2670c;border-radius:12px;">
              <a href="https://difconsult.com" style="display:inline-block;padding:12px 26px;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">Explore our services &rarr;</a>
            </td>
          </tr></table>
          <p style="margin:22px 0 0;color:#16233b;">Warm regards,<br><strong style="color:#0e1c33;">The DIF Consult Team</strong></p>
        `),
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
