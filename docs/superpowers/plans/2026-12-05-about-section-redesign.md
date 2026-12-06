# About Section Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the homepage `#about` two-column narrative and credentials box with a client-outcome headline, three side-by-side benefit blocks, and a one-line credentials bar.

**Architecture:** One markup block in `public/index.html` is replaced, `css/sections/about.css` is rewritten for a single-column layout with a 3-up benefit grid, and the now-unused `css/sections/credentials.css` is removed. One new Playwright spec pins the content and the responsive layout.

**Tech Stack:** Plain HTML/CSS (Vite build, `htmlIncludePlugin` tokens), Playwright E2E.

**Spec:** `docs/superpowers/specs/2026-12-05-about-section-redesign-design.md`

## Global Constraints

- Keep `<section class="about" id="about">`; `/#about` nav and E2E specs depend on the id.
- Meeting options only via `{{MEETING_OPTIONS}}`; never type "phone, Zoom, or Microsoft Teams".
- Do not repeat trust-bar claims in the credentials line: no "20+ years", no "Work directly with Michael".
- Keep `animate delay-N` classes on revealed elements.
- Use DESIGN.md tokens only (`--cream-light`, `--serif`, `--gold`, `--gold-text`, `--text-dark`, `--text-body`, `--navy-mid`); no new colours.
- Copy follows `.claude/skills/lehr-law-copy-qa/SKILL.md`; announce the antislop mode per CLAUDE.md before the first edit.
- `&` escaped as `&amp;` in HTML text.

## Review Focus

1. **Tablet (768–1024px):** three benefit columns get narrow; expect them to stack or stay readable with no horizontal overflow. Pinned in Task 2.
2. **Phone (375px) credentials line:** the middot separators must not start or end a wrapped line awkwardly or overflow. Pinned in Task 2 (no overflow); separators are `aria-hidden` so screen readers skip them.
3. **Unexpanded token:** a typo in `{{MEETING_OPTIONS}}` is silently stripped to `""` by the build, leaving "Meet by , including…". Pinned in Task 1.
4. **Scroll-reveal hiding content:** new elements without `.animate` handling, or with it and never revealed. Covered by the existing axe spec under reduced motion; run it in Task 2.
5. **Lost internal links:** all five service links must survive the rewrite. Pinned in Task 1.

---

### Task 1: New About markup and copy

**Files:**

- Modify: `public/index.html:430-487` (the `<!-- ABOUT -->` section)
- Create: `tests/e2e/about-section.spec.js`

**Interfaces:**

- Produces: class names `.about-lead`, `.about-benefits` (a `ul` with three `li`, each `h3` + `p`), `.about-credentials` (a `p` whose separators are `<span aria-hidden="true">·</span>`). Task 2 styles these.

- [ ] **Step 1: Write the failing content tests** in `tests/e2e/about-section.spec.js`, importing `{ test, expect }` from `./fixtures.js`, with the same Calendly/Tally `route.abort()` `beforeEach` as `homepage-polish.spec.js`:

```js
test("About leads with the client-outcome headline", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("#about h2")).toHaveText(
    "Direct Counsel, From First Draft to Final Deed",
  );
  await expect(page.locator("#about .about-benefits h3")).toHaveText([
    "One-on-One Guidance",
    "Jargon-Free Clarity",
    "Flexible Scheduling",
  ]);
});

test("About keeps all five service-page links", async ({ page }) => {
  await page.goto("/index.html");
  for (const href of [
    "estate-planning.html",
    "bay-area-virtual.html",
    "living-trusts.html",
    "trust-administration.html",
    "probate.html",
  ]) {
    await expect(page.locator(`#about a[href="${href}"]`)).toHaveCount(1);
  }
});

test("About expands the meeting-options token", async ({ page }) => {
  await page.goto("/index.html");
  const scheduling = page.locator("#about .about-benefits li").nth(2);
  await expect(scheduling).toContainText(
    "Meet by phone, Zoom, or Microsoft Teams",
  );
  await expect(page.locator("#about")).not.toContainText("{{");
});

test("About credentials are one line that does not repeat the trust bar", async ({
  page,
}) => {
  await page.goto("/index.html");
  const creds = page.locator("#about .about-credentials");
  await expect(creds).toContainText("State Bar of California #235888");
  await expect(creds).toContainText("Member in good standing");
  await expect(creds).toContainText(
    "J.D., New College of California School of Law",
  );
  await expect(creds).not.toContainText("20+");
  await expect(page.locator("#about .credentials")).toHaveCount(0);
});
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx playwright test tests/e2e/about-section.spec.js`
Expected: 4 failed (old heading, no `.about-benefits`, no `.about-credentials`).

- [ ] **Step 3: Replace the section markup** with this structure and the spec's copy, verbatim:

```
section.about#about > .container
  h2.section-title.animate.delay-1   Direct Counsel, From First Draft to Final Deed
  p.about-lead.animate.delay-2       No hand-offs to associates or paralegals. When you <a estate-planning.html>plan your estate</a> with Michael Lehr, you work directly with a San Francisco attorney with more than 20 years of experience on every decision, signature, and asset transfer, whether you meet at his Financial District office or through <a bay-area-virtual.html>Bay Area virtual planning</a> across all six surrounding counties.
  ul.about-benefits.animate.delay-2
    li > h3 One-on-One Guidance  + p  Michael handles your plan himself, from the first consultation through funding your <a living-trusts.html>Living Trust</a>, and through <a trust-administration.html>trust administration</a> or <a probate.html>probate</a> when a family member dies.
    li > h3 Jargon-Free Clarity  + p  Plain-English walkthroughs of every document, so you know how each one protects your family.
    li > h3 Flexible Scheduling  + p  Meet by {{MEETING_OPTIONS}}, including evenings and weekends, at no extra charge.
  p.about-credentials.animate.delay-3  <span>State Bar of California #235888</span> <span aria-hidden="true">·</span> <span>Member in good standing</span> <span aria-hidden="true">·</span> <span>J.D., New College of California School of Law</span>
```

Use `role="list"` on the `ul` (Safari drops list semantics when `list-style: none` is applied in Task 2).

- [ ] **Step 4: Run and confirm pass**

Run: `npx playwright test tests/e2e/about-section.spec.js`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add public/index.html tests/e2e/about-section.spec.js
git commit -m "feat(about): lead with client outcomes and a one-line credentials bar"
```

Body: why (conversion; Michael is a solo practice so the no-hand-off claim is literal; credentials avoid repeating the trust bar). End with the `Co-Authored-By` line.

---

### Task 2: Single-column layout, benefit grid, and cleanup

**Files:**

- Modify: `public/css/sections/about.css` (rewrite)
- Modify: `public/css/responsive/general.css:20-23` and `:91-94` (the two `.about-grid` selectors)
- Delete: `public/css/sections/credentials.css`
- Modify: `public/css/styles.css:27` (remove its `@import`)
- Modify: `DESIGN.md:15,75,91,104,143` (drop `.credentials`; About is no longer a 2-col split; add `.about-benefits` 3-col grid)
- Modify: `CLAUDE.md` ("47 imports" → "46 imports"; "21 Playwright specs" → "22" and add `about-section` to the list)
- Test: `tests/e2e/about-section.spec.js`

**Interfaces:**

- Consumes: `.about-lead`, `.about-benefits`, `.about-credentials` from Task 1.

- [ ] **Step 1: Write the failing layout tests** (append to `about-section.spec.js`; reuse a `box()` helper like the one in `homepage-polish.spec.js`):

```js
const benefitTops = (page) =>
  page
    .locator("#about .about-benefits > li")
    .evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );

test("benefits sit side by side on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/index.html");
  const [a, b, c] = await benefitTops(page);
  expect(b).toBe(a);
  expect(c).toBe(a);
});

for (const width of [375, 768]) {
  test(`benefits stack and nothing overflows at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/index.html");
    const [a, b, c] = await benefitTops(page);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    const overflow = await page
      .locator("#about")
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx playwright test tests/e2e/about-section.spec.js -g "benefits"`
Expected: desktop test fails (unstyled `li`s stack).

- [ ] **Step 3: Rewrite `about.css`**

Keep `.about` padding and `--cream-light` background. Remove `.about-grid`, `.about-text`, `.about-points`, `.about-detail`. Add:

- `.about-lead`: the old `.about-text p` type (1rem, line-height 1.85, weight 300, `--text-body`), `max-width: 40em`, link styles carried over from `.about-text p a`.
- `.about-benefits`: `list-style: none; padding: 0; margin: 3rem 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2rem;`. `h3`: `--serif`, 1.3rem, weight 500, `--text-dark`, margin-bottom 0.4rem. `p`: the old `dd` type. Links inside get the lead's link styles.
- `.about-credentials`: 0.9rem, `--text-body`, `padding-top: 1.5rem; border-top: 1px solid` a gold rule (`--gold`), separators (`[aria-hidden]`) `margin: 0 0.5rem; color: var(--gold-text)`; item spans `white-space: nowrap`.

- [ ] **Step 4: Update the responsive rules**

In `general.css`, remove `.about-grid` from both selector lists. In the 1024px block add `.about-benefits { grid-template-columns: minmax(0, 1fr); gap: 1.75rem; }`. This makes the 768px test pass, since 768 is within the 1024px block.

- [ ] **Step 5: Delete `credentials.css`, its `@import`, and update DESIGN.md and CLAUDE.md** as listed under Files.

Run: `grep -rn "credentials\.css\|about-grid\|about-points\|about-detail\|about-text" public DESIGN.md`
Expected: no output.

- [ ] **Step 6: Run the full gate**

Run: `npm run check && npm run build && npm run test:e2e`
Expected: all green, including `accessibility.spec.js` (axe over the new section, contrast of `--gold-text` separators on `--cream-light`).

- [ ] **Step 7: Visually check** the section at 375, 768, and 1280px against the dev server (`npm run dev`, `/#about`) via the chrome-devtools MCP screenshots. Check the heading wrap at 375 and that the credentials line wraps between items rather than mid-item (each item is its own `<span>` from Task 1; give the non-`aria-hidden` ones `white-space: nowrap` in `.about-credentials`).

- [ ] **Step 8: Commit**

```bash
git add -A public/css tests/e2e/about-section.spec.js DESIGN.md CLAUDE.md
git commit -m "style(about): one-column layout with a three-up benefit grid"
```

Body notes that `credentials.css` was removed because About was its only user. End with the `Co-Authored-By` line.
