# DIF Consult — Marketing Website

**Insights. Strategy. Impact.** Data-driven solutions for smarter decisions and growth.

Static marketing site for DIF Consult (Accra, Ghana) — research solutions,
financial analysis, data collection & management, predictive analytics,
educational support, and proposal writing & project development.

Live at **[difconsult.com](https://difconsult.com)**. Developed by
[PKI Cloud Consulting](https://www.pkicloudconsulting.com/).

---

## Technology stack

| Layer | Technology | Notes |
|---|---|---|
| Frontend | Plain HTML + CSS + vanilla JavaScript | No framework, no build step |
| Fonts | Google Fonts | Plus Jakarta Sans (body/display), Inter (hero headline) |
| Icons | Font Awesome 6 (CDN) | |
| Hosting | **GitHub Pages** | Deploys automatically on push to `main` |
| DNS | **Cloudflare** | Nameservers for `difconsult.com` |
| Form backend | **Cloudflare Worker** | `worker/consultation-worker.js` |
| Transactional email | **Resend** (HTTPS API) | Sends from `info@difconsult.com` |
| Mailbox | **Namecheap Private Email** | Hosts the `info@difconsult.com` inbox |
| Anti-bot | Honeypot field + **Cloudflare Turnstile** | Turnstile enforced once its secret is set |
| Rate limiting | Cloudflare **Workers KV** (optional) | Per-IP submission cap |

## Repository structure

```
index.html                  Main page (hero, trusted-by logos, services, why us, process, contact)
research-analytics.html     Research & Analytics detail page
strategy-advisory.html      Strategy & Advisory detail page
implementation-impact.html  Implementation & Impact detail page
css/styles.css              All styling (custom CSS, no framework)
js/main.js                  Navigation, animations, consultation form submission
assets/                     Brand mark, hero video/poster, favicons, social share image
assets/clients/             Institution logos for the rolling "trusted by" strip
worker/                     Cloudflare Worker backend for the consultation form
CNAME                       Custom domain for GitHub Pages (difconsult.com)
sitemap.xml, robots.txt     SEO
favicon.ico                 Browser-tab icon (plus PNG sizes in assets/)
CONSULTATION-FORM-SETUP.md  Step-by-step backend setup walkthrough
```

## Running locally

It's a plain static site — no build step. Serve it and open the browser:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

Tip: append `?noanim` to any page URL to disable entrance animations
(useful for testing and screenshots).

---

## Hosting & deployment (GitHub Pages)

The site is served by **GitHub Pages** from the `main` branch of this repo.

- **Deploying = pushing.** Any push to `main` triggers a Pages build; changes
  are live within a minute or two. There is no CI config to maintain.
- **Custom domain:** the `CNAME` file in the repo root contains
  `difconsult.com`. GitHub Pages reads it and serves the site on that domain
  (with `www.difconsult.com` redirecting via DNS).
- **Cache busting:** `index.html` references the stylesheet as
  `css/styles.css?v=...`. When you change the CSS, bump that version string so
  returning visitors don't get a stale cached stylesheet.

## DNS (Cloudflare)

`difconsult.com` is managed in **Cloudflare DNS**. The records fall into three
groups:

### 1. Website → GitHub Pages
| Type | Name | Value | Purpose |
|---|---|---|---|
| A | `@` | `185.199.108.153` / `.109.` / `.110.` / `.111.153` | Apex domain → GitHub Pages |
| CNAME | `www` | `<github-username>.github.io` | www → GitHub Pages |

### 2. Mailbox → Namecheap Private Email
| Type | Name | Value | Purpose |
|---|---|---|---|
| MX | `@` | `mx1.privateemail.com`, `mx2.privateemail.com` | Incoming mail for `info@difconsult.com` |
| TXT | `@` | SPF including `spf.privateemail.com` | Authorises Private Email to send as the domain |

### 3. Outbound form email → Resend
| Type | Name | Value | Purpose |
|---|---|---|---|
| TXT | `resend._domainkey` | DKIM key from the Resend dashboard | Cryptographically signs Worker-sent mail |
| MX + TXT | `send` | Values from the Resend dashboard | SPF for the `send` subdomain (doesn't touch the mailbox SPF) |
| TXT | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:info@difconsult.com; fo=1` | Tells receivers to junk anything failing SPF/DKIM — anti-spoofing |

> Keep the email records **DNS-only (grey cloud)** in Cloudflare — proxying
> mail records breaks them. SPF/DKIM/DMARC are what let the form's emails
> arrive in inboxes (not spam) and stop others from spoofing
> `info@difconsult.com`. Once DMARC reports look clean, tighten
> `p=quarantine` to `p=reject`.

---

## Consultation form — how the mail flow works

The "Get a Consultation" modal (on every page) posts JSON to a **Cloudflare
Worker**; the Worker calls **Resend** to send two emails from
`info@difconsult.com`:

```
visitor fills form on difconsult.com
        │  POST (JSON)
        ▼
Cloudflare Worker  (difconsult-consultation)
        │  1. honeypot check (hidden "company" field — bots get a fake success)
        │  2. per-IP rate limit (KV, optional: 5 submissions / 10 min)
        │  3. Turnstile verification (only enforced once TURNSTILE_SECRET is set)
        │  4. field validation
        ▼
Resend API  (HTTPS, key stored as a Worker secret)
        ├── Lead email → info@difconsult.com   (Reply-To = the visitor,
        │                                       so "Reply" answers them directly)
        └── Branded auto-reply → the visitor   (Reply-To = info@difconsult.com)
```

Both emails are sent as **HTML + plain-text** (the text part improves spam
scoring and keeps webmail reply editors happy).

Why a Worker instead of sending from the site? GitHub Pages is static — there
is no server, and the Resend API key must never be exposed in browser code.
The Worker keeps the key as a server-side secret. (An earlier Google Apps
Script backend is fully superseded by this.)

### Worker configuration

| Item | Where | Status |
|---|---|---|
| `RESEND_API_KEY` | Worker secret | Required — set |
| `TURNSTILE_SECRET` | Worker secret | Optional — Turnstile is skipped until set |
| Turnstile site key | `index.html` (`data-sitekey`) | Placeholder until widget is created |
| `RATE_LIMIT` KV binding | `worker/wrangler.toml` | Optional — rate limiting skipped until bound |
| Allowed origins | `ALLOWED_ORIGINS` in the Worker | `difconsult.com` / `www.difconsult.com` |
| Form endpoint | `CONSULTATION_ENDPOINT` in `js/main.js` | The Worker's `workers.dev` URL |

### Deploying the Worker

**Important:** the Worker does *not* deploy when you push this repo. It runs
from the code deployed in Cloudflare. After editing
`worker/consultation-worker.js`, either:

- paste the file into the Worker's editor in the **Cloudflare dashboard** and
  hit Deploy, or
- from the `worker/` folder: `npx wrangler deploy`
  (first time: `npx wrangler login`, and set secrets with
  `npx wrangler secret put RESEND_API_KEY`).

Full walkthrough, including Resend domain verification, Turnstile setup and
DMARC: **[CONSULTATION-FORM-SETUP.md](CONSULTATION-FORM-SETUP.md)**.

### Costs

Everything runs on free tiers: GitHub Pages (static hosting), Cloudflare
Workers (100k requests/day), Resend (3,000 emails/month) — far beyond a
consultation form's needs. The only paid items are the domain and the
Namecheap Private Email mailbox.

---

## SEO & sharing

- `sitemap.xml` + `robots.txt` in the repo root; each page carries a canonical
  link and `ProfessionalService` JSON-LD structured data.
- Open Graph / Twitter meta tags on every page with a branded share image
  (`assets/og-image.png`), so links preview nicely on WhatsApp, LinkedIn and X.
- Favicons: root `favicon.ico` plus PNG sizes and an Apple touch icon in
  `assets/`.
