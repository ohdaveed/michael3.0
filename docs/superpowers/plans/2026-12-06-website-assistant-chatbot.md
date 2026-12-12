# Website Assistant Chatbot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the third-party Clio Grow web chat iframe with a bespoke, deterministic Guided Concierge and instant FAQ search drawer on `www.lehr-law.com` that delivers leads to Michael's email, Clio Grow's Lead Inbox API, and the SharePoint `Client Pipeline` list.

**Architecture:** Split cleanly across the repo's two independently deployed runtimes (`CLAUDE.md`):

- **Phase 1 (Railway — `webhook-server/`):** Add a Clio Grow Lead Inbox client (`POST https://grow.clio.com/inbox_leads`), Zod `.loose()` chat-lead validation, email-deduped SharePoint `syncChatLead` upsert, and a CORS-locked, rate-limited `POST /api/chat-lead` endpoint that fans out to Michael's email, Clio Grow, and SharePoint in parallel.
- **Phase 2 (Bluehost static site — `public/` + `vite.config.js`):** Add a build-time `virtual:faq-index` plugin over `public/faq.html`, a page-aware concierge copy module backed by `pricing.js`, `booking-url.js`, `reply-time.js`, `consultation.js`, and `product-contract.json`, and a lazy-loaded native dialog drawer (`fuse.js` loaded on first open) launched by upgrading `#stickyMessage` inside `.sticky-dock`—then remove the Clio Grow embed and tighten the CSP in `public/.htaccess`.

**Tech Stack:** Plain JavaScript only (no TypeScript). CommonJS, Express 5, Zod 4, Pino 10, and Node `node:test` in `webhook-server/`. ESM, Vite 8, `fuse.js`, vanilla CSS (`DESIGN.md`), Playwright, and `@axe-core/playwright` in `public/` and `tests/e2e/`. Zero new npm dependencies.

**Spec:** Conversation design decisions settled 2026-12-06: Option A (Guided Concierge + instant FAQ search, $0/mo, zero LLM/UPL risk), upgrading `#stickyMessage` inside `.sticky-dock`, and delivering captured leads to Michael's email, Clio Grow Lead Inbox, and SharePoint `Client Pipeline`.

**Deployment & PR Split (per `CLAUDE.md`):**

1. Ship **Phase 1 (Tasks 1–3, `webhook-server/`)** in its own PR first, deploy to Railway, set `CLIO_GROW_INBOX_TOKEN`, and verify `POST /api/chat-lead` before the live site points at it.
2. Ship **Phase 2 (Tasks 4–8, static site + `public/.htaccess`)** in its own PR after Michael approves the assistant disclosure and concierge copy, then verify `curl -sI https://www.lehr-law.com/` after Bluehost deploy because `.htaccess` edits affect the whole site.

## Global Constraints

- **Plain JS only:** ESM under `public/js/` and `tests/e2e/`; CommonJS under `webhook-server/` with `no-console` enforced by ESLint.
- **Zero new dependencies:** Reuse installed `express`, `express-rate-limit`, `pino`, `zod`, `fuse.js`, `@playwright/test`, and `@axe-core/playwright`.
- **Single sources of truth:** Import prices from `public/js/pricing.js`, booking URL from `public/js/booking-url.js`, reply time from `public/js/reply-time.js`, consultation options/duration from `public/js/consultation.js`, and service codes/labels from `public/js/product-contract.json` (kept byte-identical with `webhook-server/product-contract.json`). Never hardcode these values.
- **Privacy & PII hygiene:**
  - `public/js/analytics.js` `sendEvent()` emits codes, counts, and locations only—never names, emails, phones, search queries, or message content.
  - `webhook-server/lib/logger.js` logs identifying fields only under the existing redacted keys (`email`, `name`, `firstName`, `lastName`, `phone`, `message`, `subject`). Never interpolate PII into log strings or log `inbox_lead_token`.
- **California legal & copy compliance (`lehr-law-copy-qa` + CA B&P Code § 17941):**
  - Open with an explicit automated-assistant disclosure, no-legal-advice / no-attorney-client-relationship notice, and warning not to submit confidential details.
  - Sentences at most 25 words; no absolute legal claims ("always", "guarantee", "never"); keep "starting at" / "consultation required" fee qualifiers; keep consultations remote only (`45` minutes by `phone, Zoom, or Microsoft Teams`) and probate duration `"9 to 18 months or more"`.
  - **Approval gate:** Get Michael's review of the visible assistant copy (`public/js/assistant-content.js`) before merging Phase 2 to `main`.
- **Visual & Accessibility (`DESIGN.md` + `antislop` DURING mode):**
  - Dials: **ENERGY 1 (Calm) / RHYTHM 1 (Structured) / MOTION 1 (Restrained)**.
  - **No em dashes (`—`)** anywhere in visitor-facing UI copy (R-02).
  - **Sharp `0px` corners** on drawer, cards, inputs, and buttons (`DESIGN.md`); `z-index: 999` (no new z-index tiers); `--navy` header, `--white` body, `--cream-light` secondary surfaces, `--gold` primary CTA, `--gold-text` (`#806b3a`) on light surfaces, `--error` (`#c62828`) on errors; zero raw hex colors in CSS.
  - Small/body type sizes strictly from `0.75rem`, `0.85rem`, `0.95rem`, `1rem`; Fraunces (`--serif`) for drawer/topic headings, Lexend (`--sans`) for UI/body.
  - Minimum `44px` tap target height on every interactive control; full-width bottom sheet at `<= 600px` with `env(safe-area-inset-bottom)` and zero horizontal overflow (R-03).
  - Native `<button>` for actions, `<a href>` for navigation links, visible `<label>` for every input, `cursor: pointer` / `cursor: not-allowed`, keyboard Tab/Enter/Space/Escape focus management (R-32, R-39), plus `prefers-reduced-motion`, `prefers-contrast: high`, and `print.css` rules.
  - Lazy-load `assistant-drawer.js`, `fuse.js`, and `virtual:faq-index` on first launcher activation so initial page load adds near-zero JS (R-40).
- **Live Railway endpoint:** `https://webhook-server-production-a5dd89ec.up.railway.app`.
- **Deja history rule:** Run `deja blame <file>` before editing `webhook-server/server.js`, `vite.config.js`, `public/js/sticky-cta.js`, and `public/.htaccess`.

## Review Focus

1. **Phone-only lead (blank email):** Visitor leaves email empty and enters phone only → `parseChatLead` accepts it, Michael receives the email, Clio Grow receives `from_email: ""`, and `syncChatLead` returns `{ ok: true, action: "skipped-no-email" }` without throwing. (Pinned in Tasks 2 & 3.)
2. **Clio Grow outage or 10s timeout:** `POST https://grow.clio.com/inbox_leads` returns `503` or aborts → `clio-grow.js` retries transient `429`/`502`/`503`/`504` up to 2 times, then `POST /api/chat-lead` still sends Michael's email, sends `[ALERT] Clio Grow sync failed` to Michael, and returns `200 { ok: true }` to the visitor. (Pinned in Tasks 1 & 3.)
3. **Spam bots, cross-origin abuse, and bursts on `/api/chat-lead`:** Filled `website` honeypot returns silent `200 { ok: true }` with zero email/Clio/SharePoint side effects; disallowed `Origin` returns `403`; >10 requests per 15 minutes per IP returns `429`. (Pinned in Task 3.)
4. **Browser network failure or `502` on form submit:** Drawer preserves every typed field value, re-enables the submit button, and renders a `role="alert"` fallback linking to `contact.html#message` and `tel:+14158001795`. (Pinned in Task 8.)
5. **Mobile `375×812` & keyboard behavior with drawer open:** Zero horizontal overflow (`scrollWidth <= clientWidth`), all drawer buttons `>= 44px` tall, `Escape` closes and restores focus to `#stickyMessage`, and scrolling while open does not hide the drawer. (Pinned in Task 8.)

## File Structure & Design Decisions (R-31 Reasons)

### Phase 1 — `webhook-server/` (PR #1)

- Create `webhook-server/lib/clio-grow.js` + `webhook-server/lib/clio-grow.test.js`: Server-to-server Clio Grow Lead Inbox client so `CLIO_GROW_INBOX_TOKEN` never ships in browser JS.
- Modify `webhook-server/lib/schemas.js` + `webhook-server/lib/schemas.test.js`: Add `.loose()` `chatLeadSchema` and `parseChatLead(body)` so unrecognized future fields do not break validation.
- Modify `webhook-server/lib/mailer.js` + `webhook-server/lib/mailer.test.js`: Return `{ ok: true }` / `{ ok: false, error }` from `sendEmail` so `/api/chat-lead` can detect when both email and Clio Grow fail and return `502`.
- Modify `webhook-server/lib/pipeline-sync.js` + `webhook-server/lib/pipeline-sync.test.js`: Add `syncChatLead` reusing email dedupe without touching `TallySubmissionID` or adding SharePoint columns.
- Modify `webhook-server/server.js` + `webhook-server/server.test.js`: Mount CORS, strict rate limiter, and `POST /api/chat-lead`.
- Modify `webhook-server/.env.example` + `webhook-server/README.md`: Document `CLIO_GROW_INBOX_TOKEN`, `CHAT_ALLOWED_ORIGINS`, and `CHAT_SHAREPOINT_SYNC`.

### Phase 2 — Static Site & CSP (PR #2)

- Modify `vite.config.js`: Add `virtual:faq-index` plugin extracting Q&A entries from `public/faq.html` with `{{TOKENS}}` already resolved so FAQ answers stay single-sourced.
- Create `public/js/assistant-config.js`: Centralize `CHAT_API_URL` (`VITE_CHAT_API_URL` override or live Railway URL) and firm phone constants.
- Create `public/js/assistant-content.js`: Page-aware guided concierge flows and CA-compliant disclosures built from `pricing.js`, `booking-url.js`, `reply-time.js`, `consultation.js`, and `product-contract.json`.
- Create `public/js/assistant.js`: Upgrade `#stickyMessage` from `<a href="contact.html#message">` to a `<button>` launcher and lazy-load `assistant-drawer.js` on first click (progressive enhancement + near-zero initial bundle impact).
- Create `public/js/assistant-drawer.js`: Render the drawer DOM, run lazy `fuse.js` FAQ search over `virtual:faq-index`, handle follow-up lead form submission, manage focus/Escape/Scroll, and fire PII-free GA4 events.
- Create `public/css/components/assistant.css`: Editorial navy/cream/gold drawer with sharp `0px` corners (R-31: matches `DESIGN.md` legal document framing instead of generic rounded chat bubbles), `1px` `--gold-a20` border and restrained elevation shadow `0 10px 30px -15px rgba(2, 12, 27, 0.7)` (R-31: separates floating drawer from light/dark page bands), Fraunces headings + Lexend body copy (R-31: consistent typographic voice), and `--gold` reserved for primary actions (`Book a Complimentary Consultation`, `Send to Michael`).
- Modify `public/js/main.js`, `public/js/sticky-cta.js`, `public/css/styles.css`, `public/css/base/accessibility.css`, `public/css/base/prefers-contrast.css`, `public/css/base/print.css`: Wire the module, keep `#stickyMessage` always reachable above the fold while preserving `#stickyCta`'s existing scroll/hide rules, and support reduced motion, high contrast, and print hiding.
- Modify `public/partials/head-analytics.html`, `public/css/components/sticky-cta.css`, `public/css/responsive/general.css`, `public/.htaccess`: Remove Clio Grow script, remove Clio `iframe[src*="cliogrow.com/chat"]` CSS workarounds, remove `*.clio.com` / `*.cliogrow.com` / `wss://*.clio*` from CSP, and add Railway origin to `connect-src`.
- Delete `tests/e2e/clio-chat.spec.js` and `tests/e2e/clio-chat-dock.spec.js`; modify `tests/e2e/fixtures.js` and `tests/e2e/send-a-message.spec.js`; create `tests/e2e/assistant.spec.js`; update `cspell.json` only if needed.

---

### Task 1: Clio Grow Lead Inbox Client (`webhook-server/`)

**Files:**

- Create: `webhook-server/lib/clio-grow.js`
- Create: `webhook-server/lib/clio-grow.test.js`

**Interfaces:**

- Consumes: `./logger` (`logger.child({ scope: "clio-grow" })`)
- Produces: `createClioGrowClient({ inboxToken = process.env.CLIO_GROW_INBOX_TOKEN || "", endpointUrl = "https://grow.clio.com/inbox_leads", fetchImpl = fetch, timeoutMs = 10000, retryDelayMs = 500 } = {}) -> { submitLead({ firstName, lastName, email, phone, message, referringUrl, source }) }`
  - Returns `Promise<{ ok: true, skipped?: boolean, status?: number }>`.
  - Throws `Error` with `err.status` attached when non-2xx persists past retries or on network timeout/error.

- [ ] **Step 1: Write failing tests in `webhook-server/lib/clio-grow.test.js`**

```js
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClioGrowClient } = require("./clio-grow");

test("submitLead returns skipped:true without calling fetch when inboxToken is blank", async () => {
  let called = false;
  const client = createClioGrowClient({
    inboxToken: "",
    fetchImpl: async () => {
      called = true;
      return { ok: true, status: 201 };
    },
  });
  const res = await client.submitLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "",
    message: "Trust question",
    referringUrl: "https://www.lehr-law.com/services.html",
    source: "Website Assistant",
  });
  assert.deepEqual(res, { ok: true, skipped: true });
  assert.equal(called, false);
});

test("submitLead POSTs Clio Grow inbox_leads payload with required headers", async () => {
  const requests = [];
  const client = createClioGrowClient({
    inboxToken: "secret-clio-token",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return { ok: true, status: 201, text: async () => "" };
    },
  });

  const res = await client.submitLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "415-555-0100",
    message: "Service: Complete Living Trust Package\nNeed a trust.",
    referringUrl: "https://www.lehr-law.com/living-trusts.html",
    source: "Website Assistant",
  });

  assert.deepEqual(res, { ok: true, status: 201 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://grow.clio.com/inbox_leads");
  assert.equal(requests[0].init.method, "POST");
  assert.deepEqual(requests[0].init.headers, {
    "Content-Type": "application/json",
    Accept: "application/json",
  });
  assert.deepEqual(JSON.parse(requests[0].init.body), {
    inbox_lead_token: "secret-clio-token",
    inbox_lead: {
      from_first: "Jane",
      from_last: "Doe",
      from_email: "jane@example.com",
      from_phone: "415-555-0100",
      from_message: "Service: Complete Living Trust Package\nNeed a trust.",
      referring_url: "https://www.lehr-law.com/living-trusts.html",
      from_source: "Website Assistant",
    },
  });
});

test("submitLead retries transient 503 responses up to 2 times and succeeds", async () => {
  let attempts = 0;
  const client = createClioGrowClient({
    inboxToken: "tok",
    retryDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      if (attempts < 3) {
        return { ok: false, status: 503, text: async () => "unavailable" };
      }
      return { ok: true, status: 201, text: async () => "" };
    },
  });

  const res = await client.submitLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "",
    phone: "415-555-0100",
    message: "Callback request",
    referringUrl: "https://www.lehr-law.com/",
    source: "Website Assistant",
  });
  assert.equal(attempts, 3);
  assert.deepEqual(res, { ok: true, status: 201 });
});

test("submitLead does not retry 400 and never leaks inboxToken in thrown error", async () => {
  let attempts = 0;
  const client = createClioGrowClient({
    inboxToken: "super-secret-token-xyz",
    retryDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      return {
        ok: false,
        status: 400,
        text: async () => "invalid inbox_lead_token super-secret-token-xyz",
      };
    },
  });

  await assert.rejects(
    () =>
      client.submitLead({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        phone: "",
        message: "Test",
        referringUrl: "https://www.lehr-law.com/",
        source: "Website Assistant",
      }),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.message.includes("super-secret-token-xyz"), false);
      return true;
    },
  );
  assert.equal(attempts, 1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd webhook-server && node --test lib/clio-grow.test.js`
Expected: FAIL with `Cannot find module './clio-grow'`

- [ ] **Step 3: Implement `webhook-server/lib/clio-grow.js`**

Create `createClioGrowClient` matching the interface above:

- Return `{ ok: true, skipped: true }` immediately when `!inboxToken`.
- Use `AbortSignal.timeout(timeoutMs)` on each `fetchImpl` call.
- Retry on HTTP `429`, `502`, `503`, `504` and network/abort errors (up to 2 retries, sleeping `retryDelayMs * (attempt + 1)`), with no retry on `400`/`401`/`403`/`404`/`422`.
- On final failure, attach `err.status` and scrub any occurrence of `inboxToken` from the error message before throwing; log status/duration via `logger.child({ scope: "clio-grow" })` without PII or tokens.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd webhook-server && node --test lib/clio-grow.test.js`
Expected: PASS (4/4)

- [ ] **Step 5: Commit Task 1**

```bash
git add webhook-server/lib/clio-grow.js webhook-server/lib/clio-grow.test.js
git commit -m "feat(webhook-server): add Clio Grow Lead Inbox client"
```

---

### Task 2: Chat Lead Validation, `mailer` Status Return, and SharePoint `syncChatLead`

**Files:**

- Modify: `webhook-server/lib/schemas.js`
- Modify: `webhook-server/lib/schemas.test.js`
- Modify: `webhook-server/lib/mailer.js`
- Modify: `webhook-server/lib/mailer.test.js`
- Modify: `webhook-server/lib/pipeline-sync.js`
- Modify: `webhook-server/lib/pipeline-sync.test.js`

**Interfaces:**

- Consumes: `webhook-server/lib/product-contract.js` (`mapLabelToCode` / `products` codes)
- Produces:
  - `chatLeadSchema` (`.loose()`) and `parseChatLead(body)` exported from `webhook-server/lib/schemas.js`.
    - Required trimmed non-empty strings: `firstName` (max 80), `lastName` (max 80), `message` (max 2000).
    - Optional fields: `email` (`""` or valid email, max 254), `phone` (`""` or string, max 40), `serviceCode` (valid code from `product-contract.json`, defaults to `"NOT_SURE_OTHER"`), `topic` (optional string, max 120, defaults to `""`), `referringUrl` (optional string, max 500, defaults to `""`), `submissionId` (optional string, max 100), `website` (honeypot string, max 200, defaults to `""`).
    - Cross-field `.refine()`: at least one of non-empty `email` OR `phone` containing at least 7 digits (`/\d/g`).
  - `mailer.sendEmail({ to, subject, text, html })` returns `Promise<{ ok: true } | { ok: false, error: string }>` (still never throws).
  - `pipelineSync.syncChatLead({ submissionId, firstName, lastName, email, phone, service, topic })` exported on `createPipelineSync(...)`:
    - If `!email`, returns `{ ok: true, action: "skipped-no-email" }`.
    - Otherwise looks up open items via `findOpenItemByEmail(email)`:
      - `> 1` open items: calls `flagMultipleMatches`.
      - `1` open item: checks whether `item.fields.Notes` already contains `[chat:<submissionId>]` → `{ ok: true, action: "no-op-duplicate", itemId: item.id }`; otherwise updates `FirstName`, `LastName`, `Phone` (when provided), `DesiredProductLabel`, `DesiredProductCode`, and appends `[Website Assistant]` (or `[Website Assistant: <topic>]`) plus `[chat:<submissionId>]` to `Notes` (never overwriting `TallySubmissionID`).
      - `0` open items: creates row with `Source: "Website Message"`, `Stage: "New Inquiry"`, `Notes` tagged with `[Website Assistant]` / `[chat:<submissionId>]`, `InquiryReceivedAt`, `DesiredProductLabel`, `DesiredProductCode`.

- [ ] **Step 1: Add failing tests in `schemas.test.js`, `mailer.test.js`, and `pipeline-sync.test.js`**

Add to `webhook-server/lib/schemas.test.js`:

- `parseChatLead accepts email-only or phone-only lead and defaults serviceCode to NOT_SURE_OTHER` (verifies `email: ""`, `phone: "(415) 555-0100"` passes; `email: "jane@example.com"`, `phone: ""` passes; `serviceCode` omitted defaults to `"NOT_SURE_OTHER"`; extra keys are preserved because `.loose()`).
- `parseChatLead rejects missing contact info, short phone, invalid serviceCode, or missing name` (verifies `{ firstName: "Jane", lastName: "Doe", email: "", phone: "123", message: "Hi" }` returns `{ ok: false, ... }` and unknown `serviceCode: "BOGUS"` returns `{ ok: false, ... }`).

Add to `webhook-server/lib/mailer.test.js`:

- `sendEmail returns { ok: true } on success and { ok: false, error } when graphFetch rejects` (verifies return values in both branches without throwing).

Add to `webhook-server/lib/pipeline-sync.test.js`:

- `syncChatLead skips SharePoint when email is blank` (asserts `{ ok: true, action: "skipped-no-email" }` and zero SharePoint calls).
- `syncChatLead creates a Website Message row tagged with [Website Assistant] and [chat:id]` (asserts `Source === "Website Message"`, `Stage === "New Inquiry"`, `DesiredProductCode === "TRUST_PACKAGE"`, and `Notes` contains `[Website Assistant: fees]` and `[chat:chat-1]`).
- `syncChatLead deduplicates repeated submissionId in Notes without touching TallySubmissionID` (when `findOpenItemByEmail` returns an item with `TallySubmissionID: "tally-9"` and `Notes` lacking `[chat:chat-2]`, updates it preserving `TallySubmissionID` untouched; when `Notes` already includes `[chat:chat-2]`, returns `no-op-duplicate`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd webhook-server && node --test lib/schemas.test.js lib/mailer.test.js lib/pipeline-sync.test.js`
Expected: FAIL (`parseChatLead is not a function`, `sync.syncChatLead is not a function`, mailer assertions fail)

- [ ] **Step 3: Implement `chatLeadSchema`/`parseChatLead`, `mailer` status returns, and `syncChatLead`**

- Inspect `webhook-server/lib/product-contract.js` and `webhook-server/lib/schemas.js` to confirm exported contract array shape; import `products` codes from `./product-contract` (or `../product-contract.json`) into `schemas.js` to build `z.enum(...)`.
- Add `return { ok: true }` / `return { ok: false, error: err.message }` in `webhook-server/lib/mailer.js`.
- Add `syncChatLead` in `webhook-server/lib/pipeline-sync.js` alongside `syncTallyMessage`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd webhook-server && node --test lib/schemas.test.js lib/mailer.test.js lib/pipeline-sync.test.js`
Expected: PASS (all existing + new tests pass)

- [ ] **Step 5: Commit Task 2**

```bash
git add webhook-server/lib/schemas.js webhook-server/lib/schemas.test.js webhook-server/lib/mailer.js webhook-server/lib/mailer.test.js webhook-server/lib/pipeline-sync.js webhook-server/lib/pipeline-sync.test.js
git commit -m "feat(webhook-server): add chat lead schema, mailer status, and SharePoint chat sync"
```

---

### Task 3: `POST /api/chat-lead` Endpoint, CORS, Rate Limiting, and Railway Docs

**Files:**

- Modify: `webhook-server/server.js`
- Modify: `webhook-server/server.test.js`
- Modify: `webhook-server/.env.example`
- Modify: `webhook-server/README.md`

**Interfaces:**

- Consumes: `./lib/clio-grow` (`createClioGrowClient`), `./lib/schemas` (`parseChatLead`), `./lib/pipeline-sync` (`syncChatLead`), `./lib/mailer`, `./lib/html` (`escapeHtml`, `safeHttpsUrl`, `singleLine`), `./product-contract.json`
- Produces: `createApp({ ..., clioGrowClient, chatSharepointSync = CHAT_SHAREPOINT_SYNC, chatAllowedOrigins = CHAT_ALLOWED_ORIGINS, chatRateLimit = 10 } = {})`:
  - CORS middleware on `/api/chat-lead` checking `req.headers.origin` against `chatAllowedOrigins` (default `https://www.lehr-law.com`, comma-separated env var `CHAT_ALLOWED_ORIGINS`). Disallowed `Origin` (or missing `Origin` when `chatAllowedOrigins` does not include `"*"`) returns `403 { error: "Origin not allowed" }`; `OPTIONS` returns `204` with `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods: POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`, `Vary: Origin`.
  - Strict `rateLimit({ windowMs: 15 * 60_000, limit: chatRateLimit, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many requests" } })` mounted on `/api/chat-lead` **before** `express.json`.
  - `POST /api/chat-lead`:
    - Validates payload with `parseChatLead(req.body)` → `400 { error: "Invalid payload" }` on failure.
    - If `body.website` (honeypot) is non-empty after trim: logs `{ scope: "chat-lead", action: "honeypot" }` (no PII) and returns `200 { ok: true, submissionId }` immediately with zero side effects.
    - Generates `submissionId = body.submissionId || crypto.randomUUID()`, resolves `serviceLabel` from `product-contract.json`, sanitizes `referringUrl` with `safeHttpsUrl(body.referringUrl)` (falling back to `"https://www.lehr-law.com/"`).
    - Runs synchronously before answering (so browser sees real errors on total outage):
      1. `mailer.sendEmail(...)` to `MICHAEL_EMAIL` (`[Website Assistant]` HTML + plain-text email with `escapeHtml` / `singleLine` and redacted Pino log `{ submissionId, firstName, lastName, email, serviceCode }`).
      2. `clioGrowClient.submitLead({ firstName, lastName, email, phone, message: formattedMessage, referringUrl, source: "Website Assistant" })` (wrapped in `try/catch`).
      3. When `chatSharepointSync` is true, `syncPipelineSafely(() => pipelineSync.syncChatLead(...), "Chat lead " + submissionId, email)`.
    - If Clio Grow rejected AND email succeeded, sends `[ALERT] Clio Grow sync failed` email to `MICHAEL_EMAIL` (without `inbox_lead_token`).
    - If **both** email (`!emailRes.ok`) and Clio Grow failed (or Clio was skipped while email failed), returns `502 { error: "Delivery failed" }`; otherwise returns `200 { ok: true, submissionId }`.

- [ ] **Step 1: Run `deja blame webhook-server/server.js` and write failing tests in `webhook-server/server.test.js`**

Run `deja blame webhook-server/server.js` first to check historical constraints. Then add tests to `webhook-server/server.test.js` covering:

- `OPTIONS /api/chat-lead returns 204 for allowed origin and 403 for disallowed origin`
- `POST /api/chat-lead returns 200, emails Michael, submits to Clio Grow, and syncs SharePoint` (asserts exact Clio Grow `from_first`, `from_last`, `from_email`, `from_phone`, `from_message`, `referring_url`, `from_source: "Website Assistant"`, Michael's email subject/HTML escaping, and `syncChatLead` call).
- `POST /api/chat-lead accepts phone-only lead with empty email` (Review Focus #1).
- `POST /api/chat-lead returns 200 and alerts Michael when Clio Grow throws` (Review Focus #2 — `clioGrowClient.submitLead` rejects → Michael receives lead email AND `[ALERT] Clio Grow sync failed`, HTTP response is `200 { ok: true }`).
- `POST /api/chat-lead returns 502 when both email and Clio Grow fail` (both fail → HTTP `502`).
- `POST /api/chat-lead drops honeypot submissions silently without email, Clio, or SharePoint calls` (Review Focus #3).
- `POST /api/chat-lead rate limits bursts after configured chatRateLimit` (Review Focus #3 — `chatRateLimit: 2`, 3rd request returns `429`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd webhook-server && node --test server.test.js`
Expected: FAIL (`404` on `/api/chat-lead`)

- [ ] **Step 3: Implement `POST /api/chat-lead` in `webhook-server/server.js` and update `.env.example` / `README.md`**

- Implement the CORS check, `chatLimiter` before `express.json`, and `POST /api/chat-lead` handler per the Interfaces block above.
- Document `CLIO_GROW_INBOX_TOKEN`, `CHAT_ALLOWED_ORIGINS`, and `CHAT_SHAREPOINT_SYNC` in `webhook-server/.env.example` and `webhook-server/README.md`.

- [ ] **Step 4: Run full `webhook-server` tests and root lint**

Run: `cd webhook-server && npm test && cd .. && npx eslint webhook-server/`
Expected: all `node:test` specs PASS, ESLint exits 0 with 0 warnings (`no-console` clean).

- [ ] **Step 5: Commit Task 3 (end of Phase 1)**

```bash
git add webhook-server/server.js webhook-server/server.test.js webhook-server/.env.example webhook-server/README.md
git commit -m "feat(webhook-server): add POST /api/chat-lead endpoint with Clio Grow delivery"
```

---

### Task 4: Build-Time `virtual:faq-index` Vite Plugin & Assistant Endpoint Config

**Files:**

- Modify: `vite.config.js`
- Create: `public/js/assistant-config.js`
- Create: `tests/e2e/assistant-faq-index.spec.js`

**Interfaces:**

- Consumes: `public/faq.html`, `substituteGlobalTokens` in `vite.config.js`
- Produces:
  - Vite plugin `faqIndexPlugin()` resolving `virtual:faq-index` → `\0virtual:faq-index`:
    - Reads `public/faq.html`, runs `substituteGlobalTokens(html)`, extracts every `<div class="faq-item..." id="...">` block containing `.faq-question` `<span>...</span>` and `.faq-answer` `<p>...</p>`, strips inner HTML tags (preserving spaces and decoding `&amp;`/`&lt;`/`&gt;`/`&quot;`/`&#39;`/`&ndash;`/`&mdash;`), and exports `export const FAQ_ENTRIES = [...]` (`id`, `question`, `answer`).
    - Calls `this.addWatchFile(faqPath)` in `load()` so dev HMR reloads if `public/faq.html` changes.
  - `public/js/assistant-config.js`:
    - Exports `CHAT_API_URL = import.meta.env?.VITE_CHAT_API_URL || "https://webhook-server-production-a5dd89ec.up.railway.app/api/chat-lead"`.
    - Exports `FIRM_PHONE_DISPLAY = "(415) 800-1795"` and `FIRM_PHONE_HREF = "tel:+14158001795"`.

- [ ] **Step 1: Run `deja blame vite.config.js` and write failing test `tests/e2e/assistant-faq-index.spec.js`**

Test navigates to `/index.html` and evaluates `import("/@id/__x00__virtual:faq-index")` inside Vite dev mode, asserting:

- `FAQ_ENTRIES.length >= 10`
- An entry with `id === "trust-vs-will"` exists with non-empty `question` and `answer`
- An entry with `id === "hospital-visits"` includes resolved `"$500"` (not `"{{TRAVEL_FEE}}"`)
- No entry's `question` or `answer` contains raw HTML tags (`/<[^>]+>/`) or unresolved `{{...}}` tokens.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx playwright test tests/e2e/assistant-faq-index.spec.js`
Expected: FAIL (`virtual:faq-index` not found)

- [ ] **Step 3: Implement `faqIndexPlugin()` in `vite.config.js` and create `public/js/assistant-config.js`**

- Add `faqIndexPlugin()` to `plugins` in `vite.config.js` and `public/js/assistant-config.js` with the exact exported constants.
- Verify no raw `{{...}}` tokens remain in extracted `FAQ_ENTRIES`.

- [ ] **Step 4: Run test and `npm run build` to verify both dev and production build**

Run: `npx playwright test tests/e2e/assistant-faq-index.spec.js && npm run build`
Expected: PASS and `vite build` succeeds cleanly.

- [ ] **Step 5: Commit Task 4**

```bash
git add vite.config.js public/js/assistant-config.js tests/e2e/assistant-faq-index.spec.js
git commit -m "feat(build): add virtual:faq-index Vite plugin and assistant endpoint config"
```

---

### Task 5: Curated Concierge Flows & Page-Aware Topic Ordering

**Files:**

- Create: `public/js/assistant-content.js`

**Interfaces:**

- Consumes: `./pricing.js` (`TRUST_PACKAGE_PRICE_DISPLAY`, `TRUST_PACKAGE_COUPLE_PRICE_DISPLAY`, `WILL_ONLY_PRICE_DISPLAY`, `POA_PRICE_DISPLAY`, `AHCD_PRICE_DISPLAY`, `TRUST_AMENDMENT_PRICE_DISPLAY`, `TRAVEL_FEE_DISPLAY`), `./booking-url.js` (`BOOKING_URL`), `./reply-time.js` (`REPLY_TIME`), `./consultation.js` (`CONSULT_MINUTES`, `MEETING_OPTIONS`), `./product-contract.json`, `./assistant-config.js` (`FIRM_PHONE_DISPLAY`, `FIRM_PHONE_HREF`)
- Produces:
  - `DISCLOSURE_TEXT`: automated assistant disclosure + no legal advice / no attorney-client relationship + do not share confidential details warning (≤ 25 words per sentence, zero em dashes).
  - `ASSISTANT_TOPICS`: array of 5 topic objects `{ id, label, serviceCode, summary, details[], links: [{ label, href }], primaryAction: "book" | "form" }`:
    1. `planning`: "Start or update an estate plan" (`TRUST_PACKAGE`) — Living Trust Package (`TRUST_PACKAGE_PRICE_DISPLAY` individual / `TRUST_PACKAGE_COUPLE_PRICE_DISPLAY` couple), standalone documents (`WILL_ONLY_PRICE_DISPLAY`, `POA_PRICE_DISPLAY`, `AHCD_PRICE_DISPLAY`), amendments (`TRUST_AMENDMENT_PRICE_DISPLAY`), links to `services.html` and `living-trusts.html`.
    2. `fees`: "Fees, timeline, and consultations" (`TRUST_PACKAGE`) — starting fees + `${CONSULT_MINUTES}-minute` complimentary consultation by `${MEETING_OPTIONS}`, reply within `${REPLY_TIME}`, links to `services.html#pricing` and `what-to-expect.html`.
    3. `probate-admin`: "Probate or trust administration" (`PROBATE_ADMINISTRATION`) — California statutory probate fee note, `"9 to 18 months or more"` court timeline, trust administration (`consultation required`), links to `probate.html` and `trust-administration.html`.
    4. `existing-plan`: "Review or amend an existing trust" (`TRUST_AMENDMENT`) — review after major life events, amendments starting at `${TRUST_AMENDMENT_PRICE_DISPLAY}`, restatements upon consultation, link to `living-trusts.html`.
    5. `urgent-visit`: "Ill or hospitalized client support" (`NOT_SURE_OTHER`) — initial consultation starts by phone, `${TRAVEL_FEE_DISPLAY}` flat travel fee within 10 miles of San Francisco once a fee agreement is signed, direct phone CTA `${FIRM_PHONE_DISPLAY}`.
  - `SERVICE_OPTIONS`: `productContract.products` array passed through for the lead-form dropdown.
  - `getOrderedTopics(pathname)` -> returns `ASSISTANT_TOPICS` reordered so page-relevant topic appears first (e.g., `/probate.html` or `/trust-administration.html` puts `probate-admin` first; `/living-trusts.html` puts `existing-plan` first; `/services.html` or `/process.html` or `/what-to-expect.html` puts `fees` first; otherwise default order).

- [ ] **Step 1: Create `public/js/assistant-content.js` and verify copy rules**

Ensure every string contains zero em dashes (`—`), sentences are ≤ 25 words, no absolute legal claims appear, and all prices/timelines/meeting options come strictly from imported modules.

- [ ] **Step 2: Run lint & spellcheck on the new module**

Run: `npx eslint public/js/assistant-content.js && npx cspell lint --no-progress public/js/assistant-content.js`
Expected: exits 0 with zero errors/warnings.

- [ ] **Step 3: Commit Task 5**

```bash
git add public/js/assistant-content.js
git commit -m "feat(assistant): add page-aware concierge topics and compliant disclosures"
```

---

### Task 6: Assistant Launcher Upgrade, Lazy-Loaded Drawer UI, CSS & Dock Integration

**Files:**

- Create: `public/js/assistant.js`
- Create: `public/js/assistant-drawer.js`
- Create: `public/css/components/assistant.css`
- Modify: `public/js/main.js`
- Modify: `public/js/sticky-cta.js`
- Modify: `public/css/styles.css`
- Modify: `public/css/base/accessibility.css`
- Modify: `public/css/base/prefers-contrast.css`
- Modify: `public/css/base/print.css`

**Interfaces:**

- Consumes:
  - `./assistant-content.js` (`DISCLOSURE_TEXT`, `SERVICE_OPTIONS`, `getOrderedTopics`)
  - `./assistant-config.js` (`CHAT_API_URL`, `FIRM_PHONE_DISPLAY`, `FIRM_PHONE_HREF`)
  - `./booking-url.js` (`BOOKING_URL`), `./reply-time.js` (`REPLY_TIME`), `./analytics.js` (`sendEvent`), `fuse.js`, `virtual:faq-index`
- Produces:
  - `public/js/assistant.js`:
    - Finds `#stickyMessage`; if absent (`contact.html`, `thank-you.html`, `booking-confirmed.html`, `404.html`), exits immediately.
    - Replaces `<a id="stickyMessage">` with `<button type="button" id="stickyMessage" class="sticky-cta sticky-msg assistant-launcher" data-cta-location="sticky" aria-label="Ask a question or send a message" aria-haspopup="dialog" aria-expanded="false" aria-controls="siteAssistantDialog">` carrying the existing envelope/chat SVG (`aria-hidden="true"`).
    - On first click, dynamically imports `./assistant-drawer.js`, mounts it once, and calls `drawer.open()`.
  - `public/js/assistant-drawer.js` exports `mountAssistantDrawer({ launcher }) -> { open(), close(), isOpen() }`:
    - Appends `<section id="siteAssistantDialog" class="assistant-drawer" role="dialog" aria-modal="false" aria-labelledby="assistantDialogTitle" hidden>` inside `.sticky-dock` (or after it, fixed `z-index: 999`).
    - Dispatches `document.dispatchEvent(new CustomEvent("assistant:toggle", { detail: { open } }))` on open/close and keeps `launcher.setAttribute("aria-expanded", String(open))`.
    - Handles `Escape` (closes and calls `launcher.focus()`), close button, and internal 3-view state:
      1. **Home view:** automated disclosure notice, quick-topic `<button>` list (`getOrderedTopics(window.location.pathname)`), instant FAQ search `<input type="search">` with visible `<label>` and clear button (lazily loads `fuse.js` + `virtual:faq-index` on open, renders top 3 matches linking to `faq.html#<id>`, or an empty state button `"Ask Michael about this"` that opens the Lead Form pre-filled with the typed search text), plus direct CTA buttons (`Book a Complimentary Consultation` `<a href>` + `Have Michael follow up` `<button>`).
      2. **Topic view:** topic heading, plain-language summary + bullet list, relevant page link(s), `Book a Complimentary Consultation` `<a href>` (or phone link on `urgent-visit`), `Have Michael follow up` `<button>` (pre-selects `topic.serviceCode`), and `Back` `<button>`.
      3. **Follow-up form view:** visible `<label>` fields for First name, Last name, Email, Phone (with helper `"Email or phone is required"`), Service needed `<select>` (`SERVICE_OPTIONS`), Message `<textarea>` (with confidentiality reminder), hidden-from-humans `website` honeypot field (`tabindex="-1"`, `aria-hidden="true"` inside `.assistant-hp` visually hidden off-screen), inline validation errors, disabled loading state (`"Sending..."`), `POST` to `CHAT_API_URL`, success confirmation (`REPLY_TIME`), and `role="alert"` error fallback linking to `contact.html#message` and `FIRM_PHONE_HREF` preserving all user inputs.
    - Fires PII-free GA4 events via `sendEvent()`: `assistant_open`, `assistant_topic_select` (`{ topic_id }`), `assistant_faq_search` (`{ result_count }`), and `generate_lead` (`{ method: "website_assistant", service_code }`).
  - `public/js/sticky-cta.js`:
    - Run `deja blame public/js/sticky-cta.js` first.
    - Track `[data-hides-sticky-cta]` intersections separately from `main [data-cta="book-consult"]` (using `hidesDock` Set for `[data-hides-sticky-cta]` and `onScreen` Set for both) so `#stickyMessage` only hides for `[data-hides-sticky-cta]` (footer / quiz result), not for `#book` or hero booking buttons.
    - Listen to `document.addEventListener("assistant:toggle", (e) => { assistantOpen = Boolean(e.detail?.open); update(); })`.
    - Keep `#stickyCta` governed by: `pastFold && onScreen.size === 0 && !(phone.matches && scrollingDown && !dockFocused()) && !assistantOpen`.
    - Set `#stickyMessage` `.visible` class via: `showLauncher = (!hidesDock.size && !(phone.matches && scrollingDown && !dockFocused())) || assistantOpen`. This keeps `#stickyMessage` available above the fold on load, hides it over the footer and quiz result, and preserves the phone scroll-down/scroll-up assertions in `tests/e2e/sticky-cta.spec.js`.
    - Import `./assistant.js` **before** `./sticky-cta.js` in `public/js/main.js` (and look up `document.getElementById("stickyMessage")` inside `update()` as an extra guard) so `sticky-cta.js` never holds a detached `<a>` reference after the `<button>` upgrade.

- [ ] **Step 1: Run `deja blame public/js/sticky-cta.js` and verify `sticky-cta.spec.js` contract**

Confirm `tests/e2e/sticky-cta.spec.js` passes with `showLauncher` above (lines 143–155 assert `#stickyMessage` toggles `.visible` on phone scroll down/up, while fold/booking checks assert `#stickyCta`).

- [ ] **Step 2: Create `public/js/assistant.js`, `public/js/assistant-drawer.js`, and `public/css/components/assistant.css`, and wire dock/accessibility/print**

Implement both JS modules and `assistant.css`:

- `assistant.css` uses strictly `tokens.css` variables (zero raw hex colors), sharp `0px` border radius, `--navy` header with `--white` title and `--gold` bottom hairline, `--white` body, `--cream-light` topic/search cards with `1px solid var(--gold-a20)`, `--gold` primary buttons, `min-height: 44px` on every button/input, `0.75rem`/`0.85rem`/`0.95rem`/`1rem` sizes only, and `@media (max-width: 600px)` full-width bottom sheet (`left: 0; right: 0; bottom: 0; max-height: 85dvh; padding-bottom: env(safe-area-inset-bottom, 0px)`).
- Update `public/css/styles.css` (import `@import "components/assistant.css";` right after `sticky-cta.css`), `public/css/base/accessibility.css` (disable drawer transitions under `prefers-reduced-motion`), `public/css/base/prefers-contrast.css` (high-contrast drawer borders/muted text), and `public/css/base/print.css` (hide `.assistant-drawer` in print).
- Import `./assistant.js` right before `./sticky-cta.js` in `public/js/main.js`, and update `public/js/sticky-cta.js` with `hidesDock`, `assistant:toggle`, and `showLauncher` as specified in Interfaces above.

- [ ] **Step 3: Run existing E2E dock & lint checks**

Run: `npm run check && npx playwright test tests/e2e/sticky-cta.spec.js tests/e2e/accessibility.spec.js`
Expected: `npm run check`, `sticky-cta.spec.js`, and `accessibility.spec.js` all PASS.

- [ ] **Step 4: Commit Task 6**

```bash
git add public/js/assistant.js public/js/assistant-drawer.js public/js/main.js public/js/sticky-cta.js public/css/components/assistant.css public/css/styles.css public/css/base/accessibility.css public/css/base/prefers-contrast.css public/css/base/print.css
git commit -m "feat(assistant): add guided concierge and FAQ search drawer"
```

---

### Task 7: Remove Clio Grow Embed, Tighten `.htaccess` CSP, and Clean Up Clio CSS/Tests

**Files:**

- Modify: `public/partials/head-analytics.html`
- Modify: `public/css/components/sticky-cta.css`
- Modify: `public/css/responsive/general.css`
- Modify: `public/.htaccess`
- Modify: `tests/e2e/fixtures.js`
- Modify: `tests/e2e/send-a-message.spec.js`
- Delete: `tests/e2e/clio-chat.spec.js`
- Delete: `tests/e2e/clio-chat-dock.spec.js`

- [ ] **Step 1: Run `deja blame public/.htaccess` and edit the files**

- Remove lines 35–53 (`<!-- Clio Grow website chat -->` and its `<script>`) from `public/partials/head-analytics.html`.
- Remove the `iframe[src*="cliogrow.com/chat"]` blocks from `public/css/components/sticky-cta.css` and `public/css/responsive/general.css`.
- Update `public/.htaccess` line 43–44:
  - Update comment to `# Baseline CSP allowing self-hosted assets plus GA4, Calendly, Tally, and the Railway lead endpoint.`
  - Remove `https://*.clio.com`, `https://*.cliogrow.com`, `wss://*.clio.com`, and `wss://*.cliogrow.com` from every directive.
  - Add `https://webhook-server-production-a5dd89ec.up.railway.app` to `connect-src`.
- Update `tests/e2e/fixtures.js` and `tests/e2e/send-a-message.spec.js` to block `webhook-server-production-a5dd89ec.up.railway.app` instead of `grow.clio.com|cliogrow.com` (and clean up stale Clio comments).
- Delete `tests/e2e/clio-chat.spec.js` and `tests/e2e/clio-chat-dock.spec.js`.

- [ ] **Step 2: Verify zero remaining Clio Grow widget references and passing checks**

Run: `grep -rn "cliogrow\|grow\.clio\.com" public/ tests/ || echo "clean" && npm run check && npx playwright test tests/e2e/send-a-message.spec.js tests/e2e/sticky-cta.spec.js`
Expected: `clean`, `npm run check` passes, and both Playwright specs PASS.

- [ ] **Step 3: Commit Task 7**

```bash
git add public/partials/head-analytics.html public/css/components/sticky-cta.css public/css/responsive/general.css public/.htaccess tests/e2e/fixtures.js tests/e2e/send-a-message.spec.js
git rm tests/e2e/clio-chat.spec.js tests/e2e/clio-chat-dock.spec.js
git commit -m "chore(chat): remove Clio Grow widget and tighten CSP for Railway endpoint"
```

---

### Task 8: End-to-End Assistant Verification, Accessibility Scan, and Full Audit

**Files:**

- Create: `tests/e2e/assistant.spec.js`
- Modify: `cspell.json` (only if `npm run spell:check` flags genuine domain terms)

**Interfaces:**

- Verifies all Review Focus items #4 and #5 plus full user journeys:
  1. **No Clio script:** `head script[src*="grow.clio.com"]` count is 0; `#stickyMessage` renders as a `<button>` with `aria-haspopup="dialog"` on `/index.html`, `/services.html`, and `/probate.html`, and is absent on `/contact.html`, `/thank-you.html`, `/booking-confirmed.html`, and `/404.html`.
  2. **Lazy load & disclosure:** Clicking `#stickyMessage` opens `#siteAssistantDialog`, renders the automated-assistant / no-legal-advice disclosure, and sets `aria-expanded="true"`.
  3. **Page-aware topics & pricing consistency:** On `/probate.html`, the first topic is probate/trust administration; on `/index.html`, the planning topic quotes `TRUST_PACKAGE_PRICE_DISPLAY` and `TRUST_PACKAGE_COUPLE_PRICE_DISPLAY` from `pricing.js`.
  4. **FAQ search + empty-results handoff:** Typing `"Medi-Cal"` shows the Medi-Cal FAQ answer and link to `faq.html#medi-cal`; typing `"zzzznonexistent"` shows the fallback button which opens the Follow-up form with the message pre-filled.
  5. **Lead submission 200 + PII-free GA4:** Intercepting `**/api/chat-lead` returns `200 { ok: true, submissionId: "test-1" }`, asserts exact JSON body (`firstName`, `lastName`, `email`, `phone`, `serviceCode`, `topic`, `message`, `referringUrl`, `website: ""`), shows confirmation state, and asserts `window.dataLayer` received `generate_lead` with `{ method: "website_assistant", service_code, page_path }` and zero PII.
  6. **Network / 502 error resilience (Review Focus #4):** Intercepting `**/api/chat-lead` with `502` preserves all typed input values, re-enables the submit button, and displays `role="alert"` with working `contact.html#message` and `tel:+14158001795` links.
  7. **Mobile `375×812` & keyboard accessibility (Review Focus #5):** With drawer open at `375×812`, `document.documentElement.scrollWidth <= document.documentElement.clientWidth`, every visible button inside `#siteAssistantDialog` has `height >= 44`, scrolling does not dismiss the drawer, and pressing `Escape` closes the drawer and restores focus to `#stickyMessage`.
  8. **Axe-core scan:** Runs `@axe-core/playwright` with the drawer open in home, topic, and form views with zero violations (with `emulateMedia({ reducedMotion: "reduce" })` per `CLAUDE.md`).

- [ ] **Step 1: Write `tests/e2e/assistant.spec.js`**

Write all 8 test cases above using `test, expect` from `./fixtures.js` and `@axe-core/playwright`.

- [ ] **Step 2: Run `assistant.spec.js` and fix any spelling/lint/UI issues**

Run: `npx playwright test tests/e2e/assistant.spec.js`
Expected: all tests in `assistant.spec.js` PASS with zero console errors.

- [ ] **Step 3: Run full CI + audit verification suite across both runtimes**

Run:

```bash
cd webhook-server && npm test && cd ..
npm run check
npm run test:e2e
npm run build
npm run audit
```

Expected:

- `webhook-server` tests PASS.
- `npm run check` (Prettier, ESLint, htmlhint, cspell) PASSES.
- `npm run test:e2e` (including `assistant.spec.js`, `accessibility.spec.js`, `site-facts-consistency.spec.js`, `pricing-consistency.spec.js`, `sticky-cta.spec.js`) PASSES.
- `npm run build` and `npm run audit` (linkinator, pa11y, Lighthouse) PASS cleanly.

- [ ] **Step 4: Commit Task 8**

```bash
git add tests/e2e/assistant.spec.js cspell.json
git commit -m "test(assistant): add E2E, mobile, error-recovery, and axe-core tests"
```
