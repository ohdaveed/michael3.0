# Site Information Architecture Cleanup Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Tick a box, commit, and push after each task.

**Goal:** Stop repeated facts drifting apart across pages, and tidy the two remaining structure problems from the 2026-12-03 IA review: the duplicated "funded" heading on the home page, and how hard `what-to-expect.html` is to find.

**Architecture:** Repeated facts become build-time tokens in `vite.config.js` `GLOBAL_TOKENS` (the existing `{{REPLY_TIME}}` / `{{TRUST_PACKAGE_PRICE}}` pattern), each read from one module under `public/js/`. A Playwright consistency spec fails the build if a stale variant reappears. Everything else is small HTML/copy edits.

**Tech Stack:** Static HTML/CSS/ESM via Vite; Playwright e2e.

## Review findings this plan answers

Corrected after reading the pages, so this list is narrower than the first chat answer:

| #   | Finding                                                                                                                                                                                                                                       | Status                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The same facts are typed out on many pages and drift: consultation length (fixed by #92 on 3 pages) and meeting options (fixed by #94 on 3 places). Business hours and "no extra charge" are next in line.                                    | Task 1                                                                                                                                                                    |
| 2   | Home page and services page both have the h2 "A Trust Only Works If It's Funded". The home section is already the right shape (summary plus link to `services.html#funding-checklist`); only the duplicated heading is wrong.                 | Task 2                                                                                                                                                                    |
| 3   | `what-to-expect.html` is reachable only from `thank-you.html`, `process.html` and the footer. It is a post-contact prep page with content found nowhere else (checklist, privacy note), so it stays a page. It needs links where people book. | Task 3                                                                                                                                                                    |
| 4   | Services overview grid sat at the bottom of a long page.                                                                                                                                                                                      | Dropped: PR #100 adds a section sub-nav and repurposes the grid as "Probate, Administration & Starting Fees". Re-check after #100 merges; reopen only if still a problem. |
| 5   | "About" is a home-page anchor (`/#about`), not a page.                                                                                                                                                                                        | Decision needed (see below). Not scheduled.                                                                                                                               |

## Prerequisite

- [x] **PR #100 (`feat/services-ux`, another session) is merged or closed.** It rewrites `services.html`, edits `index.html` and adds price tokens to `vite.config.js`, which Tasks 1 and 2 also touch. Note: #100 branched before #98 and still contains the services-page "Next steps" section that #98 removed; that conflict is #100's to resolve. Start Task 1 from a `main` that includes #100's token pattern and `tests/e2e/pricing-consistency.spec.js`.

## Global constraints

- One PR per task; each merge to `main` deploys to Bluehost, so ask before merging.
- Facts come from one module each; HTML references them only as `{{TOKEN}}`. Never retype a tokenised fact in a page.
- Copy follows `lehr-law-copy-qa`: no absolute claims, no em dashes in new copy.
- `npm run check` passes; CI e2e (including the axe scan of every page) passes. Local e2e needs `npx playwright install chromium` first.
- Verify each deploy on the live site: status 200, the new text present, console clean apart from the GA beacon.

## Task 1: Shared facts as tokens, with a consistency test

**Files:** `public/js/consultation.js` (new), `vite.config.js`, every page that states a fact below, `public/js/onboarding-tour.js`, `tests/e2e/site-facts-consistency.spec.js` (new).

- [x] Inventory every occurrence with `grep -rniE '45[ -]?(to|-)?[ -]?(60)?[ -]?min|minute consult|Microsoft Teams|evening|weekend|no extra charge' public` and record the list in the PR description.
- [x] Create `public/js/consultation.js` exporting `CONSULT_MINUTES = 45`. Register `{{CONSULT_MINUTES}}` in `GLOBAL_TOKENS` and replace each "45" in a consultation-length phrase. The tour lives in JS, so it imports the constant directly.
- [x] Meeting options read differently by sentence position ("Phone, Microsoft Teams, or in person" / "by phone, on Microsoft Teams, or in person"), so do not tokenise the phrase. Instead the spec asserts that stale variants are absent.
- [x] Add `tests/e2e/site-facts-consistency.spec.js`, modelled on `pricing-consistency.spec.js`: load every page in `LLMS_PAGE_ORDER` plus the tour text and assert none contains `45-60`, `45 to 60`, `Zoom`, `Google Meet`, `remotely`, or `your home, or remote`.
- [x] Prove the spec bites: temporarily reintroduce "45-60 minutes" in one page, watch the spec fail, revert.
- [x] Done when: CI green, spec present, `grep -rn '45-60\|Zoom\|Google Meet' public` returns nothing, live pages show the unchanged visible text.

## Task 2: Distinct heading for the home-page funding section

**Files:** `public/index.html` (the `#funded-heading` h2 only).

- [ ] Retitle the home h2 so it no longer repeats the services h2. It should state the action (moving assets into the trust) and keep the existing link to `services.html#funding-checklist`. Run the wording through `lehr-law-copy-qa`.
- [ ] Check that `aria-labelledby="funded-heading"` and any analytics hooks still resolve (`grep -rn funded-heading public tests`).
- [ ] Done when: `grep -c "A Trust Only Works If It" public/index.html` is 0, the services page still has it, and CI is green.

## Task 3: Link "How to prepare" where people book

**Files:** `public/contact.html` (booking header), `public/process.html` (step 1).

- [ ] Contact page: add a "How to prepare for your consultation" text link to `what-to-expect.html` under the booking header paragraph.
- [ ] Process step 1: add the same link beside "Book this consultation".
- [ ] Do not add it to the nav; the page is for people who have already reached out.
- [ ] Done when: `grep -l 'what-to-expect.html' public/*.html` includes `contact.html` and `process.html`, and CI is green.

## Decisions needed (not scheduled)

- **Standalone About page.** Today "About" scrolls to `/#about`. A page would give search engines and shared links a target for Michael's bio, but it means new copy for Michael to approve. Recommendation: defer until there is more bio content than the home section holds.
- **Typical timeline on the process page** ("about N weeks from first call to signing"). Needs Michael's number; the listed steps add up to roughly 3 to 5 weeks plus the signing meeting.
