# Homepage critique round 2 (2026-12-03)

Source: `/impeccable critique public/index.html` after #84, scored 22/32. Snapshot in
`.impeccable/critique/2026-12-03T10-37-52Z__public-index-html.md` (local, not committed).
User picked: quiz + message flow first, calm next steps (no score), all 5 issues.

Worktree `../wt-home2`, branch `feat/homepage-critique-2`.

## Decisions

- **No new claims.** Booking note reuses `what-to-expect.html` (free, 45–60 minutes, no
  obligation); the pricing card's deed line reuses `services.html` ("One deed transfer is
  included with the Complete Living Trust Package").
- **No first-person quote from Michael.** A quote he never gave would be fabricated, so About
  stays in third person.
- **"Send Michael these numbers" is reworded, not wired.** Carrying the estate value needs a new
  hidden field on Tally form `4ax92A` plus a publish; out of scope here. Same for quiz gap codes.
- **No thousands separators in the calculator field.** It is `type="number"`, which cannot show
  commas; the slider label already echoes the typed value formatted ("$1,500,000").

## Checklist

- [x] **clarify + harden, quiz:** Q2 (review) and a new funding question appear only after "Yes"
      to Q1; beneficiaries question folded into the funding one; no score, calm heading, each gap
      says what Michael would do; Back button; progress reads "Question n of N" with N updating.
      `quiz.spec.js` updated.
- [x] **harden, calculator:** empty field uses the slider's value; soft link reads "Prefer to write
      first? Send Michael a message →"; CTA label is "Book a Free Consultation" in both branches.
      `probate-calculator.spec.js` updated.
- [x] **distill:** eyebrow labels dropped where the h2 says it (Quiz, About, Case Studies, Pricing);
      About retitled; parent note moved above pricing; trust bar drops the h1 duplicate.
- [x] **bolder:** Pricing h2 and the CTA banner h2 (index, faq, process) rewritten around the
      funded plan.
- [x] **clarify, pricing + booking:** package card leads with the deed transfer; Pour-Over Will and
      HIPAA explained inline; "Get Started"/"Discuss Your Needs" become the two standard labels;
      one line under the hero buttons with the consultation facts and the new-tab note.
- [x] **polish:** hero phone link ≥44px tap height; swipe hint on the case-study row ≤1024px;
      "Retake" more visible; "AND" → "and"; detector re-run.
- [x] **verify:** `npm run check`, full e2e, `npm run build`, screenshots 390/1440.
- [ ] **ship:** PR, CI green, **ask before merging** (deploys), verify live.

## Outcome

Distill, bolder, clarify and polish landed as one commit, because they edit the same lines of
`index.html`. Detector at 1440: 10 findings down to 6 (kicker labels 5 → 1, the remaining one is
the pricing badge); italic serif and cream are DESIGN.md choices. Mobile page 9,638px (was 9,586).
check, build and 59/59 e2e pass locally.
