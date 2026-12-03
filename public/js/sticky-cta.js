import { useScroll, useIntersectionObserver } from "./hooks.js";

const stickyCta = document.getElementById("stickyCta");
// The round "send a message" button shares the pill's show/hide rule.
const stickyMessage = document.getElementById("stickyMessage");

// On a page with the on-page calendar (index.html #book), the pill scrolls
// there like the page's other booking buttons. Elsewhere, and without
// JavaScript, it keeps opening Calendly in a new tab. This runs before
// smooth-scroll.js binds same-page links (main.js import order).
if (stickyCta && document.getElementById("book")) {
  stickyCta.setAttribute("href", "#book");
  stickyCta.removeAttribute("target");
  stickyCta.removeAttribute("rel");
  stickyCta.setAttribute("aria-label", "Book a free consultation");
}

if (stickyCta) {
  let pastFold = false;
  // In-page booking buttons (and anything marked data-hides-sticky-cta, such
  // as the quiz result) currently on screen. While any is visible the pill
  // would duplicate it or sit on top of it, so it stays hidden.
  const onScreen = new Set();

  const update = () => {
    const show = pastFold && onScreen.size === 0;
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

  useScroll(
    (isPassed) => {
      pastFold = isPassed;
      update();
    },
    () => window.innerHeight * 0.8,
  );
}
