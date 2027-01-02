import { useIntersectionObserver } from "./hooks.js";

// === STICKY SECTION SUB-NAV (scroll-spy) ===
(function () {
  const subnav = document.getElementById("sectionSubnav");
  if (!subnav) return;

  const links = Array.from(subnav.querySelectorAll("a[href^='#']"));
  const targets = links
    .map((link) => {
      const id = decodeURIComponent(link.getAttribute("href").slice(1));
      const el = document.getElementById(id);
      return el ? { link, el } : null;
    })
    .filter(Boolean)
    // Page order. Services lists Probate second, so phones show it without
    // scrolling the menu, though its section comes last.
    .sort((a, b) =>
      a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING
        ? -1
        : 1,
    );

  if (!targets.length) return;

  function setActive(id) {
    links.forEach((link) => {
      const isActive =
        decodeURIComponent(link.getAttribute("href").slice(1)) === id;
      link.classList.toggle("active", isActive);
      if (isActive) {
        link.setAttribute("aria-current", "true");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  // The observed area runs from mid-screen up past the top of the page, so a
  // target stays "intersecting" once it has scrolled above mid-screen. The
  // last such target is the current section; above the first there is none.
  // This holds for instant jumps (Home, End) that skip sections, too.
  const passed = new Set();
  useIntersectionObserver(
    targets.map((t) => t.el),
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) passed.add(entry.target);
        else passed.delete(entry.target);
      });
      setActive(targets.filter((t) => passed.has(t.el)).pop()?.el.id);
    },
    { rootMargin: "100000px 0px -50% 0px", threshold: 0 },
  );
})();
