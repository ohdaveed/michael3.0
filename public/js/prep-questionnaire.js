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
// The details go to Jotform and nowhere else: analytics strips them from the
// URL (partials/head-analytics.html), and they are removed from the address
// bar here so a reload, bookmark or shared link cannot carry them. Nothing is
// stored.
const PREFILL = {
  invitee_full_name: "q3_textbox1",
  invitee_email: "q4_email2",
  event_start_time: "event_start_time",
};
const MAX_VALUE_LENGTH = 200;

const link = document.querySelector("#prepQuestionnaire a[href]");

if (link) {
  const params = new URLSearchParams(window.location.search);
  const url = new URL(link.href);
  for (const [from, to] of Object.entries(PREFILL)) {
    const value = params.get(from);
    if (value) url.searchParams.set(to, value.slice(0, MAX_VALUE_LENGTH));
  }
  link.href = url.href;

  if (window.location.search) {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.hash,
    );
  }
}
