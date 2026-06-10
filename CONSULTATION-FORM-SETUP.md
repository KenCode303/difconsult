# Consultation Form Backend Setup (Resend + Cloudflare Worker)

The "Get a Consultation" form sends email **from `info@difconsult.com`** (your
Namecheap Private Email domain — not Gmail). When someone submits:

1. You get the lead at **info@difconsult.com** (Reply-To is set to the sender,
   so you reply straight to them).
2. The sender gets a branded **auto-reply from info@difconsult.com**.

Both emails go out through **Resend** (an HTTPS email API) called by a small
**Cloudflare Worker**, so the API key never lives in the browser.

> Why a Worker and not the site itself? The site is on GitHub Pages (static) —
> no server. And raw SMTP is blocked on most platforms. A Worker over HTTPS is
> the reliable way to send from your domain.

---

## 1. Verify `difconsult.com` in Resend (one-time)

1. Create an account at **resend.com** → **Domains → Add Domain** → `difconsult.com`.
2. It shows DNS records (DKIM `resend._domainkey`, an `MX`/`TXT` on `send`).
3. Add them in **Cloudflare → difconsult.com → DNS** (all **DNS only / grey cloud**).
   - The `send` SPF is on a subdomain, so it does **not** conflict with your
     existing email/SPF records — leave those alone.
4. Back in Resend, click **Verify** → wait for **Verified**.
5. **API Keys → Create API Key** → copy it (`re_…`). You only see it once.

## 2. Deploy the Worker

From this repo:

```bash
cd worker
npm install -g wrangler      # if you don't have it
wrangler login               # opens Cloudflare auth
wrangler secret put RESEND_API_KEY   # paste the re_… key when prompted
wrangler deploy
```

`wrangler deploy` prints the Worker URL, e.g.
`https://difconsult-consultation.<your-subdomain>.workers.dev`.

## 3. Point the form at the Worker

In **`js/main.js`**, set:

```js
const CONSULTATION_ENDPOINT = 'https://difconsult-consultation.<your-subdomain>.workers.dev';
```

(Use the exact URL from `wrangler deploy`.) Commit + push — GitHub Pages
redeploys automatically.

## 4. Test

Open `https://difconsult.com`, submit the form with your own email. You should:
- receive the lead at **info@difconsult.com**, and
- receive the **auto-reply from info@difconsult.com** at the address you entered.

---

## Notes

- **From address / branding:** edit `TO_INBOX`, `FROM`, and the email HTML at
  the top of `worker/consultation-worker.js`.
- **Spam:** a hidden honeypot field (`company`) drops bots automatically. For
  more, add Cloudflare Turnstile later.
- **Allowed origins:** the Worker only accepts requests from `difconsult.com` /
  `www.difconsult.com` (see `ALLOWED_ORIGINS`).
- **Cost:** Cloudflare Workers free tier (100k requests/day) and Resend free
  tier (3,000 emails/month) — far beyond a consultation form's needs.
- **`consultation-backend.gs.js` is now superseded** by this Worker and can be
  deleted (it used Google Apps Script, which sent via Google, not your domain).
