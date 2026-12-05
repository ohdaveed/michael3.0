// Single source of truth for the trust package's "starting at" price.
//
// Change the number here and every quote of it follows: HTML via the
// {{TRUST_PACKAGE_PRICE}} token substituted in vite.config.js (pricing card,
// calculator label, contact, services, FAQ answer and its schema), the
// llms.txt fee summary generated in vite.config.js, and the probate
// calculator's savings figure via this import.
// tests/e2e/pricing-consistency.spec.js fails if a page drifts from it.
export const TRUST_PACKAGE_PRICE = 2495;

export const TRUST_PACKAGE_PRICE_DISPLAY =
  "$" + TRUST_PACKAGE_PRICE.toLocaleString("en-US");

// The same package for a couple. TRUST_PACKAGE_PRICE above is the
// individual price and stays the "starting at" figure everywhere.
export const TRUST_PACKAGE_COUPLE_PRICE = 3795;
export const TRUST_PACKAGE_COUPLE_PRICE_DISPLAY =
  "$" + TRUST_PACKAGE_COUPLE_PRICE.toLocaleString("en-US");

// Individual documents are "starting at" prices (Michael, 2026-12-04).
export const WILL_ONLY_PRICE_DISPLAY = "$795+";
export const POA_PRICE_DISPLAY = "$395+";
export const AHCD_PRICE_DISPLAY = "$250+";
export const TRUST_AMENDMENT_PRICE_DISPLAY = "$595+";

// Hospital and bedside travel for ill or hospitalized clients within 10 miles
// of San Francisco: a flat fee, charged once the fee agreement is signed; the
// consultation itself still starts by phone (Michael, 2026-12-04).
export const TRAVEL_FEE_DISPLAY = "$500";
