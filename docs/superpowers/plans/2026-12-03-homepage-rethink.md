# Homepage rethink — 2026-12-03

Branch `feat/homepage-rethink` (worktree `../wt-homepage`). Source: the `/impeccable critique public/index.html` run of 2026-12-03 (21/32, snapshot `.impeccable/critique/2026-12-03T09-52-47Z__public-index-html.md` in the main checkout). The user approved: all six recommended commands, the "bigger rethink" scope, the suggested copy rewrites, and a split hero (text left, existing portrait right).

Kept here rather than in the root `PLAN.md`, which still holds open pricing items owned by other work.

## Checklist

- [x] **layout — message door everywhere:** `partials/nav.html` has a "Contact" link (desktop + mobile drawer) to `contact.html#contact` (that href is what `analytics.js` counts as `send_message_click`); the sticky CTA is now a dock with a round "Send Michael a message" button beside the booking pill, on every viewport. Accessibility spec passes on all 11 pages. The quiz result's message button moved to the harden step, which rebuilds that view.
- [x] **clarify — approved rewrites:** calculator CTA no longer says "at least $X" (hedged "a funded trust could help" wording; summary row relabelled; "minimum savings" gone); "Expert Protection" → "A Plan That Actually Works"; "Most Popular" → "Complete package"; case-studies heading → "Illustrative Cases. Concrete Numbers."; H1 → "Estate Planning in San Francisco, Done by Michael Himself". The §10810 "attorney + executor" label is flagged for Michael, not changed. Done: savings row reads "$X estimated" under "Estimated difference after the package's starting price"; the same "Expert Protection" banner on `faq.html` and `process.html` got the same rewrite.
- [x] **shape + distill — restructure:** split hero (text + `michael-lehr.webp`, phone number visible); Why grid folded into About (no duplicate free-consult/remote/evenings points); trust bar trimmed of duplicates; new "funded, not just drafted" section using `process.html` wording ("Michael prepares deeds and coaches you through the rest"); short "planning with a parent" note using the services Elder Law wording; `.hero::after` fade replaced with a clean edge. Mobile page measurably shorter than 9740px. Done: 9562px at 390 wide (case studies became a swipe row on ≤1024px; mobile portrait 240px); trust bar item corrected to "Phone, Teams, or In Person"; hero eyebrow dropped (the H1 now says it); `why.css` removed.
- [x] **harden — quiz + calculator:** quiz result primary = Book, secondary = Send a message, Explore = text link; focus moves to the result heading; "No" answers listed by name; guardianship question has "Doesn't apply" (not scored as a gap); calculator clamps to its max with a message, slider range matches input. Quiz/calculator specs updated in the same commits. Done differently: the slider keeps its $50K–$5M range (it is for typical estates) and its label reads "$5,000,000+" when the typed value is beyond it; Explore links now sit beside each named gap. Also fixed a pre-existing race in `send-a-message.spec.js` (frame looked up before it navigated; failed ~1 in 4 runs on main too).
- [ ] **polish:** `#estateValueInput` placeholder ≥4.5:1; `text-wrap: pretty/balance` on stragglers; case-study links ≥24px tall; sticky CTA doesn't cover copy; detector re-run.
- [ ] **verify:** `npm run check`, full e2e (scratchpad config → this worktree's Vite on :5201), `npm run build`, screenshots at 390/768/1440; re-run `/impeccable critique`.
- [ ] **ship:** PR open with CI green; **ask before merging** (deploys to Bluehost); verify live page after merge.

## Notes

- E2E here uses a scratchpad Playwright config pointed at `localhost:5201`, because `:5173` is held by another project's dev server.
- Copy must stay within `.claude/skills/lehr-law-copy-qa/SKILL.md` (no outcome promises, no invented proof).
