# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary audiences (confirmed):

- **Families planning ahead.** San Francisco households, often homeowners and parents, setting up a living trust, pour-over will and powers of attorney, frequently for the first time. Their job is to get a plan done that actually works, without needing to learn estate law.
- **Older adults, and the adult children who help them.** People planning for incapacity, care and what they leave behind. (`ELDER_LAW` is a live product code, but "elder law" is retired page wording: `scripts/verify-dist.mjs` fails the build if it appears on a non-legal page, so keep it out of page copy.)

The firm also offers probate and trust administration, but people settling an estate after a death are a secondary audience, not who the site is primarily written for.

## Product Purpose

This is the marketing site for Michael Lehr, Attorney at Law, an estate planning practice in San Francisco. It explains the services, the process and the pricing clearly enough that a visitor feels ready to reach out. Success is a consultation request sent through the Jotform form on `contact.html`. There is **one** door: the site has no self-booking, and no page links to Calendly. Michael reviews each request and emails accepted clients a scheduling link.

## Positioning

- **Michael does the work himself.** Clients deal with the attorney directly, not with a pool of associates. Copy names Michael, or "the firm" where that is intended, rather than an anonymous "we".
- **The trust gets funded, not just drafted.** The practice carries plans through deeds and asset transfers so the trust actually controls the assets ("A Trust Only Works If It's Funded"). Many firms stop once the documents are drafted.

## Operating Context

- Visitors usually arrive researching on their own, then send a consultation request. Consultations themselves are **remote only**: phone, Zoom or Microsoft Teams, per `public/js/consultation.js`, and `tests/e2e/site-facts-consistency.spec.js` fails if a page offers an in-person one. The signing ceremony is still in person at One Sansome Street, San Francisco.
- The engagement process the site describes: free initial consultation → design the plan → draft and review the documents → signing ceremony → implementation and asset transfers → ongoing support.
- Behind the site, contact-form submissions and bookings feed a Microsoft 365 "Client Pipeline" through `webhook-server/`. See `docs/client-pipeline.md`.

## Capabilities and Constraints

- Pages: 18 in `public/*.html`: home, services, process, what-to-expect, results, FAQ, contact; the four practice areas (estate planning, living trusts, probate, trust administration); bay-area-virtual; thank-you, booking-confirmed and 404 (all `noindex`); plus a legal trio (privacy, disclaimer, attorney advertising).
- Interactive tools: an estate-readiness quiz, a probate cost calculator, a trust funding checklist and an onboarding tour.
- Pricing shown publicly, all from `public/js/pricing.js`: the Complete Living Trust Package starts at **$2,495** for an individual and **$3,795** for a couple, a "starting at" figure rather than a flat price. Individual documents are priced separately ($795, $595, $395, $250, each shown with a `+`), and there is a $500 travel fee. Use "starting at" or "consultation required" wording wherever complexity varies, and never hardcode a price in a page.
- Static HTML/CSS/JS built with Vite and deployed to Bluehost over FTPS. No framework. See `CLAUDE.md`.
- Single source of truth for the reply-time promise: `public/js/reply-time.js`. Never hardcode it in a page. There is no self-booking: every consultation CTA links to the request form at `contact.html#message`.
- Analytics send codes and locations only, never names, contact details, message content or matter IDs (`public/js/analytics.js`).
- Attorney advertising rules apply: never promise outcomes, treat past results as illustrative, avoid unqualified absolutes. Substantive edits to the legal trio need lawyer approval.

## Brand Commitments

- Name: **Michael Lehr, Attorney at Law**, estate planning in **San Francisco** (spell it out in copy, and use "SF" only where space is tight).
- Voice: professional, calm and direct; plain language; address the reader as "you". Legal pages stay formal but readable.
- Copy rules and checklist: `.claude/skills/lehr-law-copy-qa/SKILL.md`.

## Evidence on Hand

- Anonymized, illustrative case studies on `public/results.html` (avoiding probate fees, a blended family, a complex trust administration).
- Credentials on the homepage, in a `<p class="about-credentials">` with a Cal Bar link. There is no "Professional Credentials" heading.
- Portrait: `public/images/michael-lehr.webp`.
- **Absent, and must not be invented:** client testimonials, third-party reviews, ratings, or `aggregateRating` schema. They may be added only if the owner publishes and substantiates them.

## Product Principles

1. **Lead with the attorney.** Every page should make it clear that Michael is the person doing the work.
2. **Finish the plan.** Present funding and follow-through as part of the service, not an afterthought.
3. **Plain over impressive.** Explain legal concepts in everyday language, and use concrete numbers where they are honest.
4. **One door, easy to find.** The consultation request is the only next step, so every page should make it obvious. Do not add a booking link: `CLAUDE.md` forbids it, and no page may link to Calendly.
5. **Claim only what can be substantiated.** Attorney advertising rules come before persuasion.

## Accessibility & Inclusion

- Older adults are a primary audience, so readable type, strong contrast and calm motion matter for real users, not just for compliance.
- Target WCAG 2.x AA. The axe suite runs over every page with no rules disabled, and pa11y runs against the production build. Respect `prefers-reduced-motion`, `prefers-contrast` and reduced transparency (see `DESIGN.md`).
