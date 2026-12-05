// Prefills the optional pre-consultation questionnaire link on
// booking-confirmed.html from Calendly's event details.
//
// The Calendly event type redirects to
//   https://www.lehr-law.com/booking-confirmed.html
// With "Pass event details to your redirect page" on, Calendly appends the
// invitee's name, email and start time; the Tally form has hidden fields with
// the same names, so they prefill it. The details go to Tally and nowhere
// else: analytics strips them from the URL (partials/head-analytics.html), and
// they are removed from the address bar here so a reload, bookmark or shared
// link cannot carry them. Nothing is stored.
const PREFILL = ["invitee_full_name", "invitee_email", "event_start_time"];
const MAX_VALUE_LENGTH = 200;

const link = document.querySelector("#prepQuestionnaire a[href]");

if (link) {
  const params = new URLSearchParams(window.location.search);
  const url = new URL(link.href);
  for (const name of PREFILL) {
    const value = params.get(name);
    if (value) url.searchParams.set(name, value.slice(0, MAX_VALUE_LENGTH));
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
