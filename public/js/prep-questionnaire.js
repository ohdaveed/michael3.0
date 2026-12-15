// Prefills the optional pre-consultation questionnaire link on
// booking-confirmed.html from Calendly's event details.
//
// The Calendly event type redirects to
//   https://www.lehr-law.com/booking-confirmed.html
// With "Pass event details to your redirect page" on, Calendly appends the
// invitee's name, email and start time. Jotform prefills a field from a URL
// parameter named after the field's unique name, so each Calendly key is
// mapped to the Jotform field it fills (form 263420162488053; the start time
// goes to a hidden field). If a field is recreated in the Jotform builder its
// unique name changes, and this map must be updated to match.
//
// The name arrives under one of two keys. Calendly's redirect-variable list
// marks both `invitee_full_name` and `invitee_first_name` "when applicable":
// an event type that collects a single name field sends the full name, and one
// that collects first and last separately sends the halves. The questionnaire
// asks for a single full name, so a split name is joined back together rather
// than mapped to a field the form does not have.
//
// The details go to Jotform and nowhere else: analytics strips them from the
// URL (partials/head-analytics.html), and they are removed from the address
// bar here so a reload, bookmark or shared link cannot carry them. Nothing is
// stored.
import { sendEvent } from "./analytics.js";

const PREFILL = {
  invitee_email: "q4_email2",
  event_start_time: "event_start_time",
};
const NAME_FIELD = "q3_textbox1";
const MAX_VALUE_LENGTH = 200;

// The full name as Calendly sent it, or the first and last halves joined.
function inviteeName(params) {
  const full = params.get("invitee_full_name");
  if (full && full.trim()) return full.trim();
  return ["invitee_first_name", "invitee_last_name"]
    .map((key) => (params.get(key) || "").trim())
    .filter(Boolean)
    .join(" ");
}

const link = document.querySelector("#prepQuestionnaire a[href]");

if (link) {
  const params = new URLSearchParams(window.location.search);
  // consult_booked: only a real Calendly redirect carries these keys, so a
  // visit from a bookmark or a link isn't counted. Sent before the keys are
  // stripped below; no invitee detail goes with it.
  if (params.has("invitee_email") || params.has("event_start_time")) {
    sendEvent("consult_booked", {});
  }
  link.addEventListener("click", () => {
    sendEvent("questionnaire_click", { link_location: "booking-confirmed" });
  });
  const url = new URL(link.href);
  for (const [from, to] of Object.entries(PREFILL)) {
    const value = params.get(from);
    if (value) url.searchParams.set(to, value.slice(0, MAX_VALUE_LENGTH));
  }
  const name = inviteeName(params);
  if (name) url.searchParams.set(NAME_FIELD, name.slice(0, MAX_VALUE_LENGTH));
  link.href = url.href;

  if (window.location.search) {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.hash,
    );
  }
}
