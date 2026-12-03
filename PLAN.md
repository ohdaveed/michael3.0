# PLAN — UI must-fix items (#68, #67)

Branch: `fix/ui-must-fix`. Source: the `audit(ui): 2026-12-02` issue (#68) "Must fix" section, plus the invisible button from #67.

- [x] **Hero fade:** "Send a message" and "See probate savings examples" are legible over a dark background at 375×812, 390×844, 1366×768 and 1440×900 (`public/css/components/hero.css`).
- [x] **Horizontal scroll:** the home page `scrollWidth` equals the viewport at 375px; the pricing rows wrap instead of overflowing (`public/css/responsive/general.css`, `public/css/sections/pricing.css`, `public/css/sections/about.css`).
- [x] **Dark-on-dark buttons:** "View All Case Studies" (and any other `.btn-secondary-dark` sitting on a navy band) uses the dark-surface button style and passes 4.5:1.
- [x] **Sticky CTA overlap:** the floating pill is not shown on `contact.html`/`thank-you.html` and does not cover the quiz result's actions.
- [x] **Verify:** `npm run check`, `npm run test:e2e` and `npm run build` pass; screenshots at 375/768/1440 show each fix.

## Notes

- `npm run test:e2e` reuses whatever is listening on `localhost:5173`. On this machine that was another project's server, so the e2e runs above used a scratchpad Playwright config pointed at a second Vite server for this repo (`127.0.0.1:5199`): 46/46 passed. CI starts its own server and is unaffected.
- The 320px overflow had the same root cause as 375px (`1fr` grid minimum), in `.about-grid`, so it was fixed in the same commit.
- Not touched: the "Should fix" and "Nice to have" items in #68.

---

# PLAN — UI should-fix items (#68)

Branch: `fix/ui-should-fix`, stacked on `fix/ui-must-fix` (PR #69) because both touch `responsive/general.css` and `index.html`.

- [x] **Inner H1 weight:** `.page-hero h1` (and any other inner-page H1) computes to `font-weight: 400`, per DESIGN.md "Inner Page H1".
- [x] **Nav underlines:** `.nav-tel` and `.nav-cta` show no text underline at 1440px.
- [x] **Mobile drawer actions:** at ≤768px the open drawer offers "Book a Free Consultation" and the phone number; neither is duplicated at 769–1024px, where the bar already shows them. analytics still reports `link_location: "nav"`.
- [x] **Trust bar:** the four items never wrap 3 + 1 at 1024–1920px, and no divider dangles at a row end.
- [x] **FAQ "Still have questions?" card:** its copy and its button describe the same action; gold fill is used only if that action is booking.
- [x] **Stacked CTAs:** an inner page's closing blocks no longer repeat the same actions; each block has one job.
- [x] **`.btn-booking`:** uppercase like the other CTAs, and on one line at 375px.
- [x] **Verify:** `npm run check`, full e2e and `npm run build` pass; screenshots at 375/768/1440 show each fix.

---

# PLAN — UI nice-to-have items + reply time (#68)

Branch: `fix/ui-nice-to-have`.

- [x] **Reply time:** every visitor-facing "one business day" (contact, faq, index, process, thank-you, what-to-expect) and the lead acknowledgment email's "within 24 hours" (`webhook-server/lib/lead-ack.js`) now say "two business days". The Tally form text lives in Tally and is changed there, not here.
- [ ] **Mobile section rhythm:** at ≤480px, section padding is reduced, and gaps between "Why work with Michael" items stay under ~120px at 375px.
- [ ] **Case study 02 figure:** the big stat is a figure the Results page already states (three adult children), not the word "Clear", on home and on Results.
- [ ] **FAQ search placeholder:** fully visible at 375px.
- [ ] **Footer links:** each link's hit area is at least 44px tall on touch-width screens.
- [ ] **Verify:** `npm run check`, full e2e, webhook-server tests and `npm run build` pass; screenshots at 375/1440.
