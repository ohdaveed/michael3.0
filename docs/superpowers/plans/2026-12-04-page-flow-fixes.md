# Page Flow Fixes (audit items 1–9) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the nine must/should findings from the 2026-12-04 page-by-page flow audit, so each page tells its story in a logical order and every visitor reaches the information they came for in as few clicks as possible.

**Architecture:** Static HTML changes in `public/*.html`. There are two small script changes: a `MEETING_OPTIONS` constant joins `CONSULT_MINUTES` in `public/js/consultation.js` and is exposed as a `{{MEETING_OPTIONS}}` build token, and `public/js/faq.js` hides empty FAQ groups during search. Every behaviour is pinned by Playwright: one new spec, `tests/e2e/page-flow.spec.js`, plus an extension of `site-facts-consistency.spec.js`.

**Tech Stack:** Vite 7 static site, plain ESM JavaScript, Playwright (chromium), axe-core.

**Spec:** the audit comment on issue #102: https://github.com/ohdaveed/michael3.0/issues/102#issuecomment-7422832891 (items "Must fix" 1–2 and "Should fix" 3–9). The Calendly event "Estate Planning Consultation" (checked 2026-12-04) offers `outbound_call`, `microsoft_teams_conference` and `zoom_conference` only. Its description says in-person meetings are arranged directly with Michael, which settles item 2 in favour of `what-to-expect.html`'s wording.

## Global Constraints

- Plain JavaScript only. `public/js/` is ESM. No TypeScript.
- Never type a booking URL, reply time, consultation length, price or meeting-options list into a page. Use `{{BOOKING_URL}}`, `{{REPLY_TIME}}`, `{{CONSULT_MINUTES}}`, the price tokens and, after Task 1, `{{MEETING_OPTIONS}}`.
- The value of `MEETING_OPTIONS` is exactly `phone, Microsoft Teams, or Zoom, or in person by arrangement`.
- Every booking link uses `href="{{BOOKING_URL}}" target="_blank" rel="noopener" data-cta="book-consult"` and carries `<span class="sr-only"> (opens in a new tab)</span>`.
- Read `.claude/skills/lehr-law-copy-qa/SKILL.md` before any visible copy change: no outcome promises, "San Francisco" in full, and Michael named as the attorney. The new copy below is fixed. Use it verbatim.
- Read `DESIGN.md` before any CSS change. Reuse existing classes. Put new rules in the file that already styles the component; never reorder `public/css/styles.css` imports.
- `tests/e2e/accessibility.spec.js` runs axe on every page with no rules disabled. Headings must not skip levels (h1 → h3 fails).
- Work on branch `fix/page-flow-audit` cut from `main`. One conventional commit per task, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Gate for every task: the task's tests pass, plus `npm run check`. The full gate in Task 10 is `npm run check && npm run test:e2e && npm run build`.

## Review Focus

1. **FAQ deep links.** `faq.html#medi-cal` must still open that answer once the items are nested in groups (the hash handler in `faq.js` looks the item up by id). Test in Task 4.
2. **Footer anchors on services.** `services.html#living-trusts` (and `#estate-planning`, `#wills-powers-of-attorney`) must land on the moved fee rows, below the sticky sub-nav, not under it. Test in Task 2.
3. **Thank-you booking on a phone.** At 375×812 the new primary "Book" button must be on the first screen, or the change gains nothing. Test in Task 5.
4. **FAQ search and group headings.** A search that empties a group hides its heading; clearing the search brings every heading back. Test in Task 4.
5. **Results service links.** Each "Service used" link must point at an id that exists on `services.html`; a renamed anchor would 404 silently to the page top. Test in Task 8.

---

### Task 1: One in-person rule everywhere (audit item 2)

**Files:**

- Modify: `public/js/consultation.js` (add the export and extend the header comment)
- Modify: `vite.config.js` (`GLOBAL_TOKENS`, plus the import next to `CONSULT_MINUTES`)
- Modify: `public/js/onboarding-tour.js:47`
- Modify: `public/index.html:390` (trust bar), `:514-515` (about), `:950-951` (booking section)
- Modify: `public/contact.html:181-183`, `:237-239`
- Modify: `public/process.html:157-158`, `:286-287`
- Modify: `public/faq.html:576-577`, `public/services.html:655-656`, `public/booking-confirmed.html:175`
- Test: `tests/e2e/site-facts-consistency.spec.js`

**Interfaces:**

- Produces: `export const MEETING_OPTIONS = "phone, Microsoft Teams, or Zoom, or in person by arrangement";` in `public/js/consultation.js`, and the build token `{{MEETING_OPTIONS}}`. Tasks 2–9 must not reintroduce a hand-typed list.

- [ ] **Step 1: Write the failing tests** (append inside the existing `describe` in `site-facts-consistency.spec.js`, import `MEETING_OPTIONS`, and update the header comment to say meeting options now come from `consultation.js` as well)

```js
test("in-person meetings are always described as arranged with Michael", async ({
  page,
}) => {
  for (const path of PAGES) {
    await page.goto(path);
    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    const all = (text.match(/in person/gi) || []).length;
    const arranged = (
      text.match(/in person by arrangement|to meet in person/gi) || []
    ).length;
    expect(arranged, path).toBe(all);
  }
});

test("pages take the meeting options from the shared value", async ({
  page,
}) => {
  for (const path of [
    "/index.html",
    "/process.html",
    "/faq.html",
    "/services.html",
    "/contact.html",
    "/booking-confirmed.html",
  ]) {
    await page.goto(path);
    await expect(page.locator("main"), path).toContainText(MEETING_OPTIONS);
  }
});
```

In the existing test "the guided tour takes the length from the shared module", add `expect(source).toContain("MEETING_OPTIONS");`.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/e2e/site-facts-consistency.spec.js`
Expected: FAIL. `index.html` and others report `arranged` < `all`, and the import of `MEETING_OPTIONS` is undefined.

- [ ] **Step 3: Implement**

1. Add the export to `consultation.js`.
2. Import it in `vite.config.js` and add `MEETING_OPTIONS` to `GLOBAL_TOKENS`.
3. In `onboarding-tour.js:47`, replace `(by phone, on Microsoft Teams or Zoom, or in person)` with `(by ${MEETING_OPTIONS})`, imported from `./consultation.js`.
4. Replace each hand-typed list with the token, keeping the surrounding sentence grammatical. For example, `Meet by {{MEETING_OPTIONS}}.`, and `<strong>Location:</strong> {{MEETING_OPTIONS}}` on `process.html:157`.
5. Trust bar (`index.html:390`): the text becomes exactly `Evening &amp; Weekend Appointments by Phone, Teams, or Zoom`.
6. Leave `what-to-expect.html:187` as it is ("To meet in person, email Michael…"); the test accepts it.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/site-facts-consistency.spec.js tests/e2e/onboarding-tour.spec.js`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add public/js/consultation.js vite.config.js public/js/onboarding-tour.js public/*.html tests/e2e/site-facts-consistency.spec.js
git commit -m "fix(copy): say in-person meetings are by arrangement on every page" -m "Calendly books phone, Teams and Zoom only; in person is arranged with Michael. Pages offered in person as bookable. The list now comes from MEETING_OPTIONS in consultation.js."
```

---

### Task 2: Service chooser at the top of Services (audit item 1)

**Files:**

- Modify: `public/services.html:126-140` (sub-nav), `:512-640` (move `.service-fee-guide` out of `#practices`)
- Modify: `public/css/sections/practices.css:105` (selector `.service-fee-guide h3` becomes `.service-fee-guide h2`)
- Check: `public/css/base/prefers-contrast.css:37` and `public/css/responsive/general.css:102`. Neither selector targets the heading tag; confirm and leave them alone.
- Test: `tests/e2e/page-flow.spec.js` (create)

**Interfaces:**

- Produces: `section#which-service.practices.service-chooser` directly after `nav#sectionSubnav`, containing the existing `.service-fee-guide`, whose heading becomes `<h2 id="which-service-heading">Which service fits, and where fees start</h2>`. Row ids `living-trusts`, `estate-planning` and `wills-powers-of-attorney` are unchanged. `#probate-administration` and `#trust-administration` stay on the cards in `#practices`.

- [ ] **Step 1: Write the failing tests.** Create `tests/e2e/page-flow.spec.js`, importing `{ test, expect } from "./fixtures.js"`, with `test.describe("Services", …)`:

```js
test("the service chooser comes right after the sub-nav", async ({ page }) => {
  await page.goto("/services.html");
  expect(
    await page
      .locator("#sectionSubnav")
      .evaluate((n) => n.nextElementSibling.id),
  ).toBe("which-service");
  await expect(page.locator("#sectionSubnav a").first()).toHaveAttribute(
    "href",
    "#which-service",
  );
  await expect(page.locator("#sectionSubnav a").last()).toHaveText(
    "Probate & Administration",
  );
});

test("the chooser lists probate and trust administration", async ({ page }) => {
  await page.goto("/services.html");
  const chooser = page.locator("#which-service");
  await expect(
    chooser.locator('a[href="#probate-administration"]'),
  ).toHaveCount(1);
  await expect(chooser.locator('a[href="#trust-administration"]')).toHaveCount(
    1,
  );
});

test("on a phone the chooser starts within two screens", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/services.html");
  const top = await page
    .locator("#which-service")
    .evaluate((el) => el.getBoundingClientRect().top + scrollY);
  expect(top).toBeLessThan(812 * 2);
});

test("footer fee anchors land below the sticky sub-nav", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const id of [
    "living-trusts",
    "estate-planning",
    "wills-powers-of-attorney",
  ]) {
    await page.goto(`/services.html#${id}`);
    await expect(async () => {
      const navBottom = await page
        .locator("#sectionSubnav")
        .evaluate((el) => el.getBoundingClientRect().bottom);
      const top = await page
        .locator(`#${id}`)
        .evaluate((el) => el.getBoundingClientRect().top);
      expect(top).toBeGreaterThanOrEqual(navBottom - 1);
    }).toPass();
  }
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Services`
Expected: FAIL. The next sibling is `documents`, and the probate links are missing.

- [ ] **Step 3: Implement**

1. Move `.service-fee-guide` into the new section, placed after the sub-nav. Promote its `h3` to the `h2` above and update the CSS selector.
2. Insert two rows after "Standalone Will & Directives", in the existing `.service-fee-row` markup:
   - "Probate Administration": description `Court-supervised estate settlement when there is no trust: petitions, inventories, creditor claims, and distributions.`, price `Consultation required`, link `See probate help →` to `#probate-administration`.
   - "Trust Administration": description `Help for successor trustees after a death: notices, accounting, tax coordination, and distributions.`, price `Consultation required`, link `See trustee help →` to `#trust-administration`.
3. Sub-nav:
   - Prepend `<a href="#which-service">Which Service Fits</a>`.
   - Rename the last link to `Probate &amp; Administration`.
4. In `#practices`:
   - Label: `After a Death`.
   - h2: `Probate &amp; Trust <em>Administration</em>`.
   - Intro: `Probate and trust administration are quoted after a free consultation, because the work depends on the estate.`

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Services tests/e2e/services-links.spec.js tests/e2e/pricing-consistency.spec.js tests/e2e/quiz.spec.js`
Expected: all PASS.

- [ ] **Step 5: Commit** with `fix(services): put the service and fee chooser first, with probate rows`. In the body, say probate and trust-administration visitors had to scroll about 10 phone screens to reach it.

---

### Task 3: Homepage story order (audit item 3)

**Files:**

- Modify: `public/index.html`. Reorder the sections, and move `.pricing-calculator` (currently inside `#pricing`, around `:828-932`) into a new section.
- Modify: `public/css/sections/probate-calculator.css:7` (`.pricing-calculator h3` becomes `.pricing-calculator h2`). Also check `public/css/responsive/new-sections.css:88` for an `h3` selector.
- Test: `tests/e2e/page-flow.spec.js`

**Interfaces:**

- Produces: `section#probate-cost.pricing` wrapping the unchanged `.pricing-calculator`, whose heading becomes `<h2>See What Probate Could Take From Your Estate</h2>`. Task 4 links to `/#probate-cost`. All existing ids (`#calcGoBtn`, `#calcOutput`, …) are unchanged.

- [ ] **Step 1: Write the failing test** (`test.describe("Homepage", …)`)

```js
test("sections follow the story order", async ({ page }) => {
  await page.goto("/");
  const order = await page
    .locator("main > section:not([hidden])")
    .evaluateAll((s) => s.map((x) => x.id || x.classList[0]));
  expect(order).toEqual([
    "hero",
    "trust-bar",
    "about",
    "probate-cost",
    "pricing",
    "funded",
    "results-highlights",
    "quiz",
    "parent-note",
    "book",
  ]);
});
```

- [ ] **Step 2: Run it and check it fails**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Homepage`
Expected: FAIL. The actual order starts `hero, trust-bar, funded, quiz, about…`.

- [ ] **Step 3: Implement.** Cut and paste whole `<section>` blocks, including their leading `<!-- … -->` comments, into the order above. Wrap the moved calculator in `<section class="pricing" id="probate-cost" aria-labelledby="probate-cost-heading">` with a `.container`, and give the h2 that id. No copy changes.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Homepage tests/e2e/probate-calculator.spec.js tests/e2e/homepage-polish.spec.js tests/e2e/sticky-cta.spec.js tests/e2e/analytics.spec.js tests/e2e/quiz.spec.js`
Expected: all PASS. If a sticky-dock test fails, the cause is a moved `data-hides-sticky-cta` element. Fix the test's scroll target, not the dock rule, and say so in the commit body.

- [ ] **Step 5: Commit** with `refactor(home): reorder sections into who, why, what, how, proof, book`.

---

### Task 4: FAQ groups and onward links (audit item 4)

**Files:**

- Modify: `public/faq.html:272-560` (wrap the items in groups, add the answer links)
- Modify: `public/js/faq.js` (hide empty groups during search)
- Modify: `public/css/sections/faq.css` (append `.faq-group` and `.faq-group-title` near `.faq-grid` at `:79`, using the existing h3/section-title tokens from DESIGN.md)
- Test: `tests/e2e/page-flow.spec.js`

**Interfaces:**

- Consumes: `#probate-cost` from Task 3.
- Produces: `.faq-grid > .faq-group > h2.faq-group-title + .faq-item…`, and `function syncGroups(): void` in `faq.js`. It sets `group.hidden = true` when none of a group's `.faq-item` elements is displayed, and runs at the end of every search, including the empty-query branch.

- [ ] **Step 1: Write the failing tests** (`test.describe("FAQ", …)`)

```js
const GROUPS = {
  "Trusts & Wills": [
    "trust-vs-will",
    "revocable-vs-irrevocable",
    "online-forms",
    "trustee-disagreements",
  ],
  "Cost, Timing & Updates": [
    "living-trust-cost",
    "funding-your-trust",
    "when-to-update",
  ],
  Probate: ["probate-timeline", "probate-attorney"],
  "Incapacity & Later Life": ["incapacity", "medi-cal"],
};
const LINKS = {
  "living-trust-cost": "/#pricing",
  "probate-timeline": "/#probate-cost",
  "trust-vs-will": "services.html#documents",
  "funding-your-trust": "services.html#funding-checklist",
  "medi-cal": "services.html#elder-law",
  "probate-attorney": "services.html#probate-administration",
};

test("questions are grouped under headings", async ({ page }) => {
  await page.goto("/faq.html");
  const groups = await page
    .locator(".faq-group")
    .evaluateAll((gs) =>
      gs.map((g) => [
        g.querySelector("h2").textContent.trim(),
        [...g.querySelectorAll(".faq-item")].map((i) => i.id),
      ]),
    );
  expect(Object.fromEntries(groups)).toEqual(GROUPS);
});

test("answers link to where the details live", async ({ page }) => {
  await page.goto("/faq.html");
  for (const [id, href] of Object.entries(LINKS)) {
    await expect(
      page.locator(`#${id} .faq-answer a[href="${href}"]`),
      id,
    ).toHaveCount(1);
  }
});

test("search hides empty groups and clearing restores them", async ({
  page,
}) => {
  await page.goto("/faq.html");
  await expect(async () => {
    await page
      .locator("#faqSearchInput")
      .fill("How long does probate take in California");
    await expect(page.locator(".faq-group:visible")).toHaveCount(1, {
      timeout: 1000,
    });
  }).toPass();
  await expect(page.locator(".faq-group:visible h2")).toHaveText("Probate");
  await page.locator("#faqSearchClear").click();
  await expect(page.locator(".faq-group:visible")).toHaveCount(4);
});

test("a hash link still opens its answer", async ({ page }) => {
  await page.goto("/faq.html#medi-cal");
  await expect(page.locator("#medi-cal .faq-question")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g FAQ`
Expected: the first three FAIL (there is no `.faq-group`). The hash test may already pass; it is a guard.

- [ ] **Step 3: Implement**

1. Wrap the items in four `<div class="faq-group">` elements, in the `GROUPS` order, each opened by `<h2 class="faq-group-title">`.
2. Give each linked answer one short closing sentence ending in its link:
   - `See <a href="/#pricing">what the package includes</a>.`
   - `Estimate it with the <a href="/#probate-cost">probate cost calculator</a>.`
   - `See <a href="services.html#documents">the core documents</a>.`
   - `Use the <a href="services.html#funding-checklist">trust funding checklist</a>.`
   - `Read about <a href="services.html#elder-law">elder law planning</a>.`
   - `See <a href="services.html#probate-administration">probate help</a>.`
3. Add `syncGroups()` to `faq.js`.
4. Keep the existing `delay-N` classes; they are animation only.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g FAQ tests/e2e/faq.spec.js`
Expected: all PASS, and the existing count of 11 still holds.

- [ ] **Step 5: Commit** with `feat(faq): group questions and link answers to the details`.

---

### Task 5: Thank-you leads with booking (audit item 5)

**Files:**

- Modify: `public/thank-you.html:116-155`
- Modify: `public/css/components/thank-you-hero.css:45-83` (delete the now-unused `.thank-you-booking` rules; keep `.btn-booking`, which `contact.html` uses)
- Test: `tests/e2e/page-flow.spec.js`

- [ ] **Step 1: Write the failing tests** (`test.describe("Thank-you", …)`)

```js
test("the first action books a consultation", async ({ page }) => {
  await page.goto("/thank-you.html");
  const first = page.locator(".thank-you-actions a").first();
  await expect(first).toHaveAttribute("data-cta", "book-consult");
  await expect(first).toHaveAttribute("data-cta-location", "post-lead");
  await expect(first).toHaveClass(/\bbtn-primary\b/);
  await expect(page.locator(".thank-you-booking")).toHaveCount(0);
});

test("prep basics are on the page, with the full guide one link away", async ({
  page,
}) => {
  await page.goto("/thank-you.html");
  await expect(page.locator(".thank-you-prep li")).toHaveCount(3);
  await expect(
    page.locator('.thank-you-prep a[href="what-to-expect.html#prepare"]'),
  ).toHaveCount(1);
});

test("on a phone the booking button is on the first screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/thank-you.html");
  const box = await page.locator(".thank-you-actions a").first().boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(812);
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Thank-you`
Expected: FAIL. The first action links to `what-to-expect.html`.

- [ ] **Step 3: Implement**

1. `.lede-secondary` text: `Want to talk sooner? Pick a time in Michael's calendar now.`
2. `.thank-you-actions`: the primary is the booking link (global rule attributes, plus `data-cta-location="post-lead"`, text `Book a Free Consultation`, then `→`); the secondary stays `Review the process`.
3. Replace the `.thank-you-booking` section with:
   - `<section class="next-steps thank-you-prep" aria-labelledby="prep-heading">`
   - `<h2 id="prep-heading" class="next-steps-title">Before you talk</h2>`
   - a `<ul>` holding the first three bullets of `booking-confirmed.html`'s "How to prepare" list, copied verbatim
   - `<p><a href="what-to-expect.html#prepare">See the full preparation guide →</a></p>`

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Thank-you tests/e2e/send-a-message.spec.js tests/e2e/sticky-cta.spec.js`
Expected: all PASS.

- [ ] **Step 5: Commit** with `fix(thank-you): make booking the primary action and inline the prep basics`.

---

### Task 6: Booking-confirmed leads with the questionnaire (audit item 6)

**Files:**

- Modify: `public/booking-confirmed.html:152-160` (move and restyle `#prepQuestionnaire`), `:218` (FAQ button class)
- Test: `tests/e2e/page-flow.spec.js`

**Interfaces:**

- Consumes: `public/js/prep-questionnaire.js` selects `#prepQuestionnaire a[href]`. Keep exactly one anchor inside `#prepQuestionnaire`.

- [ ] **Step 1: Write the failing tests** (`test.describe("Booking confirmed", …)`)

```js
test("the questionnaire is the primary action, above the prep list", async ({
  page,
}) => {
  await page.goto("/booking-confirmed.html");
  const link = page.locator("#prepQuestionnaire a");
  await expect(link).toHaveClass(/\bbtn-primary\b/);
  const linkY = (await link.boundingBox()).y;
  const prepY = (
    await page
      .locator(".wte-body h2", { hasText: "How to prepare" })
      .boundingBox()
  ).y;
  expect(linkY).toBeLessThan(prepY);
  await expect(page.locator(".next-steps a.btn-primary")).toHaveCount(0);
});
```

- [ ] **Step 2: Run it and check it fails**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g "Booking confirmed"`
Expected: FAIL. The link has no `btn-primary` class.

- [ ] **Step 3: Implement**

1. Make `#prepQuestionnaire` the first child of `.wte-body`, as a `<div id="prepQuestionnaire">` holding:
   - `<p>Give Michael a head start with a two-minute questionnaire. It's optional and asks about your household and goals, not account numbers.</p>`
   - the same Tally anchor with `class="btn-primary"` and text `Fill out the questionnaire`, keeping its sr-only suffix
2. Remove the old paragraph.
3. Change the "Explore common questions" link class to `btn-secondary-dark`.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g "Booking confirmed" tests/e2e/prep-questionnaire.spec.js`
Expected: all PASS.

- [ ] **Step 5: Commit** with `fix(booking-confirmed): lead with the pre-consultation questionnaire`.

---

### Task 7: What to Expect speaks to people who haven't acted yet (audit item 7)

**Files:**

- Modify: `public/what-to-expect.html:117-122` (h1 and lede), `:133-137` (the "button at the bottom" sentence)
- Test: `tests/e2e/page-flow.spec.js`

- [ ] **Step 1: Write the failing tests** (`test.describe("What to Expect", …)`)

```js
test("the heading fits visitors who haven't booked yet", async ({ page }) => {
  await page.goto("/what-to-expect.html");
  await expect(page.locator("h1")).toHaveText(
    "What to Expect From Your Free Consultation",
  );
  await expect(page.locator("main")).not.toContainText("bottom of this page");
  await expect(
    page.locator('.wte-body a[data-cta="book-consult"]'),
  ).toHaveCount(1);
});
```

- [ ] **Step 2: Run it and check it fails**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g "What to Expect"`
Expected: FAIL on the h1 text.

- [ ] **Step 3: Implement**

1. h1: `What to Expect From Your <em>Free Consultation</em>`.
2. Lede: `What happens after you book or send a message, what the consultation covers, and how to prepare. Something urgent? Email <a href="mailto:michael@lehr-law.com">michael@lehr-law.com</a>.`
3. Replace `you can book a free consultation directly using the button at the bottom of this page.` with `you can <a …booking link…>book a free consultation now</a>.`, using the global booking-link attributes.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g "What to Expect" tests/e2e/inner-pages-polish.spec.js`
Expected: all PASS.

- [ ] **Step 5: Commit** with `fix(what-to-expect): retitle for visitors who have not booked yet`.

---

### Task 8: Results says "illustrative" once and links each case to its service (audit item 8)

**Files:**

- Modify: `public/results.html:141-163` (disclaimer bar, header block), each `.case-card` (add the link), `:301` (CTA lede)
- Modify: the CSS file that holds `.case-detail-result` (find it with `grep -rn case-detail-result public/css`); append `.case-service-link`
- Test: `tests/e2e/page-flow.spec.js`

- [ ] **Step 1: Write the failing tests** (`test.describe("Results", …)`)

```js
const SERVICE = {
  "case-01": "services.html#living-trusts",
  "case-02": "services.html#coordination",
  "case-03": "services.html#trust-administration",
};

test("one disclaimer, no 'how to read' block", async ({ page }) => {
  await page.goto("/results.html");
  await expect(page.locator("main")).not.toContainText(
    "How to read these examples",
  );
  await expect(page.locator(".results-disclaimer")).toContainText("anonymized");
  await expect(page.locator(".cta-banner p").first()).not.toContainText(
    /illustrative/i,
  );
});

test("each case links to the service it used, and the target exists", async ({
  page,
}) => {
  await page.goto("/results.html");
  for (const [id, href] of Object.entries(SERVICE)) {
    await expect(page.locator(`#${id} a.case-service-link`)).toHaveAttribute(
      "href",
      href,
    );
  }
  await page.goto("/services.html");
  for (const href of Object.values(SERVICE)) {
    await expect(page.locator(`#${href.split("#")[1]}`)).toHaveCount(1);
  }
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Results`
Expected: FAIL. "How to read these examples" is present.

- [ ] **Step 3: Implement**

1. Disclaimer text: `<strong>Important note:</strong> These examples are illustrative, with the facts anonymized. Past results do not guarantee future outcomes.`
2. Replace `.case-studies-header` with `<h2 class="sr-only">Case studies</h2>`, which keeps the heading order h1 → h2 → h3.
3. At the end of each card's `.case-body`, add `<a class="case-service-link" href="…">Service used: …  →</a>`, with the labels:
   - `Complete Living Trust Package`
   - `Separate & Community Property Planning` (escape it as `&amp;`)
   - `Trust Administration`
4. CTA lede: `See how planning could work for your family, then book a free consultation or send Michael a message.`
5. Keep the sub-nav, which `inner-pages-polish.spec.js` covers.
6. Style the link like `.service-fee-link` in light-section colours, per DESIGN.md.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g Results tests/e2e/inner-pages-polish.spec.js`
Expected: all PASS.

- [ ] **Step 5: Commit** with `fix(results): state the disclaimer once and link each case to its service`.

---

### Task 9: Repeated wording on FAQ and Contact (audit item 9)

**Files:**

- Modify: `public/faq.html:574` (CTA heading)
- Modify: `public/contact.html:181-186` (book-card details), `:197` (trust list item)
- Test: `tests/e2e/page-flow.spec.js`

- [ ] **Step 1: Write the failing tests** (`test.describe("Repeated wording", …)`)

```js
test("the FAQ closes with its own heading", async ({ page }) => {
  await page.goto("/faq.html");
  await expect(page.locator(".cta-banner h2")).toHaveText(
    /Still Have\s*a Question\?/,
  );
  await page.goto("/process.html");
  await expect(page.locator(".cta-banner h2")).toHaveText(
    /Drafted, Signed,\s*and Funded/,
  );
});

test("contact states availability once", async ({ page }) => {
  await page.goto("/contact.html");
  const text = await page.locator("#contact").innerText();
  expect(text.match(/evenings/gi)).toHaveLength(1);
  expect(text.match(/Microsoft Teams/gi)).toHaveLength(1);
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g "Repeated wording"`
Expected: FAIL on both.

- [ ] **Step 3: Implement**

1. FAQ h2: `Still Have<br /><em>a Question?</em>`.
2. Contact `.contact-book-details`: `The consultation is free; the complete Living Trust package starts at {{TRUST_PACKAGE_PRICE}}, with a written fee outline before work begins.`
3. Delete the `<li>Evenings &amp; weekends available</li>` item.
4. The Availability paragraph (already using the token after Task 1) keeps the only "Evenings" mention.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx playwright test tests/e2e/page-flow.spec.js -g "Repeated wording" tests/e2e/site-facts-consistency.spec.js tests/e2e/inner-pages-polish.spec.js`
Expected: all PASS.

- [ ] **Step 5: Commit** with `fix(copy): give the FAQ its own closing heading and trim repeats on contact`.

---

### Task 10: Full gate, docs, visual check, hand-off

**Files:**

- Modify: `CLAUDE.md`, the "Testing" bullet listing the Playwright specs. It is already stale (it says 11 specs; there are 20 before this plan). Replace the count and list with the current files in `tests/e2e/`, including `page-flow.spec.js`.

- [ ] **Step 1: Run the full gate**

Run: `npm run check && npm run test:e2e && npm run build`
Expected: exit 0. axe reports 0 violations on all 12 pages.

- [ ] **Step 2: Visual check.** Render home, services, faq, results, thank-you, booking-confirmed, what-to-expect and contact at 375, 768 and 1440 px against `npm run dev`, with reduced motion emulated. Confirm that no section looks broken: dark-on-dark text, a missing background, or a card stuck to its neighbour.

- [ ] **Step 3: Update CLAUDE.md and commit** with `docs(claude): list the current Playwright specs`.

- [ ] **Step 4: Hand-off.** Ask the user before pushing. If they approve, push `fix/page-flow-audit` and open a PR whose body says `Part of #102`, lists items 1–9 with their commits, and ends with the Claude Code attribution line. After merge, tick items 1–9 in the #102 audit comment.
