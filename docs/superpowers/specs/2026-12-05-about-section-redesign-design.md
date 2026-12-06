# About section redesign (homepage `#about`)

Small change. Short design.

## Intent

The current "One Attorney, Start to Finish" section splits the reader's attention between a dense two-paragraph narrative on the left and a résumé-style credentials box on the right. The goal is more consultation bookings: lead with what the client gets, make the section scannable, and turn the credentials into proof rather than a CV.

## Goals / non-goals / anti-goals

- **Goals:** a client-outcome headline, three scannable benefit blocks, and a one-line credentials bar.
- **Non-goals:** no new CTA button in this section (the hero, sticky CTA, and booking sections already carry it), and no changes to the existing homepage trust bar (`index.html:366`).
- **Anti-goals:** losing the internal links to the five service pages, repeating the trust bar's claims a section later, or typing out meeting options or the reply time instead of using tokens.

## Constraints

- Michael is a one-person practice (confirmed by the owner on 2026-12-05), so "no hand-offs to associates or paralegals" and "every decision, signature, and asset transfer" are literally true and pass the copy QA rule against absolute claims.
- Meeting options must come from `{{MEETING_OPTIONS}}` (`public/js/consultation.js`).
- The trust bar directly above already says "Work directly with Michael" and "20+ years guiding Bay Area families." The credentials line therefore carries only the license number, good standing, and the J.D. "20+ years" moves into the lead.
- Keep the `id="about"` anchor (nav link `/#about` and several E2E specs scroll to it).
- Follow DESIGN.md tokens: `--cream-light` background, `--serif` headings, gold accents.

## Approaches

- **A. One column, three benefits side by side (chosen).** Heading and lead, then a 3-up benefit grid, then a slim credentials line. This is the only option that removes the split attention.
- B. Keep the two columns and swap their contents. This is less CSS, but it keeps the split attention that motivated the change.
- C. Change only the copy. This is the cheapest option, but it leaves the layout problem in place.

The owner picked A.

## Design

**Markup** (`public/index.html`, replaces lines ~431–487):

```
section.about#about
  .container
    h2.section-title   Direct Counsel, From First Draft to Final Deed
    p.about-lead       (lead copy below)
    ul.about-benefits  3 × li > h3 + p
    p.about-credentials  State Bar of California #235888 · Member in good standing · J.D., New College of California School of Law
```

Keep the existing `animate delay-N` classes on the heading, lead, list, and credentials line.

**Copy (draft; final wording is checked against `lehr-law-copy-qa`):**

- **Lead:** No hand-offs to associates or paralegals. When you [plan your estate](estate-planning.html) with Michael Lehr, you work directly with a San Francisco attorney with more than 20 years of experience on every decision, signature, and asset transfer, whether you meet at his Financial District office or through [Bay Area virtual planning](bay-area-virtual.html) across all six surrounding counties.
- **One-on-One Guidance:** Michael handles your plan himself, from the first consultation through funding your [Living Trust](living-trusts.html), and through [trust administration](trust-administration.html) or [probate](probate.html) when a family member dies.
- **Plain-English Clarity:** A walkthrough of every document, so you know how each one protects your family. (Renamed from "Jargon-Free": `consultation-wording.spec` allows "free" once sitewide.)
- **Flexible Scheduling:** Meet by {{MEETING_OPTIONS}}, including evenings and weekends, at no extra charge.

**CSS:**

- `css/sections/about.css`: drop the 2-column `.about-grid`. Add `.about-lead` (max-width about 40em), `.about-benefits` (3-column grid with the `2rem` gap, h3 in the `--serif` 1.3rem card-heading style), and `.about-credentials` (a small single line with a gold top rule or left accent; separators are `aria-hidden` middots).
- `css/responsive/general.css`: update the `.about-grid` rules at the tablet and 768px breakpoints so `.about-benefits` stacks to one column.
- `.credentials` (`css/sections/credentials.css`) is used only here. Delete the file and its `@import` in `styles.css`, and update the import count in CLAUDE.md (47 → 46).
- Update DESIGN.md wherever it lists About as a 2-column editorial split or names `.credentials`.

## Verification

`npm run check`, `npm run build`, `npm run test:e2e` (the axe spec covers contrast on the new line). Then check the section visually at 375px, 768px, and 1280px.

## Left to the builder

The exact visual treatment of the credentials line (a top rule or a left accent), whether the h3s get a small icon (default: no), and the final copy polish within the copy QA rules.
