// Entry point — import order matches the original single-file main.js's
// top-to-bottom execution order so page behavior is unchanged.
// error-reporting.js comes first so it is listening before anything else runs.
import "./error-reporting.js";
import "./scroll-reveal.js";
import "./analytics.js";
// lead-thanks.js runs early so an error in a later module cannot lose the
// generate_lead event on thank-you.html; it does nothing on other pages.
import "./lead-thanks.js";
import "./scroll-depth.js";
import "./nav.js";
import "./sticky-cta.js";
import "./decorative-icons.js";
import "./smooth-scroll.js";
import "./faq.js";
import "./jotform-embed.js";
import "./office-map.js";
import "./prep-questionnaire.js";
import "./quiz.js";
import "./stat-counters.js";
import "./probate-calculator.js";
import "./funding-checklist.js";
import "./onboarding-tour.js";
import "./section-subnav.js";
import "./hover-effects.js";
import "./process-timeline.js";
import "./web-vitals.js";
