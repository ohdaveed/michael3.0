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

export const WILL_ONLY_PRICE_DISPLAY = "$750+";
export const POA_PRICE_DISPLAY = "$350+";
export const AHCD_PRICE_DISPLAY = "$250+";
export const TRUST_AMENDMENT_PRICE_DISPLAY = "$500+";
