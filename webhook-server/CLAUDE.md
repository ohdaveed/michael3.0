# webhook-server/CLAUDE.md

Loads when working under `webhook-server/`. Repo-wide rules (cross-file contracts, the Railway deploy, worktrees) stay in the root `CLAUDE.md`. Before committing or opening a PR that touches this directory or `product-contract.json`, run `/webhook-check`.

## Tests

Node's built-in test runner. Each module is colocated with its tests, `lib/<name>.js` + `lib/<name>.test.js`, plus `server.test.js`. Follow that colocation when adding a module.

## Conventions

- **Validation** — inbound Tally / Calendly / Graph payloads are parsed by the zod schemas in `lib/schemas.js`, which return `{ ok, data }` or `{ ok, error }` rather than throwing. Add fields there, not as inline checks in the handler. The schemas stay permissive about keys the handlers do not read: Tally and Calendly add fields on their own schedule, and rejecting an unrecognised one would break the integration.
- **Logging** — `lib/logger.js` exports a pino instance; handlers use `logger.child({ scope })` in place of the old `[tally]`-style prefixes. Its `redact` list is a privacy control, not formatting: client names, emails, phones, message bodies, and email subjects (which are built from the lead's name) must be logged under one of those key names so they are censored. Do not add `console.*` to the service; the exceptions are the operator-facing CLIs in `scripts/` (`send-lead-ack.js`, `calendly-webhook.js`).

  **Never interpolate contact details into a log message string.** The redactor only sees structured keys, so anything embedded in the text sails straight through. This is why `syncPipelineSafely` takes the lead's email as a separate argument from its context label — the label is logged, the email is redacted, and the alert email to Michael still names the client.

- **HTML email** — everything interpolated into an email template is untrusted webhook input. Escape it with `escapeHtml` from `lib/html.js`, including values that land in an attribute (the `mailto:` href).
- **Graph calls** — `graphFetch` retries 429/503/504 honouring `Retry-After` with a capped exponential fallback, and attaches `err.status`. Branch on the status code rather than pattern-matching an error message.
- **Body parsing** — `express.json({ limit: "100kb", verify })` captures `req.rawBody` as a string for the Calendly HMAC. Keep it a string if that middleware is ever touched. Malformed JSON returns an explicit 400. `/webhooks/jotform` instead parses `multipart/form-data` with a route-level `express.raw({ limit: "100kb" })` and reuses the same JSON body-error handler (`rejectBadBody`). `/webhooks/jotform-intake` does the same with a `1mb` limit.
- **Rate limiting** — `webhookLimiter` on `/webhooks`, `/approve`, `/decline` and (in Clio setup mode only) `/oauth/clio`, and a separate `chatLimiter` on `/api/chat-lead`. The health check at `/` must stay unlimited; Railway probes it continuously.
