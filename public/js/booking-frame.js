// Sizes the on-page Calendly frame (index.html #book) to its content, as
// Calendly's own widget script would, so the calendar never scrolls inside
// its box. Calendly posts calendly.page_height as each step renders; the CSS
// height in sections/booking.css is the fallback until the first message.
const MIN_HEIGHT = 400;
const MAX_HEIGHT = 2500;

const frame = document.getElementById("bookingFrame");

if (frame) {
  // Tab into the frame rings the card; a click into it does not.
  let viaKeyboard = false;
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Tab") viaKeyboard = true;
    },
    true,
  );
  document.addEventListener("pointerdown", () => (viaKeyboard = false), true);
  // Focus moving into a cross-origin frame fires no focus event on the
  // iframe element, only blur on this window with the frame left active.
  window.addEventListener("blur", () => {
    const inFrame = document.activeElement === frame;
    frame.parentElement.classList.toggle(
      "is-keyboard-focus",
      inFrame && viaKeyboard,
    );
  });
  window.addEventListener("focus", () => {
    frame.parentElement.classList.remove("is-keyboard-focus");
  });

  window.addEventListener("message", (event) => {
    if (event.origin !== "https://calendly.com") return;
    // Any Calendly message means the calendar rendered; drop the placeholder
    // that stands in for it when the frame is blocked or slow.
    if (typeof event.data?.event === "string") {
      frame.parentElement.dataset.ready = "";
    }
    if (event.data?.event !== "calendly.page_height") return;
    const height = Number.parseInt(event.data.payload?.height, 10);
    if (!Number.isFinite(height)) return;
    if (height < MIN_HEIGHT || height > MAX_HEIGHT) return;
    frame.style.height = `${height}px`;
  });
}
