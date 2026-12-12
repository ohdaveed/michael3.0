import { useIntersectionObserver } from "./hooks.js";

// Loads the office map on contact.html only once it nears the viewport.
// loading="lazy" alone starts the frame more than a screen early, and the
// map's own scripts then compete with the page's first paint and input. Only
// contact.html has a [data-map-src] frame, so this is a no-op elsewhere.
const frames = document.querySelectorAll("iframe[data-map-src]:not([src])");

if (frames.length > 0) {
  useIntersectionObserver(
    frames,
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        entry.target.src = entry.target.dataset.mapSrc;
      });
    },
    { rootMargin: "200px 0px" },
  );
}
