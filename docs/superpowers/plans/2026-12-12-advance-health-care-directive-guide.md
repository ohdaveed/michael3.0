# Advance Health Care Directive Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a California Advance Health Care Directive practice guide page that explains the document and ranks for health-care-directive searches.

**Architecture:** A Markdown draft, checked against the statute and approved by Michael, becomes a static page built the same way as `living-trusts.html`: Vite includes, `{{TOKEN}}` substitution, and JSON-LD in `<head>`. The page is registered in `vite.config.js`, so it gets into `sitemap.xml` and `llms.txt`, and three existing pages link to it.

**Tech Stack:** Plain HTML/CSS, Vite, Playwright + axe-core e2e, cspell, htmlhint.

**Spec:** `docs/superpowers/specs/2026-12-12-advance-health-care-directive-guide-design.md`

**Worktree:** `../michael3.0-ahcd`, branch `feat/advance-health-care-directive-guide`.

## Global Constraints

- Page path: `public/advance-health-care-directive.html`. Canonical: `https://www.lehr-law.com/advance-health-care-directive.html`.
- Price comes only from `{{AHCD_PRICE}}` (renders `$250+`) and `{{AHCD_PRICE_VALUE}}` (JSON-LD). It is never typed into the page.
- CTA href: `contact.html?service=ADVANCE_HEALTH_CARE_DIRECTIVE#message`, with `data-cta="request-consult"`.
- No reply time or consult length typed into the page. Use `{{REPLY_TIME}}` and `{{CONSULT_MINUTES}}`.
- Every legal statement cites a California Probate Code section that was checked on leginfo.legislature.ca.gov in this session.
- No medical advice, no outcome promises, no testimonials or `aggregateRating`, and no SimplyTrust or DIY form links.
- Copy follows `.claude/skills/lehr-law-copy-qa/SKILL.md` and antislop-copywriting.
- No `calendly` anywhere under `public/`.

## Review Focus

1. A `{{TOKEN}}` typo is silently stripped to "", leaving a blank price. Assert `$250+` is visible on the built page.
2. Invalid JSON-LD (a trailing comma, or a quoted `{{AHCD_PRICE_VALUE}}` left as a string) breaks rich results. Assert every `ld+json` block `JSON.parse`s, and that the offer price is the number 250.
3. The page works in dev but is never built (missing from `rollupOptions.input`). `npm run build` must produce `dist/advance-health-care-directive.html`, and `dist/sitemap.xml` must list it.
4. New page links render in the browser's default blue. Add the page to `inner-pages-polish.spec.js`.
5. The fade-in hides content from axe. Add the page to `accessibility.spec.js` `PAGES`, which already emulates reduced motion.

---

### Task 1: Statute-checked draft for Michael's approval

**Files:**

- Create: `docs/page-drafts/advance-health-care-directive.md`

**Interfaces:**

- Produces: the approved copy, headings and FAQ Q&As that Task 2 transcribes verbatim. Front matter keys match `docs/page-drafts/living-trusts.md`: `planned_url`, `seo_title`, `meta_description`, `primary_keyword`, `secondary_keywords`, `internal_links_to`.

- [ ] **Step 1: Verify the law.** Fetch from leginfo.legislature.ca.gov: Prob. Code §§4605, 4615, 4617 (definitions), 4659 (who may not serve as agent), 4670–4675 (formalities and witnesses, including the skilled nursing facility ombudsman rule), 4680–4685 (agent's authority and priority), 4695–4698 (revocation), 4701 (statutory form), 4800 et seq. (SoS registry). Record each fact used, with its section, in a "Sources" list at the bottom of the draft.
- [ ] **Step 2: Write the draft** following the spec's eight-part outline, 1,000–1,400 words. Front matter: `seo_title: "California Advance Health Care Directive | Michael Lehr"`, `meta_description` ≤ 160 chars that names San Francisco and the price as "from $250", and `primary_keyword: "California advance health care directive"`. FAQ: 4–6 Q&As.
- [ ] **Step 3: Copy QA.** Run the `lehr-law-copy-qa` checklist and antislop-copywriting over the draft. Fix what they find.
- [ ] **Step 4: Commit and push; open a draft PR** titled `feat(guides): advance health care directive practice guide`. The body asks Michael to approve the draft's legal statements and lists the cited sections.
- [ ] **GATE:** Michael approves (or edits) the draft. Do not start Task 2 until then. Record the approval date in the draft's front matter as `approved: YYYY-MM-DD`.

### Task 2: Build the page

**Files:**

- Create: `public/advance-health-care-directive.html` (structure copied from `public/living-trusts.html`)
- Create: `tests/e2e/advance-health-care-directive.spec.js`
- Modify: `vite.config.js` (`rollupOptions.input` key `advanceHealthCareDirective`; `LLMS_PAGE_ORDER` entry after `"living-trusts.html"`)
- Modify: `tests/e2e/accessibility.spec.js` (`PAGES`), `tests/e2e/inner-pages-polish.spec.js` (page list), `cspell.json` (`words`, only if spell:check flags real terms such as `POLST`)

**Interfaces:**

- Consumes: Task 1's approved draft.
- Produces: an element with `id="health-care-directive-guide"` on the page's `<main>` (not required by others; for anchors only). Task 3 links to `advance-health-care-directive.html`.

- [ ] **Step 1: Write the failing spec** `advance-health-care-directive.spec.js`, with tests:
  - `renders title, h1, canonical`: `title` contains `Advance Health Care Directive`; one `h1`; `link[rel=canonical]` href is the canonical above.
  - `shows the price from pricing.js`: `main` contains `$250+`.
  - `CTA requests an AHCD consultation`: at least one `a[data-cta="request-consult"][href="contact.html?service=ADVANCE_HEALTH_CARE_DIRECTIVE#message"]`.
  - `JSON-LD parses and carries FAQ and offer`: every `script[type="application/ld+json"]` parses; one has `@type` `FAQPage` with `mainEntity.length` between 4 and 6; the offer `price` or `minPrice` `=== 250`.
  - `no booking link`: page HTML does not contain `calendly`.
  - Add `"/advance-health-care-directive.html"` to `accessibility.spec.js` `PAGES` and `"advance-health-care-directive"` to `inner-pages-polish.spec.js`.
- [ ] **Step 2: Run, expect FAIL** (404): `npx playwright test advance-health-care-directive accessibility inner-pages-polish --reporter=line`.
- [ ] **Step 3: Build the page.** Four includes (`head-analytics`, `nav.html?NAV_CLASS_ATTR=…` as in living-trusts, `sticky-cta`, `footer`), canonical, OG/Twitter tags with `og-card.jpg`, JSON-LD `Service` (provider = the firm's `LegalService`, as living-trusts does) with `offers.price "{{AHCD_PRICE_VALUE}}"`, `FAQPage` and `BreadcrumbList`. Body copy transcribed from the approved draft. Register in `vite.config.js`.
- [ ] **Step 4: Run, expect PASS.** Same command as Step 2. Then run `npm run build && grep -c advance-health-care-directive dist/sitemap.xml dist/llms.txt`, which should print 1 or more for each.
- [ ] **Step 5: Commit** with `feat(guides): add advance health care directive page`.

### Task 3: Link the guide from existing pages

**Files:**

- Modify: `public/services.html` (chooser `#which-service`: add an `a.service-fee-guide-link` to the guide next to the AHCD row at about line 224; card `#health-care-directive` at about line 372: add a "Read the guide" link)
- Modify: `public/index.html` ("Just One Document" card at about line 480: link the guide in the card's `needs-guide` block, following the "Plan Ahead" card)
- Modify: `public/estate-planning.html` (AHCD `<h3>` section at about line 306: link "advance health care directive guide")
- Modify: `tests/e2e/services-links.spec.js` (add `"advance-health-care-directive.html"` to `guideHrefs`, and rename the test from "all four" to "all five practice guides")

**Interfaces:**

- Consumes: `advance-health-care-directive.html` from Task 2.

- [ ] **Step 1: Failing test.** Make the `services-links.spec.js` edit above. Add an assertion to `advance-health-care-directive.spec.js`, `linked from home and estate planning`, checking that `/index.html` and `/estate-planning.html` each have `a[href="advance-health-care-directive.html"]`.
- [ ] **Step 2: Run, expect FAIL:** `npx playwright test services-links advance-health-care-directive --reporter=line`.
- [ ] **Step 3: Add the links.** Reuse the existing classes in each spot (`service-fee-guide-link`, `needs-guide`). No new CSS.
- [ ] **Step 4: Run, expect PASS:** same command.
- [ ] **Step 5: Commit** with `feat(ia): link advance health care directive guide from services, home and estate planning`.

### Task 4: Full verification and PR ready

- [ ] **Step 1:** `npm run check && npm run test:e2e && npm run build && node scripts/verify-dist.mjs --dir dist`. All must be green, and the output goes in the PR.
- [ ] **Step 2:** Playwright screenshots of the new page at 1280 and 375 widths, with a clean console. Attach them to the PR.
- [ ] **Step 3:** Run the `seo-schema-check` repo skill against the build.
- [ ] **Step 4:** Push. Mark the PR ready only once Michael's approval is recorded. Merging deploys to Bluehost, so ask before merging, then verify the live URL returns 200 and the deployed commit.
