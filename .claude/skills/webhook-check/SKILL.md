---
name: webhook-check
description: Verifies webhook-server/ unit tests, ESLint compliance, and product-contract.json alignment with frontend and docs. Use after editing webhook-server/ code, schemas, or product-contract.json, or before opening a PR touching webhook-server/.
---

# Webhook Server Verification

`webhook-server/` is an independent CommonJS Express service (Node `22.x`) deployed to Railway, separate from the static Vite site build. Run this check after any change under `webhook-server/` or `public/js/product-contract.json`.

## Steps

1. **Run `webhook-server/` unit tests:**

   ```bash
   npm --prefix webhook-server test
   ```

   This runs `node --test lib/*.test.js server.test.js` (including `lib/lead-ack.test.js`, which asserts `REPLY_TIME` matches `public/js/reply-time.js`). If `webhook-server/node_modules` is missing, run `npm --prefix webhook-server ci` first. Do not run `npm test` at the repo root (no root `test` script exists).

2. **Check ESLint on `webhook-server/**/*.js`:**

   ```bash
   npx eslint "webhook-server/**/*.js"
   ```

   Verify all files remain plain CommonJS JavaScript (`require` / `module.exports`, no TypeScript) and that no `console.*` calls exist outside `webhook-server/scripts/` (`no-console` is enforced as an error by `eslint.config.mjs`).

3. **Verify `product-contract.json` alignment:**
   - Confirm `webhook-server/product-contract.json` and `public/js/product-contract.json` are byte-identical:
     ```bash
     cmp -s webhook-server/product-contract.json public/js/product-contract.json
     ```
   - If any product `code` or `label` changed, confirm:
     - `contract_version` was bumped in both JSON files.
     - Existing `code` keys did not change meaning and `label` values still match the Jotform forms (`public/js/jotform-embed.js` passes `services=<label>`, `webhook-server/lib/jotform.js` maps label back to code).
     - `docs/client-pipeline.md` (§3) is updated to match.

4. **Spot-check `webhook-server/` conventions on changed files:**
   - **Validation:** Inbound payloads are parsed via permissive Zod schemas in `webhook-server/lib/schemas.js` (`{ ok, data }` / `{ ok, error }`).
   - **Logging:** Handlers use `logger.child({ scope })` from `lib/logger.js` and pass contact details (names, emails, phones, message bodies, subjects) under redacted keys—never interpolated into log message strings.
   - **HTML email:** Untrusted webhook values interpolated into emails (including `mailto:` hrefs) are escaped with `escapeHtml` from `lib/html.js`.
   - **Health check:** `/` stays unthrottled so Railway health probes are never rate-limited.

5. **Report** pass/fail for tests, ESLint, `product-contract.json` parity, and any convention violations found.

## When NOT to use

- Do not use for static marketing site HTML, CSS, or copy changes (use `lehr-law-copy-qa` or `seo-schema-check`).
- Do not use for production site accessibility/performance audits (`a11y-audit`, `lighthouse-perf-audit`) or Bluehost FTPS deploy issues (`ftp-deploy-troubleshoot`).
