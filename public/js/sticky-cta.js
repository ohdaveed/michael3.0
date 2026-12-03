import { useScroll, useIntersectionObserver } from "./hooks.js";

const stickyCta = document.getElementById("stickyCta");

if (stickyCta) {
  let pastFold = false;
  // In-page booking buttons (and anything marked data-hides-sticky-cta, such
  // as the quiz result) currently on screen. While any is visible the pill
  // would duplicate it or sit on top of it, so it stays hidden.
  const onScreen = new Set();

  const update = () => {
    stickyCta.classList.toggle("visible", pastFold && onScreen.size === 0);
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
