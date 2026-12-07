# Intake Questionnaire Webhook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A questionnaire submission marks its Client Pipeline row `IntakeReceived`, idempotently, and surfaces a submission it cannot match.

**Architecture:** One new route in `server.js` modelled on `/webhooks/jotform`, delegating to a new `lib/intake-receipt.js` that owns the matching, locking and ledger logic. Matching reads a hidden `lead_id` from `rawRequest` via the existing `indexByName` helper, falling back to `findOpenItemByEmail`. No filing into `01 Intake`: that folder does not exist at `Consult Held`.

**Tech Stack:** Node 22, CommonJS, Express 4, zod, pino, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-07-intake-questionnaire-webhook-design.md`

## Global Constraints

- CommonJS (`require` / `module.exports`); plain JavaScript, no TypeScript.
- No `console.*` in `webhook-server/` outside `scripts/` (ESLint error).
- Never interpolate a name, email, phone or answer into a log message string; `lib/logger.js` redacts by key name only.
- The route must be inert when unconfigured: merging redeploys Railway.
- Reuse `createItemLock`, `createPipelineActivityClient` and `createSharepointClient`; add no new dependency.
- Do not edit any Jotform form. The hidden field and webhook URL are manual steps.

## Review Focus

1. **Duplicate delivery.** Jotform retries; the same `submissionID` must not write twice. Pinned in Task 3, Step 1.
2. **`lead_id` names a row that no longer exists.** Graph returns 404; expect the unmatched path, not a 500. Pinned in Task 3, Step 7.
3. **Neither `lead_id` nor a usable email.** Expect the `[NEEDS MANUAL ENTRY]` notice and a 200. Pinned in Task 3, Step 5.
4. **A payload from some other form.** Expect a rejection, as `/webhooks/jotform` does for an unknown `formID`. Pinned in Task 4, Step 3.
5. **`lead_id` arrives non-numeric** (a client edits the URL). Expect it treated as absent rather than passed to Graph. Pinned in Task 2, Step 1.
6. **The SharePoint columns do not exist yet.** Graph answers the PATCH with 400, not 404. Expect an error log and an alert to Michael, never a silent loss. Pinned in Task 3, Step 7.
7. **A 14-page submission exceeds the 100kb body limit** sized for the short request form. Expect it parsed, not a 413. Pinned in Task 4, Step 1.

---

### Task 1: `lead_id` prefill on the invite URL

**Files:**

- Modify: `webhook-server/lib/intake-invite.js` (`PREFILL_PARAMS`, `buildIntakeInviteUrl`)
- Modify: `webhook-server/lib/stage-engine.js` (pass `pipelineItemId: item.id` at both `buildIntakeInviteUrl` call sites)
- Test: `webhook-server/lib/intake-invite.test.js`, `webhook-server/lib/stage-engine.test.js`

**Interfaces:**

- Consumes: nothing.
- Produces: `buildIntakeInviteUrl(formUrl, { firstName, lastName, email, phone, pipelineItemId })` sets `lead_id` when `pipelineItemId` is given and leaves the URL otherwise unchanged.

- [ ] **Step 1: Write the failing tests** in `lib/intake-invite.test.js`

```js
test("buildIntakeInviteUrl carries the pipeline item id as lead_id", () => {
  const url = new URL(
    buildIntakeInviteUrl("https://form.jotform.com/1", { pipelineItemId: 42 }),
  );
  assert.equal(url.searchParams.get("lead_id"), "42");
});

test("buildIntakeInviteUrl omits lead_id when no item id is given", () => {
  const url = new URL(
    buildIntakeInviteUrl("https://form.jotform.com/1", { email: "a@b.com" }),
  );
  assert.equal(url.searchParams.has("lead_id"), false);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd webhook-server && node --test lib/intake-invite.test.js`
Expected: FAIL, `lead_id` is null.

- [ ] **Step 3: Add `pipelineItemId: "lead_id"` to `PREFILL_PARAMS`**

The existing loop skips falsy values, so the omission case needs no branch.

- [ ] **Step 4: Pass `pipelineItemId: item.id` in `stage-engine.js`**

Both call sites: the questionnaire URL and the SSN form URL. Add two `stage-engine.test.js` assertions:

```js
// the emailed questionnaire link contains lead_id=<item id>
// an item whose Stage equals PreviousStage with IntakeReceived newly true sends no invite
```

The second pins the existing self-update guard (`fields.Stage === fields.PreviousStage`), which is what stops Task 3's PATCH from re-triggering `handleConsultHeld` and emailing the questionnaire to someone who just submitted it.

- [ ] **Step 5: Run the suite**

Run: `cd webhook-server && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add webhook-server/lib/intake-invite.js webhook-server/lib/intake-invite.test.js webhook-server/lib/stage-engine.js webhook-server/lib/stage-engine.test.js
git commit -m "feat(webhook-server): carry the pipeline item id into the questionnaire link"
```

---

### Task 2: Read `lead_id` and email from a questionnaire payload

**Files:**

- Modify: `webhook-server/lib/jotform.js`
- Test: `webhook-server/lib/jotform.test.js`

**Interfaces:**

- Consumes: the existing module-private `indexByName(rawRequest)`.
- Produces: `normalizeIntakeSubmission(rawRequest)` returning `{ leadId, email }`, where `leadId` is a positive integer or `null`, and `email` is a trimmed string or `""`; and `formIdFromUrl(url)` returning the numeric id in the URL path or `""`.

- [ ] **Step 1: Write the failing tests** in `lib/jotform.test.js`

```js
test("normalizeIntakeSubmission reads lead_id and email", () => {
  const out = normalizeIntakeSubmission({
    q7_lead_id: "42",
    q3_emailaddress: " a@b.com ",
  });
  assert.deepEqual(out, { leadId: 42, email: "a@b.com" });
});

test("normalizeIntakeSubmission treats a non-numeric lead_id as absent", () => {
  assert.equal(
    normalizeIntakeSubmission({ q7_lead_id: "../../etc" }).leadId,
    null,
  );
});

test("normalizeIntakeSubmission tolerates a payload with neither field", () => {
  assert.deepEqual(normalizeIntakeSubmission({}), { leadId: null, email: "" });
});

test("formIdFromUrl reads the id out of a questionnaire link", () => {
  assert.equal(
    formIdFromUrl("https://form.jotform.com/263405479823060"),
    "263405479823060",
  );
  assert.equal(formIdFromUrl("not a url"), "");
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd webhook-server && node --test lib/jotform.test.js`
Expected: FAIL, `normalizeIntakeSubmission is not a function`.

- [ ] **Step 3: Implement `normalizeIntakeSubmission(rawRequest)` and `formIdFromUrl(url)` in `lib/jotform.js` and export both**

Accept the id only when `/^\d+$/` matches the trimmed value, so a hand-edited URL cannot reach Graph. The questionnaire's email unique name is `emailaddress`, matching `PREFILL_PARAMS`.

`formIdFromUrl` exists so the route can check `formID` against `INTAKE_FORM_URL` instead of a second env var. That link already changed once (`263358336012049` to `263405479823060`); a separate `INTAKE_FORM_ID` to keep in sync would silently 400 every submission after the next change. Return `""` on anything unparseable rather than throwing.

- [ ] **Step 4: Run and commit**

Run: `cd webhook-server && node --test lib/jotform.test.js`
Expected: PASS.

```bash
git add webhook-server/lib/jotform.js webhook-server/lib/jotform.test.js
git commit -m "feat(webhook-server): read lead_id and email from a questionnaire payload"
```

---

### Task 3: The receipt core

**Files:**

- Create: `webhook-server/lib/intake-receipt.js`
- Test: `webhook-server/lib/intake-receipt.test.js`

**Interfaces:**

- Consumes: `createSharepointClient()` (`getPipelineItem`, `findOpenItemByEmail`, `updatePipelineItem`), `createPipelineActivityClient()` (`findSuccessByEventKey`, `recordActivity`), `createItemLock()` (`withItemLock`), `mailer.sendEmail`.
- Produces: `createIntakeReceipt({ sharepoint, activity, itemLock, mailer, michaelEmail, logger })` returning `{ recordIntakeReceived({ leadId, email, submissionId }) }`, which resolves to `{ outcome }` where `outcome` is one of `"recorded"`, `"duplicate"`, `"unmatched"`, `"failed"`.

`itemLock` is **required, not defaulted**. `server.js:203` already builds one `createItemLock()` and injects it into the stage engine; pass that same instance. A fresh lock (the `lib/booking-approval.js:25` default) would not serialize against the stage engine's writes to the same item.

Event key: `intake-received:<submissionId>`. Event type: `Intake Received`.

**Order matters:** resolve the item first, then take the lock, then check the event key inside it, then update and record. Checking the key before the lock lets two concurrent deliveries both pass it.

- [ ] **Step 1: Write the failing tests** in `lib/intake-receipt.test.js`

Stub every collaborator. Cover, one test each:

```js
// returns "recorded": sets IntakeReceived true + IntakeReceivedAt ISO, records activity once
// returns "duplicate" when findSuccessByEventKey resolves truthy: no update, no second activity row
// returns "unmatched" with no leadId and no email: emails michaelEmail, subject contains "[NEEDS MANUAL ENTRY]"
// returns "unmatched" when the email is set but the token is missing or unusable (see the spec's
//   2026-12-07 amendment: there is no lookup by email address)
// an unmatched notice contains no client email in its body
// getPipelineItem rejecting with err.status 404 yields "unmatched", not a throw
// updatePipelineItem rejecting with err.status 400 (columns absent) yields "failed", logs at
//   error and alerts michaelEmail; the submission id is in the alert
// the event-key check runs INSIDE withItemLock, not before it
// the lock is the injected instance: withItemLock is called on it, and no lock is constructed
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd webhook-server && node --test lib/intake-receipt.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the happy path**

`updatePipelineItem(itemId, { IntakeReceived: true, IntakeReceivedAt: new Date().toISOString() })`, then `recordActivity({ pipelineItemId, eventType: "Intake Received", eventKey, summary, outcome: "Success" })`. `recordActivity` hardcodes `actorOrFlow: "stage-engine"`; leave it rather than widen that signature.

- [ ] **Step 4: Implement the duplicate check inside the lock**

Within `withItemLock`, call `findSuccessByEventKey(eventKey)` and return `{ outcome: "duplicate" }` when it resolves truthy, before any write.

- [ ] **Step 5: Implement the unmatched path**

Email `michaelEmail` with `[NEEDS MANUAL ENTRY]` in the subject and the submission id in the body. The body carries no client contact detail; the submission is retrievable in Jotform by id.

- [ ] **Step 6: Take `withItemLock(itemId, fn)` around the key check, the update and the record**

- [ ] **Step 7: Handle Graph failures by status**

`err.status === 404` on the lookup means the row is gone: return `"unmatched"`. Any other Graph error (notably a **400 from `updatePipelineItem` when the `IntakeReceived` columns do not yet exist**) returns `"failed"`, logs at error with the status only, and alerts Michael with the submission id so the answer is recoverable from Jotform. Never swallow it: an unreported failure here loses a completed questionnaire silently.

- [ ] **Step 8: Run and commit**

Run: `cd webhook-server && npm test`
Expected: PASS.

```bash
git add webhook-server/lib/intake-receipt.js webhook-server/lib/intake-receipt.test.js
git commit -m "feat(webhook-server): record questionnaire receipt on the pipeline item"
```

---

### Task 4: The route

**Files:**

- Modify: `webhook-server/server.js`, `webhook-server/.env.example`, `webhook-server/README.md`
- Modify: `docs/intake-form-handoff.md` (manual Jotform and SharePoint steps)
- Test: `webhook-server/server.test.js`

**Interfaces:**

- Consumes: `createIntakeReceipt` from Task 3, `normalizeIntakeSubmission` and `formIdFromUrl` from Task 2, the existing `parseJotformWebhook`, `rejectBadBody` and `webhookLimiter`.
- Produces: `POST /webhooks/jotform-intake?token=<secret>`.

- [ ] **Step 1: Write the failing tests** in `server.test.js`

```js
// 401 on a wrong token
// 404 on the route when the secret is absent from createApp options (never registered)
// 400 on a non-multipart body
// 400 when formID does not match the id in INTAKE_FORM_URL
// 200 + {ok:true} on a valid payload, and recordIntakeReceived called with the parsed lead id
// 200 on the unmatched path, so Jotform stops retrying
// a ~400kb rawRequest (14 pages of answers) parses rather than returning 413
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd webhook-server && node --test server.test.js`
Expected: FAIL, 404 on the new path.

Follow the existing pattern: `server.test.js:6` imports `createApp` and the test at `server.test.js:2035` ("approve routes 404 when approval is not configured") already covers conditional registration this way, so config comes through `createApp` options rather than module-load env.

- [ ] **Step 3: Register the route**

Copy the token comparison (`crypto.timingSafeEqual` over equal-length buffers), `rejectBadBody` and the `formData()` parse from `/webhooks/jotform`. Guard the whole registration behind `JOTFORM_INTAKE_WEBHOOK_SECRET` being set, as `/approve` is. Compare `formID` against `formIdFromUrl(INTAKE_FORM_URL)`; reject a mismatch with 400.

**Raise the body limit for this route only:** `express.raw({ type: "multipart/form-data", limit: "1mb" })`. The 100kb on `/webhooks/jotform` was sized for the short request form; this questionnaire is 14 pages with Configurable List fields, and a 413 would lose a completed questionnaire with no record of it. Leave the other routes at 100kb.

- [ ] **Step 4: Report it in the startup log**

Follow the existing `ssnForm: <bool>` style: `intakeWebhook: <bool>`.

- [ ] **Step 5: Document it**

`.env.example` and the README's env table get `JOTFORM_INTAKE_WEBHOOK_SECRET` (no `INTAKE_FORM_ID`: the id comes from `INTAKE_FORM_URL`). The README gets a "Configure the questionnaire webhook" section mirroring the Jotform one, including that the token lives in the URL and rotates with the Railway variable.

`docs/intake-form-handoff.md` gains four manual steps, none of which this repo can do:

1. Add a hidden field with unique name `lead_id` to form `263405479823060`.
2. Add the webhook URL with its token to that form.
3. **Create the `IntakeReceived` (Yes/No) and `IntakeReceivedAt` (Date and time) columns on the Client Pipeline list.** They appear in `docs/client-pipeline.md` §4.1 but nowhere in code or the README, so the live list almost certainly lacks them, and without them every PATCH answers 400. Internal names must match exactly.
4. Set `JOTFORM_INTAKE_WEBHOOK_SECRET` in Railway (David's go-ahead, read back, then a live health check).

- [ ] **Step 6: Verify the whole change**

Run: `cd webhook-server && npm test`
Expected: PASS.
Run: `npx eslint webhook-server` from the repo root.
Expected: clean.
Run: `git diff --name-only origin/main...HEAD`
Expected: only `webhook-server/` and `docs/`.

- [ ] **Step 7: Commit**

```bash
git add webhook-server/server.js webhook-server/server.test.js webhook-server/.env.example webhook-server/README.md docs/intake-form-handoff.md
git commit -m "feat(webhook-server): add the questionnaire receipt webhook"
```
