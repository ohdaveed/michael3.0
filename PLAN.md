# PLAN: flow fixes from audit #102

Branch `fix/flow-nav-book-contact-anchor`, off `origin/main` at `0771772` (which includes #99).

- [x] **Homepage menu "Book" links scroll to the calendar.** On a page that has `#book`, `.nav-cta` and `.nav-drawer-cta` link to `#book`, drop `target`/`rel`, and lose the "(opens in a new tab)" screen-reader text. Done when an e2e test clicking the desktop nav CTA on `index.html` opens no popup and focuses `#book`, and on `services.html` they still open Calendly in a new tab.
- [ ] **"Send a message" links land on the form.** Every message link goes to `contact.html#message`. The nav and footer "Contact" links stay on `#contact`. GA `send_message_click` still fires for both. Done when the e2e tests assert `#message` and, at 390px, the Tally form's top is inside the viewport after clicking the homepage hero "Send a message".
- [ ] **Full CI-equivalent run green.** `npm run check`, the full `test:e2e`, and `npm run build` all pass.
- [ ] **Shipped and verified live.** PR open with CI green, merged with approval, and the deploy checked on lehr-law.com at 390px and 1440px.

Deliberately not in scope (see #102):

- Trimming the homepage to 5 sections: deferred until GA booking data builds up.
- Trust bar below the first screen on phones: a hero layout choice that needs a design decision.
- Calendly 30 vs 45 minutes: fixed in the Calendly account, not in code.
