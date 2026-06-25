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
const RATE_LIMIT_MAX = 3;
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
const ORANGE = "#e25a08";
const NAVY = "#0e1c33";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// Modern transactional shell: airy white layout, hairline rules, logo lockup,
// quiet footer. Brand colour is used only as an accent.
function renderEmail(preheader, inner) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"></head>
<body style="margin:0;padding:0;background:#f4f6fa;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f4f6fa;opacity:0;">${esc(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6fa;">
    <tr><td align="center" style="padding:34px 16px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e9edf4;border-radius:20px;overflow:hidden;font-family:${FONT};">
        <tr><td style="padding:32px 40px 20px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="vertical-align:middle;padding-right:11px;"><img src="${LOGO_URL}" width="34" height="34" alt="" style="display:block;border:0;"></td>
            <td style="vertical-align:middle;font-size:17px;font-weight:800;letter-spacing:0.3px;color:${NAVY};">DIF<span style="color:${ORANGE};">CONSULT</span></td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:0 40px;"><div style="height:1px;background:#eaeef4;font-size:0;line-height:0;">&nbsp;</div></td></tr>
        <tr><td style="padding:30px 40px 34px;">${inner}</td></tr>
        <tr><td style="padding:0 40px;"><div style="height:1px;background:#eaeef4;font-size:0;line-height:0;">&nbsp;</div></td></tr>
        <tr><td style="padding:22px 40px 30px;">
          <div style="font-size:13px;font-weight:800;letter-spacing:0.3px;color:${NAVY};">DIF<span style="color:${ORANGE};">CONSULT</span></div>
          <div style="margin-top:7px;font-size:12px;line-height:1.7;color:#8a97a8;">
            Insights &middot; Strategy &middot; Impact &nbsp;&bull;&nbsp; Accra, Ghana<br>
            <a href="https://difconsult.com" style="color:#5b6b84;text-decoration:none;">difconsult.com</a>
            &nbsp;&middot;&nbsp;
            <a href="mailto:info@difconsult.com" style="color:#5b6b84;text-decoration:none;">info@difconsult.com</a>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// --- content building blocks ---
function eyebrow(t) {
  return `<div style="font-size:12px;font-weight:800;letter-spacing:1.7px;text-transform:uppercase;color:${ORANGE};margin:0 0 13px;">${esc(t)}</div>`;
}
function headline(html) {
  return `<h1 style="margin:0 0 18px;font-size:26px;line-height:1.25;font-weight:800;letter-spacing:-0.5px;color:${NAVY};">${html}</h1>`;
}
function para(html) {
  return `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#3a4757;">${html}</p>`;
}
function quote(text) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 0;"><tr>
    <td style="padding:15px 18px;background:#f7f9fc;border-left:3px solid ${ORANGE};border-radius:0 10px 10px 0;font-size:15px;line-height:1.65;color:#3a4757;white-space:pre-wrap;">${esc(text)}</td>
  </tr></table>`;
}
function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 4px;"><tr>
    <td style="border-radius:12px;background:${ORANGE};background:linear-gradient(135deg,#f2670c,#e25a08);">
      <a href="${href}" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${label}</a>
    </td></tr></table>`;
}
const SECTION_LABEL = 'style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#8a97a8;margin:24px 0 10px;"';
function detailRow(label, valueHtml, last) {
  const b = last ? "" : "border-bottom:1px solid #eef1f6;";
  return `<tr>
    <td style="padding:11px 0;${b}font-size:13px;color:#8a97a8;width:84px;vertical-align:top;">${esc(label)}</td>
    <td style="padding:11px 0;${b}font-size:15px;color:#16233b;font-weight:600;vertical-align:top;">${valueHtml}</td>
  </tr>`;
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
      // A plain-text part accompanies the HTML: better spam scoring, and some
      // webmail reply editors fail to quote HTML-only messages.
      await sendViaResend(env.RESEND_API_KEY, {
        from: FROM,
        to: [TO_INBOX],
        reply_to: email,
        subject: `New consultation request: ${subject || "(no subject)"}`,
        text: [
          "New consultation request",
          "",
          `Name: ${fullName}`,
          `Email: ${email}`,
          `Subject: ${subject || "—"}`,
          "",
          "Message:",
          message,
          "",
          `Just hit reply — this message is set to respond to ${firstName} directly.`,
          "",
          "DIF Consult — difconsult.com",
        ].join("\n"),
        html: renderEmail(`${fullName} — ${subject || "Consultation request"}`,
          eyebrow("New consultation request") +
          headline(esc(fullName) || "New request") +
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:2px 0 0;">` +
            detailRow("Email", `<a href="mailto:${esc(email)}" style="color:${ORANGE};text-decoration:none;font-weight:600;">${esc(email)}</a>`) +
            detailRow("Subject", esc(subject) || "&mdash;", true) +
          `</table>` +
          `<div ${SECTION_LABEL}>Message</div>` +
          quote(message) +
          button(`mailto:${esc(email)}?subject=${encodeURIComponent("Re: " + (subject || "Your consultation request"))}`, `Reply to ${esc(firstName)} &rarr;`) +
          `<p style="margin:18px 0 0;font-size:14px;line-height:1.6;color:#8a97a8;">Or just hit reply &mdash; this message is set to respond to ${esc(firstName)} directly.</p>`
        ),
      });

      // 2) Branded auto-reply to the submitter, FROM info@difconsult.com
      await sendViaResend(env.RESEND_API_KEY, {
        from: FROM,
        to: [email],
        reply_to: TO_INBOX,
        subject: "Thanks for reaching out to DIF Consult",
        text: [
          `Thank you, ${firstName}.`,
          "",
          "We've received your consultation request, and a member of our team will personally review it. You can expect to hear from us within 1–3 working days.",
          "",
          `Your request: ${subject || "—"}`,
          "",
          message,
          "",
          "Need to add something? Just reply to this email — it reaches us directly.",
          "",
          "Warm regards,",
          "The DIF Consult Team",
          "difconsult.com · info@difconsult.com",
        ].join("\n"),
        html: renderEmail("We've received your request — we'll be in touch within 1–3 working days.",
          eyebrow("Request received") +
          headline(`Thank you, ${esc(firstName)}.`) +
          para(`We&rsquo;ve received your consultation request, and a member of our team will personally review it. You can expect to hear from us within <strong style="color:${NAVY};">1&ndash;3 working days</strong>.`) +
          `<div ${SECTION_LABEL}>Your request</div>` +
          `<p style="margin:0 0 10px;font-size:15px;color:${NAVY};font-weight:600;">${esc(subject) || "&mdash;"}</p>` +
          quote(message) +
          para(`<span style="display:inline-block;margin-top:22px;">Need to add something? Just reply to this email &mdash; it reaches us directly.</span>`) +
          button("https://difconsult.com", "Explore our services &rarr;") +
          `<p style="margin:24px 0 0;font-size:16px;line-height:1.65;color:#3a4757;">Warm regards,<br><strong style="color:${NAVY};">The DIF Consult Team</strong></p>`
        ),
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
