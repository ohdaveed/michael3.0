import {
  useScroll,
  useScrollDirection,
  useIntersectionObserver,
} from "./hooks.js";

const stickyCta = document.getElementById("stickyCta");

if (stickyCta) {
  let pastFold = false;
  // In-page request buttons (and anything marked data-hides-sticky-cta, such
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
  };

  useIntersectionObserver(
    'main [data-cta="request-consult"], [data-hides-sticky-cta]',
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
