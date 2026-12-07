# Reposition as virtual practice, expose all services, unify intake flow

Branch `claude/virtual-practice-messaging-8a588d`. Worktree
`.claude/worktrees/virtual-practice-messaging-8a588d`.

## Settled decisions (do not revisit)

- **Ship the fallback copy** (David, 2026-12-07). No automation timing claim,
  no "arrives automatically". `{{REPLY_TIME}}` ("two business days") is the
  promise everywhere.
- Only accepted matters get a scheduling link. Keep every screening clause.
- Never add a booking link to a page. No "free" anywhere (a spec counts it).
- Never hardcode a price or duration; every one goes through a token.

## Constraints found in the specs (read before editing a page)

- `homepage-polish.spec.js:149` — only the hero `h1` and the `#request` `h2`
  may contain an `<em>`. The new "What do you need?" heading must not.
- `analytics.spec.js:32` — `.hero [data-cta="request-consult"]` must stay a
  single element, so the new cards go **after** the trust bar, not in `.hero`.
- `site-facts-consistency.spec.js` — `process.html` must keep the literal
  `45 minutes`, `phone, Zoom, or Microsoft Teams`, `$500 flat`,
  `10 miles of San Francisco` and `fee agreement is signed`. `remotely` is a
  banned stale word.
- `consultation-wording.spec.js:62` — never write "book a/your consult".

## Tasks

- [x] Worktree check, read CLAUDE.md / DESIGN.md / tokens / specs, write this plan
- [x] CTA label sweep: "Request a complimentary consultation" + spec updates
- [x] Homepage hero (§1), "What do you need?" cards (§2), Direct Counsel (§3)
- [x] Process page: 6 steps → 8 + closing note, and rewrite `onboarding-tour.js`
- [x] What to Expect (§6)
- [x] Services / pricing / wording sweeps (§7) incl. `vite.config.js` llms.txt
- [x] Service-tagged entry points (§8) + verify the Jotform dropdown in a browser
- [x] Nav "Results" → "Example Cases" (§9) and find the real unnamed link
- [x] `npm run check && npm run test:e2e && npm run build` + `verify-dist.mjs`
- [x] `npm run links:check`
- [x] Screenshots at 375px and 1280px
- [x] Copy QA pass with `.claude/skills/lehr-law-copy-qa/SKILL.md`
- [ ] Open the PR

## Decisions made while building

- **CTA casing: sentence case**, "Request a complimentary consultation", to
  match the 22 existing sentence-case instances. CSS uppercases the buttons, so
  the rendered casing is unchanged.
- **antislop skills are not installed in this worktree** (`.gitignore` keeps
  `.claude/` out of git, so a fresh worktree has none). Per the repo
  `CLAUDE.md` escape hatch, noted as unavailable and continued without it
  rather than inventing its rules.
- **Trust Administration reads "Upon consultation", not the longer phrase the
  brief asked for.** `.pricing-value` is `white-space: nowrap` and
  `flex: 0 0 auto` below 768px, so at 375px "Quoted after your complimentary
  consultation" needed 343px in a 288px row: it ran 71px past the row and
  collapsed the service name to zero width, and on `services.html` it gave the
  page 101px of horizontal overflow. Measured budget is 163px before
  "Administration" breaks mid-word. "Upon consultation" is Michael's own
  wording for an unpriced service and leaves the name the 139px the card's
  other rows get. The fuller sentence stays in `llms.txt`, which is prose.
- **Trust Restatement was reverted to "Upon consultation".** Changing it was
  not in the brief, and `pricing-consistency.spec.js:168` pins it to Michael's
  December 2026 fee schedule — a spec encoding his decision, so stop, not edit.
- **`sticky-cta.spec.js` resize test rewritten to cross 768px → 767px.** The
  old 1024px → 375px jump re-laid out the page under the preserved scroll
  position; with the new `needs` section it landed the viewport on a request
  button, which hides the pill by design. Every CSS media query is at 768px and
  only `sticky-cta.js` keys on 767px, so the narrow crossing changes behaviour
  without reflowing. Structural, not a copy change — flagged for David.
- **`results.html` breadcrumb follows the nav label.** Its BreadcrumbList entry
  moved with it; the title and h1 were left alone.

## Parked for Michael

- `services.html` additional-deed fee: no confirmed number, no token. Wording
  left as "may require a separate fee".
- The office address (One Sansome Street, Suite 1400) needs client
  confirmation. `TODO(address)` comments added, locations listed in the PR.

## Parked, continued

- `process.html` step 8 states a hardcoded "60-90 minutes" signing duration.
  Pre-existing and unchanged by this branch (it is on both sides of the diff);
  there is no token for it and no confirmed number to put in one.

## Brief premises that did not match the code

- **§9's unnamed homepage link does not reproduce.** All six
  `contact.html#message` links have visible text, axe reports 0 violations at
  375px and 1280px, and there are no unnamed visible links after scrolling. No
  `aria-label` was added: inventing one risks a WCAG 2.5.3 label-in-name
  failure.
- **No spec asserts the "Results" nav label.** `faq.spec.js`,
  `inner-pages-polish.spec.js` and `page-flow.spec.js` mention "Results" only
  in describe/test titles and `#faqNoResults`.
- `services.html` had a third "Consultation required" the brief did not list.
- `process.html` had six steps, not eight, and the guided tour was coupled to
  the six `#step-*` ids.
- Line numbers throughout the brief had drifted from the tree.
- **Jotform dropdown verified in a browser**: all five codes select the right
  "Service needed" option, so the `TRUST_PACKAGE` label the parallel
  `feat/one-click-approval` branch keys on matches. The two
  `product-contract.json` copies are byte-identical (`cmp`).
