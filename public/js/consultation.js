// Single source of truth for how long the free consultation runs.
//
// HTML picks it up through the {{CONSULT_MINUTES}} token substituted in
// vite.config.js (home hero and booking heading, process step 1,
// what-to-expect logistics); the guided tour imports it directly.
// tests/e2e/site-facts-consistency.spec.js fails if a page drifts from it
// or an old wording ("45-60 minutes", Zoom, Google Meet) comes back.
export const CONSULT_MINUTES = 45;
