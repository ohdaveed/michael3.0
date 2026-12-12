---
name: pre-pr
description: Runs the exact pre-PR verification suite for michael3.0 based on changed files (`git diff --name-only`). Use before opening a PR, pushing a branch, or declaring multi-file changes ready for review.
---

# Pre-PR Verification

`npm run check` only runs the static gate (Prettier, ESLint, htmlhint, cspell), and there is no root `npm test` script. CI runs the static gate, Vite build, dist verification, Playwright E2E, and `webhook-server` tests separately depending on what changed.

## Steps

1. **Inspect changed files** against `origin/main` (or `HEAD` for uncommitted work):

   ```bash
   git diff --name-only origin/main...HEAD
   git status --short
   ```

2. **Always run the static gate** at the repo root:

   ```bash
   npm run check
   ```

   If `package.json` or `package-lock.json` changed, also verify CI's npm 10 lockfile compatibility:

   ```bash
   npm exec --package=npm@10 -- npm ci --dry-run
   ```

3. **Run the build and dist verification** when `public/`, `vite.config.js`, `package.json`, `scripts/`, or `.github/` changed:

   ```bash
   npm run build && node --test scripts/verify-dist.test.mjs && node scripts/verify-dist.mjs --dir dist
   ```

4. **Run Playwright E2E** when `public/`, `vite.config.js`, or `tests/` changed:

   ```bash
   npm run test:e2e
   ```

   Stop any running `npm run dev` in this checkout/worktree first so Playwright's `webServer` can bind `:5173`.

5. **Run `webhook-server/` tests** when anything under `webhook-server/` changed:

   ```bash
   cd webhook-server && npm ci && npm test
   ```

   (Use `npm test` directly if `webhook-server/node_modules` is already current.) Also verify `webhook-server/product-contract.json` and `public/js/product-contract.json` remain byte-identical if either was touched.

6. **Check `antislop` if UI, copy, or code comments changed:**
   - Read `.claude/skills/antislop/SKILL.md` (and the relevant sub-skill listed in `CLAUDE.md` under `## antislop`: `antislop-ui`, `antislop-copywriting`, `antislop-human`, `antislop-layoutmobile`, `antislop-code`).
   - Follow the core's "Two Usage Modes" section; if a listed `SKILL.md` is missing in a fresh worktree, note it is unavailable or install via `npx antislop-ai` rather than inventing rules.

7. **Report** each check run, its pass/fail status, and any skipped checks (with the reason, e.g., no `webhook-server/` changes). Do not claim a green PR if any applicable check failed or was skipped.

## When NOT to use

- For read-only codebase research, planning, or mid-task single-file edits where full verification is premature.
- For targeted domain audits that have their own skills: use `lehr-law-copy-qa` for marketing/legal copy review, `seo-schema-check` for canonical/OG/JSON-LD consistency, `a11y-audit` for pa11y, `lighthouse-perf-audit` for Lighthouse scores, or `image-asset-optimize` for `public/images/`.
