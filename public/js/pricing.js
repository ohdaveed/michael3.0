// Single source of truth for the trust package's "starting at" price.
//
// Change the number here and every quote of it follows: HTML via the
// {{TRUST_PACKAGE_PRICE}} token substituted in vite.config.js (pricing card,
// calculator label, contact, services, FAQ answer and its schema), the
// llms.txt fee summary generated in vite.config.js, and the probate
// calculator's savings figure via this import.
// tests/e2e/pricing-consistency.spec.js fails if a page drifts from it.
// $2,950 / $3,950 since 2026-12-12 (David); Michael chose $2,495 / $3,795 on
// 2026-12-04.
export const TRUST_PACKAGE_PRICE = 2950;

export const TRUST_PACKAGE_PRICE_DISPLAY =
  "$" + TRUST_PACKAGE_PRICE.toLocaleString("en-US");

// The same package for a couple. TRUST_PACKAGE_PRICE above is the
// individual price and stays the "starting at" figure everywhere.
export const TRUST_PACKAGE_COUPLE_PRICE = 3950;
export const TRUST_PACKAGE_COUPLE_PRICE_DISPLAY =
  "$" + TRUST_PACKAGE_COUPLE_PRICE.toLocaleString("en-US");

// Individual documents are "starting at" prices (Michael, 2026-12-04).
// The numbers also feed the homepage JSON-LD offer catalog as minPrice.
export const WILL_ONLY_PRICE = 795;
export const POA_PRICE = 395;
export const AHCD_PRICE = 250;
export const TRUST_AMENDMENT_PRICE = 595;

const startingAt = (n) => "$" + n.toLocaleString("en-US") + "+";
export const WILL_ONLY_PRICE_DISPLAY = startingAt(WILL_ONLY_PRICE);
export const POA_PRICE_DISPLAY = startingAt(POA_PRICE);
export const AHCD_PRICE_DISPLAY = startingAt(AHCD_PRICE);
export const TRUST_AMENDMENT_PRICE_DISPLAY = startingAt(TRUST_AMENDMENT_PRICE);

// Hospital and bedside travel for ill or hospitalized clients within 10 miles
// of San Francisco: a flat fee, charged once the fee agreement is signed; the
// consultation itself still starts by phone (Michael, 2026-12-04).
export const TRAVEL_FEE_DISPLAY = "$500";

// The trust package includes one deed transfer. Each further deed, prepared
// and recorded the same way, is a flat fee per deed, not a "starting at"
// price, with county recording fees passed through on top (2026-12-07;
// recording-fee wording 2026-12-12, pending Michael's confirmation).
export const ADDITIONAL_DEED_PRICE = 450;
export const ADDITIONAL_DEED_PRICE_DISPLAY =
  "$" + ADDITIONAL_DEED_PRICE.toLocaleString("en-US");
