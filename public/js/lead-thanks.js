import { sendEvent } from "./analytics.js";

// Counts a contact-form lead on the thank-you page. Jotform's Thank You
// redirect sends the visitor's whole window to thank-you.html?lead=jotform,
// so contact.html is already gone when the form is submitted and cannot send
// the event itself. The submit button sits inside Jotform's cross-origin
// iframe, so Google Ads' "delayed navigation helper" (gtagSendEvent) has
// nothing on contact.html to attach to; this redirect is the one place a
// submitted lead is seen. Two events go out:
// - generate_lead: the GA4 recommended lead event.
// - conversion_event_submit_lead_form: the Google tag event the Google Ads
//   "Submit lead form" conversion listens for. No navigation follows, so it
//   needs no event_callback.
// The marker is removed straight away, so a reload or a shared link does not
// count the lead twice. Codes only: no names, emails or other details from
// the form ever reach analytics.
const url = new URL(window.location.href);

if (
  url.pathname.endsWith("/thank-you.html") &&
  url.searchParams.get("lead") === "jotform"
) {
  sendEvent("generate_lead", { method: "contact_form" });
  sendEvent("conversion_event_submit_lead_form", { method: "contact_form" });
  url.searchParams.delete("lead");
  window.history.replaceState(window.history.state, "", url.href);
}
