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
- [ ] CTA label sweep: "Request a complimentary consultation" + spec updates
- [ ] Homepage hero (§1), "What do you need?" cards (§2), Direct Counsel (§3)
- [ ] Process page: 6 steps → 8 + closing note, and rewrite `onboarding-tour.js`
- [ ] What to Expect (§6)
- [ ] Services / pricing / wording sweeps (§7) incl. `vite.config.js` llms.txt
- [ ] Service-tagged entry points (§8) + verify the Jotform dropdown in a browser
- [ ] Nav "Results" → "Example Cases" (§9) and find the real unnamed link
- [ ] `npm run check && npm run test:e2e && npm run build` + `verify-dist.mjs`
- [ ] `npm run links:check`
- [ ] Screenshots at 375px and 1280px
- [ ] Copy QA pass with `.claude/skills/lehr-law-copy-qa/SKILL.md`
- [ ] Open the PR

## Decisions made while building

- **CTA casing: sentence case**, "Request a complimentary consultation", to
  match the 22 existing sentence-case instances. CSS uppercases the buttons, so
  the rendered casing is unchanged.
- **antislop skills are not installed in this worktree** (`.gitignore` keeps
  `.claude/` out of git, so a fresh worktree has none). Per the repo
  `CLAUDE.md` escape hatch, noted as unavailable and continued without it
  rather than inventing its rules.

## Parked for Michael

- `services.html` additional-deed fee: no confirmed number, no token. Wording
  left as "may require a separate fee".
- The office address (One Sansome Street, Suite 1400) needs client
  confirmation. `TODO(address)` comments added, locations listed in the PR.

## Brief premises that did not match the code

Recorded here as they are confirmed, and reported in the PR body.
