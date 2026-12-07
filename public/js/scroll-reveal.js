import { useIntersectionObserver } from "./hooks.js";

// Scroll-triggered reveal. The positive bottom margin starts each element's
// short fade 64px before it scrolls into view, so it is already settling by
// the time it appears; threshold 0 means a jump that lands mid-section
// reveals everything on screen on the next frame instead of waiting for 15%
// of each element to show.
useIntersectionObserver(
  ".animate",
  (entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0, rootMargin: "0px 0px 64px 0px" },
);
