// Single source of truth for how long the complimentary consultation runs.
//
// HTML picks it up through the {{CONSULT_MINUTES}} token substituted in
// vite.config.js (home hero note, practice-page banners, process step 1,
// what-to-expect logistics); the guided tour imports it directly.
// tests/e2e/site-facts-consistency.spec.js fails if a page drifts from it
// or an old wording ("45-60 minutes", Zoom, Google Meet) comes back.
export const CONSULT_MINUTES = 45;

// How a consultation can be held: remote only (2026-12-04). Ill or
// hospitalized clients near San Francisco still start by phone; travel is a
// paid step after the fee agreement (TRAVEL_FEE in pricing.js). HTML uses the
// {{MEETING_OPTIONS}} token; the guided tour imports it.
// tests/e2e/site-facts-consistency.spec.js fails if a page offers an
// in-person consultation.
export const MEETING_OPTIONS = "phone, Zoom, or Microsoft Teams";
