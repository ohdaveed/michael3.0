# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Two independently deployed pieces live in this repo:

1. **The marketing site** — a static site for Michael Lehr Estate Planning (San Francisco). Plain HTML/CSS/JS compiled with Vite, no JS framework. Source lives under `public/`; `npm run build` compiles to `dist/`, which is uploaded to Bluehost over FTPS by GitHub Actions.
2. **`webhook-server/`** — a small Express service (its own `package.json`, `engines.node` `22.x` to match CI; pino 10 needs at least 20) that receives Jotform consultation requests (`/webhooks/jotform`) and questionnaire receipts (`/webhooks/jotform-intake`), Website Assistant chat leads (`/api/chat-lead`), Calendly booking events, and Microsoft Graph change notifications for the SharePoint "Client Pipeline" list, and Clio Manage webhooks (`/webhooks/clio`, payment status onto the pipeline; off until the `CLIO_*` variables are set), serves the one-click booking-approval pages at `/approve/:itemId`, and serves the Basic Auth fee agreement form at `/fee-agreement` (off unless its login is set). `/webhooks/tally` is retired and answers `410 Gone` with no side effects — both Tally forms are decommissioned. It is **not** part of the Vite build and does not ship with the site; it is deployed separately to Railway. See `webhook-server/README.md` for endpoints, env vars, and deploy steps.

**There is no TypeScript in this repo — write plain JavaScript.** Site modules under `public/js/` are ESM; `webhook-server/` is CommonJS (`require` / `module.exports`). Match the file you are editing.

They share a product taxonomy, but **not** a file: `public/js/product-contract.json` and `webhook-server/product-contract.json` are two byte-identical copies that must be edited together. The duplication is deliberate — Railway's root directory is `webhook-server/`, so the service cannot read anything above it. See [Cross-file contracts](#cross-file-contracts).

## Commands

See `package.json` for the full script list. The non-obvious ones:

- **`npm run check`** = `format:check` + `lint` (ESLint) + `html:check` + `spell:check` (cspell over `public/**/*.{html,js,json}`; real terms go in `words` in `cspell.json`). This is the static gate only; `.husky/pre-push` runs more than `check` (see Git hooks below), and CI also runs `scripts/verify-dist.test.mjs` and `npm run test:e2e`. For the full CI-equivalent sequence run `npm run check && npm run build && node --test scripts/verify-dist.test.mjs && node scripts/verify-dist.mjs --dir dist && npm run test:e2e`, plus the webhook-server tests below.
- **Changing dependencies:** use npm 10, which CI gets with Node 22 (`.node-version`): `npm exec --package=npm@10 -- npm install <pkg>`. npm 11 (Node 24) writes a lock file that drops `lighthouse`'s nested `proxy-agent` tree, and `npm ci` then fails in CI. Before pushing, check that `npm exec --package=npm@10 -- npm ci --dry-run` passes.
- **`npm run test:e2e`** starts its own dev server — `playwright.config.js` has a `webServer` block (`reuseExistingServer: !process.env.CI`), so you do _not_ need `npm run dev` running first.
- **`npm run audit`** builds, serves `dist/` with `vite preview` on `:4173` (wrapped by `start-server-and-test`, which stops it afterwards), and runs `scripts/audit.mjs`: linkinator, pa11y, then Lighthouse, continuing past a failure and exiting non-zero if any failed. `links:check`, `a11y:check` and `lighthouse` do the same for one audit; the bare tools are the `*:run` scripts, which expect `npm run preview` to be up already. Audits target the production build because the dev server serves unbundled modules. pa11y reads `pa11y.json` (`--no-sandbox`, plus `--force-prefers-reduced-motion` for the same `scroll-reveal.js` reason as the axe spec below).
- **`webhook-server/` tests** run from that directory: `cd webhook-server && npm ci && npm test` (`node --test lib/*.test.js server.test.js`). There is no root `test` script at all, so `npm test` at the repo root errors rather than running a narrower suite.

Git hooks (husky, installed via the `prepare` script):

- `.husky/pre-commit` → `npx lint-staged` (Prettier on all staged files, htmlhint on staged `public/*.html` and `public/partials/*.html`, and ESLint with `--max-warnings=0` on staged `{public/js,tests}/**/*.js` and `{vite,playwright}.config.js`).
- `.husky/pre-push` → prepends non-login `PATH` (`~/.local/bin`, `~/.bun/bin`, fnm default alias), buffers `stdin` to run `ggshield secret scan pre-push --no-fail-on-server-error` when `ggshield` is installed, then runs `npm run check && npm run build && node scripts/verify-dist.mjs --dir dist`, verifies `public/js/product-contract.json` and `webhook-server/product-contract.json` are byte-identical, and runs `webhook-server` `npm test` whenever `webhook-server/` or `public/js/product-contract.json` changed against `origin/main`.

Commits follow conventional commits, using the full set of types the history uses (`feat`, `fix`, `docs`, `test`, `chore`, `ci`, `style`, `refactor`, `perf`) rather than defaulting to `feat`. Explain _why_ in the body when it is not self-evident.

Prettier and htmlhint run on defaults plus the CLI flags in `package.json`. ESLint is configured in `eslint.config.mjs` (flat config; `.mjs` because the root `package.json` has no `"type": "module"`, so `export default` in a `.js` file would be parsed as CommonJS). It covers `public/js/`, `tests/e2e/`, the two root config files, and `webhook-server/` (as CommonJS, with `no-console` as an error outside `webhook-server/scripts/`). `no-var` is deliberately off — four modules predate the ESM split. Partials are linted with a reduced htmlhint rule set because they are HTML fragments, not documents.

## Build pipeline (`vite.config.js`)

`root: "public"`, `build.outDir: "../dist"`, `emptyOutDir: true`. Seven plugins run in order:

1. **`htmlIncludePlugin`** — replaces `<!--#include:partials/foo.html?KEY=value-->` with the partial's contents, substituting `{{KEY}}` from the query string, then the `GLOBAL_TOKENS` (`{{REPLY_TIME}}`, `{{CONSULT_MINUTES}}` and the price tokens), then stripping any leftover `{{TOKEN}}` to `""`. Runs in dev _and_ build, so what you see at `localhost:5173` is what ships.
   `notFoundLinksPlugin` runs right after it and rewrites every relative `href`/`src` in `404.html` to root-absolute, because Apache serves that page at whatever path missed (`/a/b/missing`), where the partials' relative links would resolve under `/a/b/`.
2. **`staticImagesPlugin`** — copies the files in `STATIC_IMAGES` straight into `dist/images/` under their original names. Vite rewrites image paths it can see in a tag attribute, emitting them hashed into `dist/assets/`; it cannot see a reference inside a partial, a JSON-LD string literal, or an absolute `og:image`/`twitter:image` URL, so nothing is emitted at `/images/<name>` for those. **The rule is about the reference, not the image: if an image is referenced anywhere by a path Vite does not rewrite, it needs a `STATIC_IMAGES` entry or that URL 404s in production.**

   Being used in a normal tag attribute somewhere else does not exempt it: such an image gets both outputs, a hashed `dist/assets/<name>-<hash>` for the tag and `dist/images/<name>` for the absolute URL. `michael-lehr.webp` is referenced only by the homepage JSON-LD `image` fields (`https://www.lehr-law.com/images/michael-lehr.webp`); the hero `<img>` uses the `michael-lehr-<width>.webp` set, whose 1200 px file is also its fallback `src` so the 3:4 aspect matches. Drop it from `STATIC_IMAGES` and the page still renders while the schema image breaks. Every page's `og:image`/`twitter:image` points at `og-card.jpg` (a 1200×630 share card), which is referenced only by absolute URL and so exists in `dist/` solely because of its `STATIC_IMAGES` entry.

3. **`htaccessPlugin`** — copies `public/.htaccess` into `dist/`, which is why every deploy ships it (see the `.htaccess` note below).
4. **`previewGatePlugin`** — after the bundle is written, moves the private pages into `dist/_preview/` and adds the sign-in PHP (see the private pages note below).
5. **`ViteImageOptimizer`** — quality 80 for png/jpeg/webp, `multipass` for SVG.
6. **`seoFilesPlugin`** — generates `sitemap.xml`, `robots.txt`, and `llms.txt` into the build output.
   - Sitemap URLs keep their `.html` extension because Bluehost serves the pages only at those paths (no rewrites) and each page's canonical tag uses them. This is why `vite-plugin-sitemap` was replaced — it strips the extension, producing 404s that contradict the canonical tags.
   - `robots.txt` allows everything, but not by relying on `User-agent: *` to cover AI crawlers: `AI_CRAWLERS` in `vite.config.js` names ten of them (OAI-SearchBot, ChatGPT-User, GPTBot, Claude-SearchBot, Claude-User, ClaudeBot, PerplexityBot, Google-Extended, Applebot-Extended, CCBot) and emits their group before the `User-agent: *` block. `llms.txt` (per [llmstxt.org](https://llmstxt.org)) gives those agents a curated Markdown summary; per-page entries are pulled from each built page's own `<title>` and `<meta name="description">` so they can't drift. Ordering comes from `LLMS_PAGE_ORDER` / `LLMS_OPTIONAL_PAGES`; a page in neither array is still appended automatically rather than silently dropped.
   - `thank-you.html`, `booking-confirmed.html`, `404.html` and `advance-health-care-directive.html` are excluded from both `sitemap.xml` and `llms.txt` (all are `noindex`; the list is `NOINDEX_PAGES` in `vite.config.js`, mirrored by the same-named list in `scripts/verify-dist.mjs`). The last is a private page behind the preview sign-in (next item) until Michael approves it. Making it public is the checklist in PR #254.
   - **Private pages: the sign-in at `/preview/`.** `advance-health-care-directive.html` and every **`preview-*.html`** (login-protected drafts of public pages, such as the privacy policy, terms, About, homepage and pricing changes, for Michael to review on the live host) sit behind a PHP sign-in form, not a browser login popup. `previewGatePlugin` in `vite.config.js` runs after the rest of the build. It moves each private page (`PRIVATE_PAGES`) into `dist/_preview/`, which has its own `Require all denied` `.htaccess`. It copies `public/preview-lib.php` there as `lib.php`, and copies `public/preview-login.php` and `public/preview-gate.php` to the root. `public/.htaccess` refuses `/_preview/` with a `[F]` rewrite as a second lock, maps `/preview/` to the form, and rewrites each private page's public URL to the gate. The gate serves the file to a signed-in session; anyone else is sent to the form. Once signed in, `/preview/` lists every private page with the note from its `.preview-banner`, read from the files, so a new preview is listed with no edit. The password is the bcrypt file `/home2/jdpgyomy/.htpasswds/ahcd-preview` (outside the document root, made by hand). The login is the 1Password item "lehr-law.com page preview (Basic Auth)". `verify-dist.mjs` fails the build if a private page is built at the root, the deny file or a PHP file is missing, or a rewrite is missing (`GATED_PAGES`, `checkPrivatePreviews`), and it checks each private page's links from its public URL. In dev and under `vite preview` (CI's E2E server and the audits), Vite serves them at their public URLs with no sign-in. Delete a `preview-*.html` once its change ships to the public page or is dropped; the draft PRs (#180, #193, #248, #259) stay the way the changes reach the public pages. Making the guide public is the checklist in PR #254, with its name taken out of `PRIVATE_PAGES`, `GATED_PAGES` and the `.htaccess` rewrite in place of removing a `<Files>` block.

### Adding a page

Follow `.claude/skills/add-page/SKILL.md` (`/add-page`) for the full end-to-end checklist (partials, `seo-schema-check`, `lehr-law-copy-qa`, E2E coverage, and `verify-dist`). At minimum, two files are required — `public/<name>.html` and `vite.config.js`:

1. Create `public/<name>.html` with the four includes (`head-analytics`, `nav.html?NAV_CLASS_ATTR=…`, `sticky-cta`, `footer`; drop `sticky-cta` on a page whose main content is a form or a post-submit step), a `<link rel="canonical">`, and OG tags on `SITE_URL`.
2. Register it in `build.rollupOptions.input` in `vite.config.js`. **This is the one that fails quietly — a page not listed there is never built**, even though it works fine in dev.

Then two further `vite.config.js` edits, neither of which is required and which apply in different cases:

- **Optional:** add it to `LLMS_PAGE_ORDER` or `LLMS_OPTIONAL_PAGES` to place it in `llms.txt`. Skipping this only affects ordering — an unlisted page is still appended.
- **Only if the page is `noindex`:** add it to `NOINDEX_PAGES` in `vite.config.js` alongside `thank-you.html`.

## Site source conventions (`public/`)

- **`partials/`** — `nav.html`, `footer.html`, `sticky-cta.html`, `head-analytics.html`. Inlined at build time. Every page includes all four except `contact.html`, `thank-you.html`, `booking-confirmed.html` and `404.html`, which leave out `sticky-cta` because the consultation request is already their main content (or, on `thank-you.html` and `booking-confirmed.html`, already done), the floating pill would cover the contact form, or (on `404.html`) the page is only a way back into the site. `head-analytics.html` also adds the `js` class to `<html>` before first paint; `css/base/animations.css` hides `.animate` only under `html.js`, so content stays visible when scripts fail.
- **`css/styles.css`** is a pure `@import` manifest (50 imports, one per partial) over `css/{base,components,sections,responsive}/`. The import order encodes the cascade from the original single-file stylesheet — append within the right group rather than reordering.
- **`js/main.js`** is an import-only aggregator; its order mirrors the original single-file execution order. Four modules are deliberately not imported there:
  - `js/hooks.js` — shared `useScroll`, `useIntersectionObserver`, `useAccordion`, imported by the feature modules. Reuse these instead of adding fresh scroll/observer listeners.
  - `js/reply-time.js` — the single source of truth for the reply-time promise ("two business days"), imported directly by `vite.config.js` and referenced in HTML as `{{REPLY_TIME}}`.
  - `js/consultation.js` — consultation length and meeting options (`{{CONSULT_MINUTES}}`, `{{MEETING_OPTIONS}}`), imported by `vite.config.js` and `onboarding-tour.js`.
  - `js/pricing.js` — the trust package's "starting at" price (`{{TRUST_PACKAGE_PRICE}}`), imported by `vite.config.js` and `probate-calculator.js`.
- **`js/analytics.js`** — GA4 custom events. Its header states the rule: send codes and locations only, never names, email addresses, phone numbers, message content, or booking/matter IDs. Keep new events to that standard. Modules that send their own events use its exported `sendEvent()`: `quiz.js`, `lead-thanks.js` (the `generate_lead` event on `thank-you.html?lead=jotform`), `web-vitals.js` (LCP/INP/CLS from real visitors) and `error-reporting.js` (`js_error`, imported first in `main.js` so it is listening before anything else runs; it scrubs email- and number-shaped text and drops cross-origin errors).
- **GA4 measurement ID** lives only in `public/partials/head-analytics.html` (both the `gtag/js` src and the `gtag('config', ...)` call) — not read from env. One edit updates every page.
- **`public/.htaccess`** holds the HTTPS + `www` 301 redirect, the `/index.html` → `/` 301 (matched on `THE_REQUEST` so `DirectoryIndex` cannot loop it), `ErrorDocument 404 /404.html`, HSTS (one year, no `includeSubDomains`)/nosniff/frame/referrer/Permissions-Policy headers, and cache-control rules. `htaccessPlugin` in `vite.config.js` copies it into `dist/`, so **every deploy uploads it** and editing it changes the live site on the next deploy. A broken directive returns 500 for the whole site, so check `curl -sI` against the live URL after any change. Until 2026-12-03 it was never shipped and the live site ran without any of these rules.
- **Live document root:** `/home2/jdpgyomy/public_html/website_83f2067c/` on Bluehost (the deploy FTP account's home; `FTP_SERVER_DIR` is unset). `public_html/` itself only holds cPanel's PHP-handler `.htaccess` and leftovers, not the site.
- **`images/`** — before committing any new or updated file under `public/images/`, run `.claude/skills/image-asset-optimize/SKILL.md` (`/image-asset-optimize`).

## Testing

- **`tests/e2e/`** — 24 Playwright specs (about-section, accessibility, advance-health-care-directive, analytics, consultation-wording, faq, fixtures, flow, funding-checklist, homepage-polish, inner-pages-polish, monitoring, navigation, onboarding-tour, page-flow, prep-questionnaire, preview-pages, pricing-consistency, probate-calculator, quiz, send-a-message, services-links, site-facts-consistency, sticky-cta) plus `tests/e2e/fixtures.js` helpers and `fixtures.spec.js`. There is no `fixtures/` directory. One `chromium` project, `baseURL http://localhost:5173`, trace on first retry, screenshots on failure. Under CI: `forbidOnly`, 2 retries, 2 workers.
  - `accessibility.spec.js` runs axe-core over all 19 public pages plus every `preview-*.html` with **no rules disabled**. It emulates `reducedMotion` in a `beforeEach`, which is load-bearing for coverage rather than just stability: `js/scroll-reveal.js` holds every `.animate` element at `opacity: 0` until it scrolls into view, and axe skips invisible elements, so without it most of each page below the fold is never scanned and whatever is mid-fade is sampled at a blended colour that never settles. It must be `page.emulateMedia()` — `test.use({ reducedMotion })` leaves the media query matching `no-preference` under Playwright 1.61.1, silently scanning far less than it appears to. A guard test asserts the emulation actually took hold, because the failure mode is a shrunken scan that still reports green.
- **`webhook-server/`** — Node's built-in test runner. Each module is colocated with its tests: `lib/<name>.js` + `lib/<name>.test.js` (38 of them: approval-pages, approval-token, booking-approval, booking-invite, calendly-api, calendly-webhooks, client-folders, client-nudges, clio-api, clio-grow, clio-oauth, clio-payment-sync, clio-webhooks, daily-digest, decline-email, drive-files, env-urls, fee-agreement, fee-agreement-page, graph-client, html, intake-invite, intake-receipt, intake-token, jotform, lead-ack, lead-decline, logger, mailer, pipeline-activity, pipeline-item-lock, pipeline-sync, product-contract, public-base-url, schemas, sharepoint, stage-engine, subscriptions), plus `server.test.js`. Follow that colocation when adding a module.
- **Site-wide a11y & performance audits** — use `.claude/skills/a11y-audit/SKILL.md` (`/a11y-audit`) for `pa11y` triage (`npm run a11y:check`) and `.claude/skills/lighthouse-perf-audit/SKILL.md` (`/lighthouse-perf-audit`) for Lighthouse runs against `dist/` (`npm run lighthouse`).

## CI/CD (`.github/workflows/`)

- **`ci.yml`** — on pull requests, plus `workflow_dispatch`. Job `check`: `npm ci` → `npm run check` → `npm run build` → `node --test scripts/verify-dist.test.mjs && node scripts/verify-dist.mjs --dir dist` → install chromium → `npm run test:e2e` (uploads `playwright-report/` as an artifact when the E2E step itself fails). Job `webhook-server`: `npm ci && npm test` inside `webhook-server/`. Both jobs take their Node version from `.node-version` (as do `deploy.yml` and `copilot-setup-steps.yml`) and carry a `timeout-minutes`; a `concurrency` group cancels superseded runs on the same PR. No deploy.
- **`deploy.yml`** — "Deploy to Bluehost". Runs on pushes to `main` that touch `public/**`, `vite.config.js`, `package.json`, `.node-version`, `scripts/**`, or the workflow file itself, plus `workflow_dispatch`. Installs deps, runs `npm run check`, builds, runs `node scripts/verify-dist.mjs --dir dist`, then uploads `dist/` via `SamKirkland/FTP-Deploy-Action` over FTPS using an FTP-diff state file (`.ftp-deploy-sync-state.json`) kept server-side. Requires the `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD` secrets (and optionally an `FTP_SERVER_DIR` repo variable if the FTP account's home directory isn't already the document root). If the optional `DEPLOY_WEBHOOK_URL` secret is set, success and failure each POST a JSON status payload to it. If a deploy fails or live changes on `lehr-law.com` look stale, follow `.claude/skills/ftp-deploy-troubleshoot/SKILL.md` (`/ftp-deploy-troubleshoot`).
- **`dolt-sync.yml`** — on pushes to `main`. Mirrors the commit log into DoltHub and appends it to a Google Sheet devlog via `.github/scripts/`. Independent of the site build.
- **`copilot-setup-steps.yml`** — dependency preinstall for GitHub Copilot agents.
- **`.github/dependabot.yml`** (beside `workflows/`, not in it) — weekly npm updates for both `package.json` files, plus the Actions workflows.

## webhook-server conventions

Before committing or opening a PR that touches `webhook-server/` or `product-contract.json`, run `.claude/skills/webhook-check/SKILL.md` (`/webhook-check`).

- **Validation** — inbound Tally / Calendly / Graph payloads are parsed by the zod schemas in `lib/schemas.js`, which return `{ ok, data }` or `{ ok, error }` rather than throwing. Add fields there, not as inline checks in the handler. The schemas stay permissive about keys the handlers do not read: Tally and Calendly add fields on their own schedule, and rejecting an unrecognised one would break the integration.
- **Logging** — `lib/logger.js` exports a pino instance; handlers use `logger.child({ scope })` in place of the old `[tally]`-style prefixes. Its `redact` list is a privacy control, not formatting: client names, emails, phones, message bodies, and email subjects (which are built from the lead's name) must be logged under one of those key names so they are censored. Do not add `console.*` to the service; the exceptions are the operator-facing CLIs in `scripts/` (`send-lead-ack.js`, `calendly-webhook.js`).

  **Never interpolate contact details into a log message string.** The redactor only sees structured keys, so anything embedded in the text sails straight through. This is why `syncPipelineSafely` takes the lead's email as a separate argument from its context label — the label is logged, the email is redacted, and the alert email to Michael still names the client.

- **HTML email** — everything interpolated into an email template is untrusted webhook input. Escape it with `escapeHtml` from `lib/html.js`, including values that land in an attribute (the `mailto:` href).
- **Graph calls** — `graphFetch` retries 429/503/504 honouring `Retry-After` with a capped exponential fallback, and attaches `err.status`. Branch on the status code rather than pattern-matching an error message.
- **Body parsing** — `express.json({ limit: "100kb", verify })` captures `req.rawBody` as a string for the Calendly HMAC. Keep it a string if that middleware is ever touched. Malformed JSON returns an explicit 400. `/webhooks/jotform` instead parses `multipart/form-data` with a route-level `express.raw({ limit: "100kb" })` and reuses the same JSON body-error handler (`rejectBadBody`). `/webhooks/jotform-intake` does the same with a `1mb` limit.
- **Rate limiting** — `webhookLimiter` on `/webhooks`, `/approve`, `/decline` and (in Clio setup mode only) `/oauth/clio`, and a separate `chatLimiter` on `/api/chat-lead`. The health check at `/` must stay unlimited; Railway probes it continuously.

## Cross-file contracts

Things that break silently if only one side is changed:

- **Product taxonomy** — `public/js/product-contract.json` and `webhook-server/product-contract.json` are byte-identical and must stay so. The codes are stable keys that must never change meaning; the labels must match the **Jotform** forms exactly (the SharePoint `DesiredProductCode`/`DesiredProductLabel` columns are single-line text and store whatever the webhook writes) — `public/js/jotform-embed.js` passes a label through as `services=`, and `webhook-server/lib/jotform.js` maps it back to a code. No Tally module reads the contract. Any change requires bumping `contract_version` and updating `docs/client-pipeline.md` §3.
- **Canonical hostname** — canonical URLs, Open Graph tags, and JSON-LD in every page's `<head>` assume `https://www.lehr-law.com/`. If the deployed hostname changes, search-and-replace across every `public/*.html` **and** update `SITE_URL` in `vite.config.js` (which stamps `sitemap.xml`/`robots.txt`/`llms.txt`) — they must stay consistent with each other. Run `.claude/skills/seo-schema-check/SKILL.md` (`/seo-schema-check`) after any hostname, canonical, OG, or JSON-LD change.
- **Consultation requests** — the site has no self-booking. Every consultation CTA (`data-cta="request-consult"`, GA4 `request_consult_click`) links to the Jotform form at `contact.html#message`; Michael reviews each request and emails accepted clients a scheduling link from Clio Grow. **Never add a Calendly or other booking link to a page** — and `calendly` currently appears nowhere under `public/`. The service is a different matter: it mints a single-use Calendly link through the API on approval (`lib/calendly-api.js`, `lib/booking-approval.js`) and `buildLeadAckEmail({ firstName, bookingUrl })` renders a "Choose a consultation time" button when a `bookingUrl` is passed. The **default** acknowledgment passes none, so it carries no booking link; the auto-approval path does. The whole approval feature is gated on `CALENDLY_API_TOKEN`, `CALENDLY_EVENT_TYPE_URI`, `APPROVAL_SIGNING_SECRET` and `PUBLIC_BASE_URL`.
- **Reply time** — `public/js/reply-time.js` only; surfaced in HTML via `{{REPLY_TIME}}`. **Never write the reply time into a page.** `webhook-server/lib/lead-ack.js` keeps its own `REPLY_TIME` (Railway cannot read above `webhook-server/`), and `lead-ack.test.js` fails if the two differ. Any reply-time wording in the Jotform request form, and in `docs/jotform-ai-agent.md`, is edited by hand.
- **Post-booking page** — `booking-confirmed.html` (`noindex`) is where Calendly's "redirect after booking" for the event type should point; that setting lives in Calendly, by hand. With "Pass event details to your redirect page" on, Calendly appends `invitee_email`, `event_start_time` and the invitee's name, which `js/prep-questionnaire.js` maps onto the optional Jotform questionnaire link (`form.jotform.com/263420162488053`) under the Jotform field names in its `PREFILL` map (rebuilding a field in the Jotform builder renames it, so update the map), and then removes from the address bar. Calendly's redirect-variable list marks the name keys "when applicable": an event type that collects a single name field sends `invitee_full_name`, one that collects first and last sends `invitee_first_name`/`invitee_last_name`, and the module joins those halves into the form's one full-name field. `partials/head-analytics.html` strips those keys from the URL GA sees, so invitee details never reach analytics; keep that if either file is touched. Two pieces of copy outside the repo repeat site facts by hand: the Jotform intro says "45 minutes", and the Calendly event description says "45-minute consultation … by phone, Microsoft Teams, or Zoom" with no in-person option. Neither follows `CONSULT_MINUTES` or `MEETING_OPTIONS`, and `site-facts-consistency.spec.js` cannot see them, so edit both by hand when those change. (The description's "two minutes" is the questionnaire's own length and does not depend on either.)
- **Contact form** — `contact.html` embeds a Jotform form (`form.jotform.com/261987912769074`) inline via `js/jotform-embed.js`, which sets the iframe `src` (adding `services=<label>` for a `?service=<code>` in the page URL) and resizes it from Jotform's `setHeight` messages. On submit, Jotform's Thank You redirect, set in Jotform by hand, sends the whole window to `thank-you.html?lead=jotform` (`noindex`, excluded from the sitemap); `js/lead-thanks.js` fires the GA4 `generate_lead` event there and strips `lead` from the URL. Hidden fields (`form_source`, `contract_version`, `page`) come from the embed URL's query string.

## Docs map

- `docs/client-pipeline.md` — the Microsoft 365 Client Pipeline build specification. Source of truth for the product contract, SharePoint list structure, Flows A–G, engagement gates, and the open decisions for Michael. Read the relevant section before touching webhook-server pipeline logic.
- `docs/webhooks.md` — external webhook and CI/CD notification setup: deploy notifications, the two Jotform routes, the retired Tally → Relay.app/Zapier/Clio wiring, Slack.
- `docs/railway-webhook-server.md` — a dated snapshot of how `webhook-server` is hosted on Railway: project, service, root directory, domain and variable names.
- `docs/sharepoint-agent-access-setup.md` — admin steps for the coding agent's own `Sites.Selected` identity on the Lehr Law Practice site (the whole site, including the `Clients` library, not only the Client Pipeline list), with a certificate in Doppler project `lehr-law-agent`. Set up 2026-12-09.
- `docs/jotform-questionnaire-setup.md` — the by-hand Jotform builder steps for the intake questionnaire and the encrypted SSN form, including the receipt webhook's setup. `docs/intake-form-handoff.md` is its superseded predecessor, kept for history.
- `docs/fee-agreement-template.md` — the tags Michael's fee agreement templates (kept in SharePoint, not here) can use for the `Fee Agreement Draft` stage and the `/fee-agreement` form.
- `docs/jotform-ai-agent.md` — the unbuilt Jotform AI agent: knowledge base, instructions, test checklist.
- `docs/jotform-integrations-review.md` — which Jotform integrations are worth using, judged against the as-built pipeline.
- `docs/agents/` — conventions for every agent: `issue-tracker.md`, `triage-labels.md`, `domain.md`.
- `docs/michael-email-copy-review.md`, `docs/michael-estate-administration-questionnaire-draft.md`, `docs/michael-ai-agent-conflict-fit-proposal.md`, `docs/page-drafts/` — drafts and reviews awaiting Michael, not statements about the code.
- `docs/superpowers/plans/` and `docs/superpowers/specs/` — dated design and implementation docs for larger efforts. Check for an existing one before designing new webhook-server work.
- `docs/audit/` and `docs/audits/` (two separate directories), plus `docs/hours/` (+ `scripts/hours/calculate_hours.py`) — past site audits and billable-hours reporting. All dated records.
- `README.md` — human-facing setup: local dev, Jotform request form/GA4 configuration, Bluehost FTP one-time setup, launch checklist.

## Design system

Read `DESIGN.md` before changing any UI, CSS, or layout. It documents the site's actual color tokens, typography scale, spacing/shape rules, components, breakpoints, and open style inconsistencies.

## Content/copy QA

For any content or copy edits to the marketing/legal pages, the `lehr-law-copy-qa` skill (`.claude/skills/lehr-law-copy-qa/SKILL.md`) defines this site's voice/tone rules, attorney-advertising constraints, and a review checklist (placeholders, link validity, cross-page consistency of phone/address/price/hours, HTML entity escaping). Read it before editing visible copy — it documents things like: don't add testimonials or `aggregateRating` schema without substantiation, keep results-page case studies anonymized, and get lawyer approval before substantive edits to the privacy/disclaimer/attorney-advertising trio.

## Working alongside other agents

**Every agent must check, when it starts, whether another agent is working in the same repo. If one is, it works in a new worktree.** Several Claude sessions often run against this checkout at once. A `git checkout` or `git stash` in one of them carries along or hides the other's uncommitted edits, and a push from a shared branch publishes the other's commits. Run these checks at the start of the session and again just before the first edit:

- `git status --short`: uncommitted changes you didn't make mean another agent is mid-task in this folder.
- `git reflog -5 --date=iso`: a checkout, commit, reset or stash from the last few hours that you didn't make means the same.
- `git worktree list`: other worktrees are work already in flight. Never edit inside one you didn't create.

If any check shows another agent, don't switch branches, stash, commit, reset or discard anything in that folder. Create your own worktree from `main` and do all your work there:

```bash
git fetch origin
git worktree add ../michael3.0-<topic> -b <type>/<topic> origin/main
ln -s "$PWD/node_modules" ../michael3.0-<topic>/node_modules
(cd ../michael3.0-<topic> && npx --no-install husky)
```

`npx --no-install husky` populates `.husky/_` inside the worktree (`.husky/_` is gitignored, so without it `pre-commit` and `pre-push` are silently skipped in linked worktrees). Both `node_modules` and `.husky/_` stay out of git; never commit `node_modules`, and remove `node_modules` and `.husky/_` before `git worktree remove`. Vite allows one dev server per project, so stop any `npm run dev` you started in a worktree before running `npm run test:e2e` there, or Playwright's `webServer` fails to start.

**Keep PRs few and whole.** Default to one PR per working session or theme: a copy pass across several pages is one PR, even if it answers several critiques. Split work into its own PR only when part of it:

- needs someone else's approval, such as Michael for statements of law or the privacy/disclaimer/attorney-advertising trio;
- has a different blast radius: `webhook-server/` deploys to Railway, and a broken `.htaccess` takes the whole site down;
- is blocked on something outside the repo.

Never stack one PR on another. If new work depends on an open PR, commit it to that PR's branch.

**Before pushing or opening a PR**, run `.claude/skills/pre-pr/SKILL.md` (`/pre-pr`) to execute the diff-scoped verification suite (`npm run check`, Vite build + `verify-dist`, Playwright E2E, `webhook-server` tests, and `antislop` checks as applicable).

**Always clean up after a PR merges** using `.claude/skills/pr-cleanup/SKILL.md` (`/pr-cleanup`). Switch to `main`, `git pull --ff-only`, and `git fetch --prune`. Then delete the PR's local branch with `git branch -D`: PRs are squash-merged, so `git branch -d` doesn't recognise them as merged. Also remove any worktree made for it (`git worktree remove <path>`). GitHub deletes the remote branch on merge (repo setting). Check the PR state before deleting (`gh pr list --head <branch> --state merged`), and never delete a branch whose PR is still open or that has no PR yet. A PR stacked on the merged one is retargeted to `main` automatically, but it will then conflict with the squash commit. Merge `main` into it rather than rebasing and force-pushing.

## Agent skills

Eleven repo skills in `.claude/skills/`, each with a `SKILL.md`, plus project-scoped `.claude/settings.json`. **`.gitignore` ignores the rest of `.claude/` and whitelists `.claude/settings.json` and these eleven skills by name**, so local files (`settings.local.json`, `launch.json`, `worktrees/`) and skills installed with `npx skills add` stay out of git. Adding a repo skill therefore takes a matching `!.claude/skills/<name>/` line in `.gitignore`, or it will never be committed.

| Skill                     | Use when                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `lehr-law-copy-qa`        | Proofreading or writing visible copy on any page (see above).                                                                         |
| `seo-schema-check`        | After adding/renaming a page or changing the hostname — verifies canonical/OG/JSON-LD consistency against `sitemap.xml`/`robots.txt`. |
| `a11y-audit`              | Running pa11y against the production build and turning violations into a fix list.                                                    |
| `lighthouse-perf-audit`   | Performance/SEO/Best-Practices auditing via Lighthouse against the production build.                                                  |
| `image-asset-optimize`    | Before committing a new or changed file under `public/images/`.                                                                       |
| `ftp-deploy-troubleshoot` | A deploy failed, or changes aren't live on lehr-law.com.                                                                              |
| `add-page`                | Scaffolding a new static page in `public/`, wiring `vite.config.js`/partials/E2E, and running copy/SEO/build checks.                  |
| `pre-pr`                  | Running the diff-scoped pre-PR verification suite (`check`, `build` + `verify-dist`, `test:e2e`, `webhook-server` tests, `antislop`). |
| `audit-issue`             | Running site/repo audits and filing or updating the mandatory `audit`-labelled GitHub issue in `ohdaveed/michael3.0`.                 |
| `pr-cleanup`              | Safely cleaning up local branches and worktrees after a PR is squash-merged on GitHub.                                                |
| `webhook-check`           | Running `webhook-server` unit tests, ESLint, and `product-contract.json` alignment checks.                                            |

### Issue tracker

GitHub Issues (`ohdaveed/michael3.0`). **Every audit ends with an `audit`-labelled issue** — follow `.claude/skills/audit-issue/SKILL.md` (`/audit-issue`) and the procedure in `docs/agents/issue-tracker.md` → Audits, also pointed to from `AGENTS.md` for non-Claude agents. See `docs/agents/issue-tracker.md` for the conventions — note it is written against the `gh` CLI, which is **not available in Claude Code on the web**; use the GitHub MCP tools (`mcp__github__*`) there instead, applying the same conventions.

### Triage labels

Default label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

`docs/agents/domain.md` describes a single-context setup with `CONTEXT.md` and `docs/adr/` at the repo root. **Neither currently exists**, which is expected — that doc says to proceed silently when they're absent rather than flagging or pre-creating them.

**The antislop skill files below are per-machine installs.** `.gitignore` excludes `.claude/` (apart from the eleven repo skills), `.agents/` and `.opencode/`, so a fresh checkout or worktree has none of them. If a listed `SKILL.md` is missing, run `npx antislop-ai` to install it, or say it is unavailable and continue without it; don't invent its rules. Keep notes like this one outside the `antislop:start`/`antislop:end` markers, which the installer rewrites.

<!-- antislop:start -->

## antislop

For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read these installed skill files directly (use these paths even if a same-named global skill exists):

- Core filter, UI, copy, or code comments: `antislop`: `.claude/skills/antislop/SKILL.md`
- UI / visual: `antislop-ui`: `.claude/skills/antislop-ui/SKILL.md`
- Copy & text: `antislop-copywriting`: `.claude/skills/antislop-copywriting/SKILL.md`
- People: `antislop-human`: `.claude/skills/antislop-human/SKILL.md`
- Mobile / responsive: `antislop-layoutmobile`: `.claude/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `antislop-code`: `.claude/skills/antislop-code/SKILL.md`
- Pixel clone or measured design spec: `antislop-pixel`: `.claude/skills/antislop-pixel/SKILL.md`
  Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
  Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
  If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
  To update antislop later: `npx antislop-ai --update`, or run `npx antislop-ai` and pick Overwrite them.

<!-- antislop:end -->
