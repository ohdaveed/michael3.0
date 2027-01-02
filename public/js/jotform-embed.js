import productContract from "./product-contract.json";
import { useIntersectionObserver } from "./hooks.js";
import { sendEvent } from "./analytics.js";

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
    iframe.closest(".jotform-shell").hidden = false;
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
    // The first height message means the form has rendered.
    const shell = iframe.closest(".jotform-shell");
    if (shell && shell.dataset.state !== "ready") {
      // consult_form_view: the request form actually rendered, once per load.
      // The service is a product code, never anything the visitor typed.
      sendEvent("consult_form_view", {
        service: requestedProduct ? requestedProduct.code : "none",
      });
    }
    if (shell) shell.dataset.state = "ready";
  });

  // The frame is lazy, so time a slow load from when it nears the viewport,
  // not from page load. If no height message has come by then, the status
  // line points at the fallback links under the frame.
  const SLOW_MS = 10000;
  useIntersectionObserver(
    embeds,
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        const shell = entry.target.closest(".jotform-shell");
        const status = shell?.querySelector("[data-jotform-status]");
        if (!status) return;
        setTimeout(() => {
          if (shell.dataset.state !== "loading") return;
          shell.dataset.state = "slow";
          status.textContent = status.dataset.slowText;
        }, SLOW_MS);
      });
    },
    { rootMargin: "200px 0px" },
  );

  // An iframe never matches :focus-visible, and focus moving into a
  // cross-origin frame fires no focus event on the iframe element, only blur
  // on this window. So Tab into the frame rings it, a click into it does
  // not.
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
