# PLAN — UI must-fix items (#68, #67)

Branch: `fix/ui-must-fix`. Source: the `audit(ui): 2026-12-02` issue (#68) "Must fix" section, plus the invisible button from #67.

- [x] **Hero fade:** "Send a message" and "See probate savings examples" are legible over a dark background at 375×812, 390×844, 1366×768 and 1440×900 (`public/css/components/hero.css`).
- [x] **Horizontal scroll:** the home page `scrollWidth` equals the viewport at 375px; the pricing rows wrap instead of overflowing (`public/css/responsive/general.css`, `public/css/sections/pricing.css`, `public/css/sections/about.css`).
- [ ] **Dark-on-dark buttons:** "View All Case Studies" (and any other `.btn-secondary-dark` sitting on a navy band) uses the dark-surface button style and passes 4.5:1.
- [ ] **Sticky CTA overlap:** the floating pill is not shown on `contact.html`/`thank-you.html` and does not cover the quiz result's actions.
- [ ] **Verify:** `npm run check`, `npm run test:e2e` and `npm run build` pass; screenshots at 375/768/1440 show each fix.
