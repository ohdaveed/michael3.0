// Uncaught JavaScript errors → GA4 "js_error", so a broken calculator, quiz
// or booking embed shows up in reports instead of failing silently.
// Imported first in main.js so it is listening before the other modules run.
//
// Messages can echo page data, so they are scrubbed of anything shaped like
// an email address or a phone/ID number and cut to GA4's 100-character
// parameter limit. Errors from other origins (browser extensions, third-party
// scripts, the opaque "Script error.") are not ours to fix and are dropped.
import { sendEvent } from "./analytics.js";

const MAX_PER_PAGE = 5;
let reported = 0;

function scrub(text) {
  return String(text || "")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/\+?\d[\d\s().-]{5,}\d/g, "[number]")
    .slice(0, 100);
}

function report(message, source) {
  if (reported >= MAX_PER_PAGE) return;
  reported += 1;
  sendEvent("js_error", {
    error_message: scrub(message) || "(no message)",
    error_source: source,
  });
}

function sameOrigin(url) {
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

window.addEventListener("error", (event) => {
  // Resource load failures (img/script 404s) arrive here without a message.
  if (!(event instanceof ErrorEvent)) return;
  if (!event.filename || !sameOrigin(event.filename)) return;
  const file = new URL(event.filename).pathname.split("/").pop() || "page";
  report(event.error?.message || event.message, `${file}:${event.lineno}`);
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  report(reason instanceof Error ? reason.message : reason, "promise");
});
