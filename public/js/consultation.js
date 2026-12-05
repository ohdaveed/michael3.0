// Single source of truth for how long the complimentary consultation runs.
//
// HTML picks it up through the {{CONSULT_MINUTES}} token substituted in
// vite.config.js (home hero and booking heading, process step 1,
// what-to-expect logistics); the guided tour imports it directly.
// tests/e2e/site-facts-consistency.spec.js fails if a page drifts from it
// or an old wording ("45-60 minutes", Zoom, Google Meet) comes back.
export const CONSULT_MINUTES = 45;

// How a consultation can be held. Calendly books phone, Microsoft Teams and
// Zoom; in person is arranged with Michael directly, so it is always worded
// "by arrangement". HTML uses the {{MEETING_OPTIONS}} token; the guided tour
// imports it. tests/e2e/site-facts-consistency.spec.js fails if a page offers
// in person without that qualifier.
export const MEETING_OPTIONS =
  "phone, Microsoft Teams, or Zoom, or in person by arrangement";
