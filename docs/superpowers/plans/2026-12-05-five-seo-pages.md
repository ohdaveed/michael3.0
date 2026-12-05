# Five SEO Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `estate-planning`, `living-trusts`, `probate`, `trust-administration`, `bay-area-virtual` as built, linked, tested inner pages.

**Architecture:** Hand-authored HTML in `public/` on the `services.html` shell, with copy from `docs/page-drafts/*.md`, facts as build tokens, and registration in `vite.config.js`. The e2e page lists are extended. `verify-dist.mjs` auto-discovers pages.

**Tech Stack:** Vite static build, Playwright + axe, `scripts/verify-dist.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-05-five-seo-pages-design.md`

## Global Constraints

- No commits or pushes (user instruction for this branch).
- Never hardcode the booking URL, prices, consult minutes, or meeting options; use `GLOBAL_TOKENS` names exactly (`WILL_ONLY_PRICE`, not `WILL_PRICE`).
- No "Free" in CTAs; no "remotely"; no "in person by arrangement"; any page naming Microsoft Teams also names phone and Zoom (satisfied by `{{MEETING_OPTIONS}}`).
- Do not create `public/about.html`.
- Draft copy is attorney-approved: change only what token substitution or a spec rule forces.

## Review Focus

- FAQPage JSON-LD answer text drifting from the visible answer: check by eye on each page.
- Token typo leaves an empty string (the plugin strips unknown `{{TOKEN}}`): `grep -c '{{' dist/*.html` must be 0, and the price text must be present in `dist`.
- `#fragment` links into the new pages, or `services.html#funding-checklist`, resolving: verify-dist checks fragments.
- Meta descriptions over ~160 chars or duplicate titles: verify-dist warnings.
- axe contrast on any new markup pattern: accessibility spec over all 17 pages.

---

### Task 1: Five pages + build registration

**Files:** Create `public/{estate-planning,living-trusts,probate,trust-administration,bay-area-virtual}.html`; Modify `vite.config.js` (`rollupOptions.input`, `LLMS_PAGE_ORDER`).

- [ ] Write each page per spec Design (shell, tokens, disclosures, BreadcrumbList + FAQPage + Service JSON-LD).
- [ ] Register in `vite.config.js`.
- [ ] `npm run build && node scripts/verify-dist.mjs --dir dist`. Expected: 17 pages, 0 failures, 0 warnings.

### Task 2: Internal links

**Files:** Modify `public/partials/footer.html`, `public/services.html`.

- [ ] Footer practice links → new pages; Quick Links gains `bay-area-virtual.html`.
- [ ] `services.html` "Learn more" links per practice area.
- [ ] Rebuild + verify-dist; no broken links.

### Task 3: E2E wiring

**Files:** Modify `tests/e2e/{accessibility,consultation-wording,site-facts-consistency}.spec.js` (+ any other all-inner-pages list).

- [ ] Add the 5 paths; adjust per-page expectation maps where a spec requires one entry per page.
- [ ] `npm run check && npx playwright test`. Expected: all pass.
