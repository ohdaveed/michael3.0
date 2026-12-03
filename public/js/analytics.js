// GA4 custom events. Codes and locations only — never send names, email
// addresses, phone numbers, message content, or booking/matter IDs.
function linkLocation(link) {
  if (link.dataset.ctaLocation) return link.dataset.ctaLocation;
  const section = link.closest("section[class], nav, footer");
  return section
    ? section.id || section.className.split(" ")[0] || section.tagName
    : "page";
}

document.addEventListener("click", (event) => {
  if (typeof window.gtag !== "function") return;

  const bookLink = event.target.closest('a[data-cta="book-consult"]');
  if (bookLink) {
    window.gtag("event", "book_consult_click", {
      link_location: linkLocation(bookLink),
      page_path: window.location.pathname,
    });
    // Booking links either open a new tab or scroll to #book on the same
    // page, so there is no navigation race with the event being sent.
    return;
  }

  // Message links go to the form (#message); nav and footer "Contact" go to
  // the top of the page (#contact). Both count as a step towards a message.
  const messageLink = event.target.closest(
    'a[href*="contact.html#message"], a[href*="contact.html#contact"]',
  );
  if (messageLink) {
    window.gtag("event", "send_message_click", {
      link_location: linkLocation(messageLink),
      page_path: window.location.pathname,
    });
    return;
  }

  const telLink = event.target.closest('a[href^="tel:"]');
  if (telLink) {
    window.gtag("event", "phone_click", {
      link_location: linkLocation(telLink),
      page_path: window.location.pathname,
    });
    return;
  }

  const mailLink = event.target.closest('a[href^="mailto:"]');
  if (mailLink) {
    window.gtag("event", "email_click", {
      link_location: linkLocation(mailLink),
      page_path: window.location.pathname,
    });
  }
});

// A completed booking in the on-page Calendly frame (index.html #book).
// Calendly posts the invitee's details with this message; only the fact of
// the booking is sent, never event.data.payload.
window.addEventListener("message", (event) => {
  if (typeof window.gtag !== "function") return;
  if (event.origin !== "https://calendly.com") return;
  if (event.data?.event !== "calendly.event_scheduled") return;
  window.gtag("event", "book_consult_scheduled", {
    link_location: "home-inline",
    page_path: window.location.pathname,
  });
});
