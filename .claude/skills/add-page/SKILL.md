---
name: add-page
description: Step-by-step workflow for adding a new static HTML page to the Michael Lehr Estate Planning site. Use when creating a new marketing, practice-area, or utility page under public/.
---

# Add a New Page

This site is plain HTML/CSS/JS compiled with Vite (`root: "public"`, output to `dist/`). Adding a page requires both creating the HTML file and registering it in `vite.config.js`—an unregistered page works in `npm run dev` but is silently omitted from `npm run build`.

## Steps

1. **Scaffold `public/<name>.html`**
   - Copy the `<head>` structure and partial includes from a comparable existing page (e.g., `public/probate.html` for practice pages):
     - Include `partials/head-analytics.html`, `partials/nav.html?NAV_CLASS_ATTR=…`, `partials/sticky-cta.html`, and `partials/footer.html` using `<!--#include:partials/<file>.html-->`. Omit `sticky-cta.html` on pages whose main content is a form, post-submit confirmation, or `404.html`.
     - Set `<link rel="canonical" href="https://www.lehr-law.com/<name>.html" />`, matching `og:url`, and `og:image`/`twitter:image` pointing to `https://www.lehr-law.com/images/og-card.jpg`. Keep `.html` extensions on canonicals and internal links.
     - Use global tokens (`{{REPLY_TIME}}`, `{{CONSULT_MINUTES}}`, `{{MEETING_OPTIONS}}`, and pricing tokens in `GLOBAL_TOKENS` in `vite.config.js`) instead of hardcoding site facts.
     - Never add a Calendly or self-booking link; all consultation CTAs (`data-cta="request-consult"`) must point to `contact.html#message`.
   - If the page needs custom CSS, add a partial under `public/css/` and `@import` it in the matching group of `public/css/styles.css`.
   - If the page references an image only in JSON-LD or an absolute URL (not in an HTML `<img>` attribute), add its filename to `STATIC_IMAGES` in `vite.config.js` (and `scripts/verify-dist.mjs`).

2. **Register in `vite.config.js` (and `scripts/verify-dist.mjs` if `noindex`)**
   - **Required:** Add `<pageKey>: resolve(import.meta.dirname, "public/<name>.html")` to `build.rollupOptions.input`.
   - **Optional:** Add `"<name>.html"` to `LLMS_PAGE_ORDER` or `LLMS_OPTIONAL_PAGES` to control its position in `llms.txt` (unlisted pages are appended automatically).
   - **If `noindex`:** Add `"<name>.html"` to `NOINDEX_PAGES` in both `vite.config.js` and `scripts/verify-dist.mjs`. If it is a private preview behind Basic Auth, also add it to `PRIVATE_PREVIEW_PAGES` in `scripts/verify-dist.mjs` and add the `<Files>` block in `public/.htaccess` (in a separate PR if `.htaccess` isolation applies).

3. **Update partials, navigation, and sitemap if needed**
   - `sitemap.xml`, `robots.txt`, and `llms.txt` are generated automatically at build time by `seoFilesPlugin` in `vite.config.js`—do not edit them by hand.
   - Update `public/partials/nav.html`, `public/partials/footer.html`, or related pages (`services.html`, `index.html`, etc.) only if the new page should appear in site navigation or cross-links. Keep the top nav at 7 items or fewer with the booking CTA last.

4. **Run copy and SEO/schema QA**
   - Follow `lehr-law-copy-qa` (`.claude/skills/lehr-law-copy-qa/SKILL.md`) to check voice, attorney-advertising rules, legal accuracy, sentence/paragraph length, and meta description length (≤155 chars rendered).
   - Follow `seo-schema-check` (`.claude/skills/seo-schema-check/SKILL.md`) to verify canonical, OG tags, `robots` meta, JSON-LD, and `sitemap.xml` consistency.
   - Add any legitimate new terms (e.g., place names or legal terms) to `words` in `cspell.json` rather than ignoring spellcheck.

5. **Add or update E2E coverage in `tests/e2e/`**
   - Add page-specific assertions or update existing specs (e.g., navigation, `services-links`, or `accessibility.spec.js` if page lists are enumerated) under `tests/e2e/`.
   - Run `npm run test:e2e` (starts its own server via `playwright.config.js`; stop any `npm run dev` in the same checkout/worktree first).

6. **Verify static checks and production build**
   - Run:
     ```bash
     npm run check && npm run build && node scripts/verify-dist.mjs --dir dist
     ```
   - Confirm zero errors before committing or opening a PR.

## When NOT to use

- Do **not** use this skill to edit copy, layout, or schema on an existing page—use `lehr-law-copy-qa`, `seo-schema-check`, or `DESIGN.md` directly.
- Do **not** use this skill for `webhook-server/` routes (such as `/approve/:itemId` or `/fee-agreement`), which live outside `public/` and the Vite build.
