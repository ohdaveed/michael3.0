import { navLinks } from "./nav.js";

// Only wire up hover-driven polish (underline sweep, card tilt) for
// mice/trackpads — touch devices have no meaningful "cursor
// position" and prefers-reduced-motion users opted out of decorative motion.
const supportsHoverPolish =
  window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// === CURSOR-AWARE NAV UNDERLINE ===
// Sets the ::after underline's transform-origin to wherever the cursor
// entered the link, so the gold line grows outward from that point
// instead of always sweeping left-to-right.
if (supportsHoverPolish && navLinks) {
  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("mouseenter", (e) => {
      const rect = link.getBoundingClientRect();
      const originPct = rect.width
        ? ((e.clientX - rect.left) / rect.width) * 100
        : 50;
      link.style.setProperty(
        "--underline-origin",
        Math.min(100, Math.max(0, originPct)) + "%",
      );
    });
  });
}

// === MAGNETIC TILT ON CARDS ===
// Subtle perspective tilt following the cursor position within the card,
// scoped to the grid cards that already have a hover-lift affordance.
if (supportsHoverPolish) {
  const tiltCards = document.querySelectorAll(
    ".doc-card, .practice-card, .case-card",
  );
  const TILT_MAX_DEG = 6;

  tiltCards.forEach((card) => {
    card.style.transformStyle = "preserve-3d";
    card.style.willChange = "transform";

    card.addEventListener("mousemove", (e) => {
      const rect = card.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      const rotateY = px * TILT_MAX_DEG * 2;
      const rotateX = py * -TILT_MAX_DEG * 2;
      card.style.transform =
        "perspective(800px) rotateX(" +
        rotateX.toFixed(2) +
        "deg) rotateY(" +
        rotateY.toFixed(2) +
        "deg) translateY(-3px)";
    });

    card.addEventListener("mouseleave", () => {
      card.style.transform = "";
    });
  });
}
