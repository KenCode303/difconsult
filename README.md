# DIF Consult — Marketing Website

**Insights. Strategy. Impact.** Data-driven solutions for smarter decisions and growth.

Static marketing site for DIF Consult (Accra, Ghana) — research solutions,
financial analysis, data collection & management, predictive analytics,
educational support, and proposal writing & project development.

## Structure

```
index.html                  Single-page site (hero, services, why us, process, contact)
css/styles.css              All styling (custom CSS, no framework)
js/main.js                  Navigation, animations, consultation form submission
assets/logo.svg             Brand mark (orbit/planet)
consultation-backend.gs.js  Google Apps Script backend for the consultation form
CONSULTATION-FORM-SETUP.md  Backend setup walkthrough
```

## Running locally

It's a plain static site — open `index.html` directly, or serve it:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Consultation form

The "Get a Consultation" modal collects first name, last name, email, subject
and message, and posts to a Google Apps Script web app that appends rows to a
Google Sheet. Follow [CONSULTATION-FORM-SETUP.md](CONSULTATION-FORM-SETUP.md)
to deploy the backend, then set `CONSULTATION_GOOGLE_SCRIPT_URL` in
[js/main.js](js/main.js).

## Deployment

Works on any static host (GitHub Pages, Netlify, etc.). For GitHub Pages with a
custom domain, add a `CNAME` file containing `www.difconsult.com`.
