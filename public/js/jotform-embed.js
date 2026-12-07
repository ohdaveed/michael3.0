import productContract from "./product-contract.json";

// Loads the Jotform consultation request into its iframe on contact.html and
// keeps the frame sized to the form. Only contact.html has a
// [data-jotform-src] iframe, so this is a no-op on every other page.
//
// Submission is not detected here: Jotform's Thank You redirect navigates
// the top window to thank-you.html?lead=jotform, which unloads this page.
// js/lead-thanks.js counts the lead there.
const FORM_ORIGIN = "https://form.jotform.com";

const embeds = document.querySelectorAll("iframe[data-jotform-src]:not([src])");

if (embeds.length > 0) {
  // Practice-area cards on services.html link here with ?service=<code> so
  // the form arrives with "Services" already chosen. Jotform prefills a
  // field from its option *label*, not our stable code, so translate first.
  const requestedCode = new URLSearchParams(window.location.search).get(
    "service",
  );
  const requestedProduct = productContract.products.find(
    (p) => p.code === requestedCode,
  );

  // The form ID is the last path segment of the embed URL. Height messages
  // carry it, which tells this form's messages apart from any other.
  const formIds = new Map();

  embeds.forEach((iframe) => {
    const src = new URL(iframe.dataset.jotformSrc);
    if (requestedProduct) {
      src.searchParams.set("services", requestedProduct.label);
      // URLSearchParams writes spaces as "+"; a literal "+" is already %2B.
      src.search = src.searchParams.toString().replace(/\+/g, "%20");
    }
    formIds.set(src.pathname.split("/").filter(Boolean).pop(), iframe);
    iframe.src = src.toString();
  });

  // Jotform posts "setHeight:<px>:<formId>" while the form lays out.
  window.addEventListener("message", (event) => {
    if (event.origin !== FORM_ORIGIN || typeof event.data !== "string") return;
    const [kind, px, formId] = event.data.split(":");
    if (kind !== "setHeight") return;
    const iframe = formIds.get(formId);
    const height = Number.parseInt(px, 10);
    if (!iframe || !(height > 0)) return;
    iframe.style.height = `${height}px`;
  });

  // An iframe never matches :focus-visible, and focus moving into a
  // cross-origin frame fires no focus event on the iframe element, only blur
  // on this window. Same approach as booking-frame.js: Tab into the frame
  // rings it, a click into it does not.
  let viaKeyboard = false;
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Tab") viaKeyboard = true;
    },
    true,
  );
  document.addEventListener("pointerdown", () => (viaKeyboard = false), true);
  window.addEventListener("blur", () => {
    embeds.forEach((iframe) => {
      iframe.classList.toggle(
        "is-keyboard-focus",
        document.activeElement === iframe && viaKeyboard,
      );
    });
  });
  window.addEventListener("focus", () => {
    embeds.forEach((iframe) => iframe.classList.remove("is-keyboard-focus"));
  });
}
