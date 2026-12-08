"use strict";

// Creates single-use Calendly booking links, one per approved lead, so a
// link can't be forwarded and reused.
//
// Only 429 is retried. A 5xx on a POST may still have created the link, so a
// retry could create a second one (the same reasoning as lib/graph-client.js).

const ENDPOINT = "https://api.calendly.com/scheduling_links";
const MAX_BACKOFF_MS = 8000;

function retryDelayMs(header, attempt) {
  const seconds = Number(header);
  if (header !== null && Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  return Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);
}

function createCalendlyClient({
  token,
  eventTypeUri,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxAttempts = 3,
}) {
  async function createSingleUseLink() {
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          max_event_count: 1,
          owner: eventTypeUri,
          owner_type: "EventType",
        }),
      });

      if (res.status === 429 && attempt + 1 < maxAttempts) {
        await sleep(retryDelayMs(res.headers.get("retry-after"), attempt));
        continue;
      }

      if (!res.ok) {
        // The response body is left out: it can echo request details.
        const err = new Error(
          `Calendly scheduling_links failed with ${res.status}`,
        );
        err.status = res.status;
        throw err;
      }

      const body = await res.json();
      const url = body && body.resource && body.resource.booking_url;
      if (!url) {
        const err = new Error("Calendly response had no booking_url");
        err.status = res.status;
        throw err;
      }
      return url;
    }
  }

  return { createSingleUseLink };
}

module.exports = { createCalendlyClient };
