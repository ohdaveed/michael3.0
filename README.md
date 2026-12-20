# Michael Lehr Estate Planning Website — Setup Instructions

## Overview

Static marketing site (plain HTML/CSS/JS, no framework) built with Vite. Includes schema markup, Google Analytics 4, a Jotform consultation-request form, legal pages, and an FAQ. Source pages live in `public/`; `npm run build` compiles everything into `dist/`, which is what gets deployed.

## Local development

### Prerequisites

- Node.js 22 — pinned in `.node-version` (fnm/nvm/Volta pick it up; CI and deploy read the same file). npm 10.9, the version bundled with Node 22; a newer npm can write a lockfile that `npm ci` on Node 22 rejects.

### Run locally

```bash
npm install
npm run dev
```

This serves the site at `http://localhost:5173`.

### Available scripts

- `npm run dev` / `npm run serve` — run a local development server
- `npm run build` — compile the site into `dist/` (also generates `sitemap.xml`, `robots.txt` and `llms.txt`, and copies `.htaccess`)
- `npm run check` — Prettier formatting check (site, docs and `.github/` workflows) + ESLint + htmlhint on all pages + cspell (run in CI and by the pre-push hook)
- `npm run format` — apply Prettier formatting
- `npm run audit` — builds the site, serves the production build with `vite preview` on `:4173`, runs the link check, pa11y and Lighthouse (writing `lighthouse-report.html`), then stops the server. It runs all three even if one fails and exits non-zero if any did. `npm run links:check` / `a11y:check` / `lighthouse` run one of them the same way.

## Required setup steps

### 1. Consultation requests (Jotform)

1. Visitors can't book directly. Every "Request a consultation" button links to the [Jotform](https://www.jotform.com/) form embedded on `contact.html#message`, which `js/jotform-embed.js` loads into its iframe. To point at a different form, change **all three** hard-coded URLs in `contact.html`: the `data-jotform-src` attribute, the visible "Form not loading?" link (`page=contact-link`, which sits outside `<noscript>`) and the `<noscript>` fallback (`page=contact-noscript`). Miss the middle one and the visible fallback still opens the old form. The INTAKE CONTRACT comment above the iframe names the form id as well, so update it too or the next reader is told the wrong form.
2. On submit, Jotform's Thank You redirect (set in Jotform) sends the visitor to `thank-you.html?lead=jotform`, where `js/lead-thanks.js` fires the GA4 `generate_lead` event and the Google Ads lead-form conversion event (`conversion_event_submit_lead_form`). Jotform also posts the submission to `webhook-server` (`POST /webhooks/jotform`), which relays the lead to Clio Grow. Hidden fields (`form_source`, `contract_version`, `page`) come from the embed URL's query string; the intake taxonomy is documented in `js/product-contract.json` and `docs/client-pipeline.md`.
3. Michael reviews each request in Clio Grow. He can approve it from his new-lead email, and `webhook-server` then mints a single-use Calendly scheduling link through the API and sends it; a request for the trust package alone can be approved automatically. Either way he can also send a link by hand. That booking's confirmation redirect lands on `booking-confirmed.html`.

### 2. Google Analytics 4

1. Create a GA4 property and copy the measurement ID (`G-XXXXXXXXXX`).
2. Replace `G-9PV0J0XLVC` in `public/partials/head-analytics.html` (the snippet is injected into every page at build time — one edit updates the whole site).

### 3. Schema and content

1. In `index.html`, update the JSON-LD block in `<head>`: real site URL, image URL, coordinates, and any ratings only if you can verify them.
2. Review credentials in the About section (`#about`) for accuracy (bar number, education, etc.).

### 4. Optional: video

The photo step is done: the homepage hero uses a `michael-lehr-{600,720,900,1200}.webp` srcset. Neither `.about-image-frame` nor a `.video-placeholder` block exists in any page, so adding a video means building the block first; `public/css/sections/video-intro.css` still carries styles for one.

### 5. SSL

Serve the site over HTTPS so the contact form and third-party scripts behave as expected.

### 6. Canonical domain, sitemap, and robots

Every public HTML page includes a `link rel="canonical"` and Open Graph tags that assume the live site is served at `https://www.lehr-law.com/`. `sitemap.xml` and `robots.txt` are generated at build time by the `seoFilesPlugin` in `vite.config.js`, using the same base URL (`SITE_URL`). If you use a different hostname (for example bare `lehr-law.com` without `www`), search-and-replace the base URL in all `public/*.html` files **and** update `SITE_URL` in `vite.config.js` so they stay consistent.

- `robots.txt` — allows crawlers and points to the sitemap.
- `sitemap.xml` — lists indexable pages with their real `.html` URLs, excluding the three `noindex` pages in `NOINDEX_PAGES`: `thank-you.html`, `booking-confirmed.html` and `404.html`.

## Deployment (auto-deploy to Bluehost)

Every push to `main` that touches `public/`, `vite.config.js`, `package.json`, `.node-version`, `scripts/`, or the workflow file triggers `.github/workflows/deploy.yml`, which installs dependencies, runs `npm run check`, builds the site with Vite, runs `node scripts/verify-dist.mjs --dir dist`, and uploads `dist/` to Bluehost over FTPS. Only changed files are transferred (the action keeps a state file, `.ftp-deploy-sync-state.json`, on the server to track this). Pull requests run checks via `.github/workflows/ci.yml` without deploying — but **not the same checks**: `ci.yml` adds the E2E suite and the webhook-server tests, and does not run `verify-dist.mjs`, so a green PR can still fail at the deploy's verify step.

### One-time setup

1. **Create a deploy-only FTP account in Bluehost** — cPanel → Files → FTP Accounts. Set its home **Directory** to the document root that serves `www.lehr-law.com`. On this account that is `/home2/jdpgyomy/public_html/website_83f2067c/`, **not** `public_html` itself, which holds only cPanel's PHP-handler `.htaccess` and leftovers. Scoping the account to that folder means the credentials stored in GitHub can't touch anything else on the hosting account.
2. **Add GitHub Actions secrets** — repo → Settings → Secrets and variables → Actions → New repository secret:
   - `FTP_SERVER` — the FTP hostname from cPanel (e.g. `ftp.lehr-law.com` or the `*.bluehost.com` server name)
   - `FTP_USERNAME` — the FTP account you created (e.g. `deploy@lehr-law.com`)
   - `FTP_PASSWORD` — that account's password
3. **(Only if not using a scoped account)** If you use the main cPanel login instead, add a repository **variable** `FTP_SERVER_DIR` set to the document root path (e.g. `public_html/`, trailing slash required).
4. **Test it** — repo → Actions → "Deploy to Bluehost" → Run workflow. The first run uploads everything; later runs upload only diffs.

## File structure

```text
michael3.0/
├── public/                    # Source files served by Vite
│   ├── index.html             # Home
│   ├── contact.html           # Jotform consultation-request embed
│   ├── thank-you.html         # Post-submit confirmation (noindex)
│   ├── booking-confirmed.html    # Post-booking prep step (noindex)
│   ├── 404.html                  # Served by .htaccess ErrorDocument (noindex)
│   ├── services.html, faq.html, results.html, process.html, what-to-expect.html
│   ├── estate-planning.html, living-trusts.html, probate.html, trust-administration.html
│   ├── bay-area-virtual.html
│   ├── privacy-policy.html, disclaimer.html, attorney-advertising.html
│   ├── partials/              # nav, footer, sticky CTA, GA snippet (inlined at build)
│   ├── css/                   # styles.css manifest + base/components/sections/responsive
│   ├── js/                    # main.js imports per-feature modules (nav, FAQ, quiz, …)
│   └── images/
├── vite.config.js             # Build config: HTML includes, image optimization,
│                              # .htaccess copy, sitemap/robots/llms.txt
├── webhook-server/            # Express service, deployed separately to Railway
├── scripts/                   # audit.mjs, verify-dist.mjs, hours/
├── dist/                      # Build output (deployed; not committed)
└── .github/workflows/         # ci.yml (PR checks), deploy.yml (build & FTPS upload),
                              # dolt-sync.yml, copilot-setup-steps.yml
```

## Testing checklist (before launch)

- [ ] Submit the consultation request end-to-end (Jotform embed loads, submit redirects to `thank-you.html?lead=jotform`, the lead reaches Clio Grow).
- [ ] Click every nav and footer link (including legal pages and deep links under Services).
- [ ] Mobile menu and Escape to close on marketing and legal pages; FAQ accordion on `faq.html`.
- [ ] Smooth scroll from in-page `#` links where used.
- [ ] GA receives events (optional: GA Debugger).

## References

- Jotform: <https://www.jotform.com/help/>
- Google Analytics: <https://support.google.com/analytics>
- Schema.org Attorney: <https://schema.org/Attorney>
