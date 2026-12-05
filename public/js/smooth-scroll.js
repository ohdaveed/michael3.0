import { nav } from "./nav.js";

// Smooth scroll for same-page anchor links
document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener("click", function (e) {
    const hash = this.getAttribute("href");
    if (!hash || hash === "#" || hash.length < 2) return;
    const id = decodeURIComponent(hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    const navHeight = nav ? nav.offsetHeight : 0;
    const subnav = document.getElementById("sectionSubnav");
    const subnavHeight = subnav ? subnav.offsetHeight : 0;
    // Measured from the document, not offsetTop, which is relative to the
    // nearest positioned ancestor (e.g. a heading inside .cta-banner).
    const targetPosition =
      target.getBoundingClientRect().top +
      window.scrollY -
      navHeight -
      subnavHeight -
      20;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({
      top: targetPosition,
      behavior: reduceMotion ? "auto" : "smooth",
    });
    // preventDefault() also cancels the browser's focus move, so a keyboard
    // user would stay on the link (the skip link included). Move focus to the
    // target, making a non-focusable one programmatically focusable first.
    if (!target.hasAttribute("tabindex") && target.tabIndex < 0) {
      target.setAttribute("tabindex", "-1");
    }
    target.focus({ preventScroll: true });
  });
});
