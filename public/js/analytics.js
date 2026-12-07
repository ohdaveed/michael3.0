// GA4 custom events. Codes and locations only — never send names, email
// addresses, phone numbers, message content, or booking/matter IDs.

// For modules that report their own events (quiz.js). Same rule applies:
// params are codes, counts and locations only.
export function sendEvent(name, params) {
  if (typeof window.gtag !== "function") return;
  window.gtag("event", name, {
    ...params,
    page_path: window.location.pathname,
  });
}

function linkLocation(link) {
  if (link.dataset.ctaLocation) return link.dataset.ctaLocation;
  const section = link.closest("section[class], nav, footer");
  return section
    ? section.id || section.className.split(" ")[0] || section.tagName
    : "page";
}

document.addEventListener("click", (event) => {
  if (typeof window.gtag !== "function") return;

  // Consultation-request links also go to contact.html#message; checking
  // them first keeps them out of send_message_click below.
  const requestLink = event.target.closest('a[data-cta="request-consult"]');
  if (requestLink) {
    window.gtag("event", "request_consult_click", {
      link_location: linkLocation(requestLink),
      page_path: window.location.pathname,
    });
    return;
  }

  // Message links go to the form (#message); nav and footer "Contact" go to
  // the top of the page (#contact). Both count as a step towards a message,
  // including service-prefilled URLs (?service=<code>#message).
  const anchor = event.target.closest("a[href]");
  if (anchor) {
    let url;
    try {
      url = new URL(anchor.href, window.location.href);
    } catch {
      url = null;
    }
    if (
      url &&
      url.origin === window.location.origin &&
      url.pathname.endsWith("/contact.html") &&
      (url.hash === "#message" || url.hash === "#contact")
    ) {
      window.gtag("event", "send_message_click", {
        link_location: linkLocation(anchor),
        page_path: window.location.pathname,
      });
      return;
    }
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
