import {
  useScroll,
  useScrollDirection,
  useIntersectionObserver,
} from "./hooks.js";

const stickyCta = document.getElementById("stickyCta");
// The round "send a message" button shares the pill's show/hide rule.
const stickyMessage = document.getElementById("stickyMessage");

// On a page with the on-page calendar (index.html #book), the pill and the
// nav's booking links scroll there like the page's other booking buttons.
// Elsewhere, and without JavaScript, they keep opening Calendly in a new
// tab. This runs before smooth-scroll.js binds same-page links (main.js
// import order).
if (document.getElementById("book")) {
  document
    .querySelectorAll('#stickyCta, nav [data-cta="book-consult"]')
    .forEach((link) => {
      link.setAttribute("href", "#book");
      link.removeAttribute("target");
      link.removeAttribute("rel");
      // The "(opens in a new tab)" note no longer applies. Only update
      // aria-label where one already exists (#stickyCta); setting it on
      // .nav-cta would overwrite its visible label ("Complimentary
      // Consultation") and fail WCAG 2.5.3 Label in Name.
      link.querySelectorAll(".sr-only").forEach((note) => note.remove());
      if (link.hasAttribute("aria-label")) {
        link.setAttribute("aria-label", "Book a consultation");
      }
    });
}

if (stickyCta) {
  let pastFold = false;
  // In-page booking buttons (and anything marked data-hides-sticky-cta, such
  // as the quiz result) currently on screen. While any is visible the pill
  // would duplicate it or sit on top of it, so it stays hidden.
  const onScreen = new Set();
  // On a phone the floating dock sat over body copy while people read, so
  // below 768px it slides away while scrolling down and returns on any
  // scroll up. Desktop keeps it in place.
  const phone = window.matchMedia("(max-width: 767px)");
  let scrollingDown = false;
  // A keyboard user on one of the dock's own links keeps it: hiding it would
  // make the focused link visibility: hidden and drop their focus.
  const dock = stickyCta.closest(".sticky-dock");
  const dockFocused = () => Boolean(dock?.matches(":focus-within"));

  const update = () => {
    const show =
      pastFold &&
      onScreen.size === 0 &&
      !(phone.matches && scrollingDown && !dockFocused());
    stickyCta.classList.toggle("visible", show);
    if (stickyMessage) stickyMessage.classList.toggle("visible", show);
  };

  useIntersectionObserver(
    'main [data-cta="book-consult"], [data-hides-sticky-cta]',
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) onScreen.add(entry.target);
        else onScreen.delete(entry.target);
      });
      update();
    },
  );

  const scrollDirection = useScrollDirection((direction) => {
    scrollingDown = direction === "down";
    update();
  });
  // Rotating or resizing across the breakpoint re-applies the rule. A scroll
  // made at desktop width doesn't count as a phone scroll down, so start the
  // direction afresh.
  phone.addEventListener("change", () => {
    scrollingDown = false;
    scrollDirection.reset();
    update();
  });
  dock?.addEventListener("focusin", update);
  dock?.addEventListener("focusout", update);

  useScroll(
    (isPassed) => {
      pastFold = isPassed;
      update();
    },
    () => window.innerHeight * 0.8,
  );
}
