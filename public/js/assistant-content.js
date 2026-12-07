// Curated concierge flows, CA-compliant disclosures, and page-aware topic
// ordering for the website assistant drawer.
// All fees, timelines, meeting options, and product codes come from their
// single-source-of-truth modules so copy cannot drift from the site.
import {
  TRUST_PACKAGE_PRICE_DISPLAY,
  TRUST_PACKAGE_COUPLE_PRICE_DISPLAY,
  WILL_ONLY_PRICE_DISPLAY,
  POA_PRICE_DISPLAY,
  AHCD_PRICE_DISPLAY,
  TRUST_AMENDMENT_PRICE_DISPLAY,
  TRAVEL_FEE_DISPLAY,
} from "./pricing.js";
import { BOOKING_URL } from "./booking-url.js";
import { REPLY_TIME } from "./reply-time.js";
import { CONSULT_MINUTES, MEETING_OPTIONS } from "./consultation.js";
import productContract from "./product-contract.json";
import { FIRM_PHONE_DISPLAY, FIRM_PHONE_HREF } from "./assistant-config.js";

export { BOOKING_URL };

export const DISCLOSURE_TEXT =
  "I am an automated assistant for Michael Lehr Estate Planning, not a live attorney. I share general site information only, not legal advice. Using this assistant does not create an attorney-client relationship. Please do not share confidential details like account numbers, medical records, or private family matters here.";

export const SERVICE_OPTIONS = productContract.products;

export const ASSISTANT_TOPICS = [
  {
    id: "planning",
    label: "Start or update an estate plan",
    serviceCode: "TRUST_PACKAGE",
    summary:
      "Michael builds flat-fee California estate plans tailored to your family and assets, with a written fee outline before work begins.",
    details: [
      `Complete Living Trust Package starting at ${TRUST_PACKAGE_PRICE_DISPLAY} for an individual or ${TRUST_PACKAGE_COUPLE_PRICE_DISPLAY} for a couple.`,
      "Package includes a revocable living trust, pour-over will, power of attorney, health care directive, HIPAA releases, and one California deed.",
      `Standalone options starting at ${WILL_ONLY_PRICE_DISPLAY} for a will, ${POA_PRICE_DISPLAY} for a power of attorney, or ${AHCD_PRICE_DISPLAY} for a health care directive.`,
      `Trust amendments starting at ${TRUST_AMENDMENT_PRICE_DISPLAY} help update an existing California plan.`,
    ],
    links: [
      { label: "See estate planning packages", href: "services.html" },
      {
        label: "Read about California living trusts",
        href: "living-trusts.html",
      },
    ],
    primaryAction: "book",
  },
  {
    id: "fees",
    label: "Fees, timeline, and consultations",
    serviceCode: "TRUST_PACKAGE",
    summary: `Complimentary ${CONSULT_MINUTES}-minute consultations are held by ${MEETING_OPTIONS}, and Michael replies to messages within ${REPLY_TIME}.`,
    details: [
      `Your ${CONSULT_MINUTES}-minute consultation is remote by ${MEETING_OPTIONS}, with evening and weekend times available at no extra charge.`,
      `Living Trust packages start at ${TRUST_PACKAGE_PRICE_DISPLAY} for individuals or ${TRUST_PACKAGE_COUPLE_PRICE_DISPLAY} for couples, with standalone documents starting at ${AHCD_PRICE_DISPLAY}.`,
      "You receive a written fee outline up front before any drafting work begins.",
      `If you send a message instead of booking, Michael replies within ${REPLY_TIME}.`,
    ],
    links: [
      {
        label: "See starting fees and packages",
        href: "services.html#which-service",
      },
      {
        label: "Read what to expect in your consultation",
        href: "what-to-expect.html",
      },
    ],
    primaryAction: "book",
  },
  {
    id: "probate-admin",
    label: "Probate or trust administration",
    serviceCode: "PROBATE_ADMINISTRATION",
    summary:
      "Michael guides executors through California probate court and advises successor trustees administering a living trust after a death.",
    details: [
      "In California, statutory ordinary probate fees are set by Probate Code as a percentage of the gross estate value.",
      "Full California probate proceedings typically take 9 to 18 months or more depending on court calendars, asset sales, or claims.",
      "Trust administration is quoted separately, with a consultation required to review the trust terms and estate assets.",
      "Small-estate procedures may apply when California assets fall below statutory thresholds.",
    ],
    links: [
      { label: "Read the California probate guide", href: "probate.html" },
      {
        label: "See successor trustee administration help",
        href: "trust-administration.html",
      },
    ],
    primaryAction: "form",
  },
  {
    id: "existing-plan",
    label: "Review or amend an existing trust",
    serviceCode: "TRUST_AMENDMENT",
    summary:
      "Major life events like marriage, children, property purchases, or out-of-state moves are common reasons to review an older trust.",
    details: [
      `Trust amendments start at ${TRUST_AMENDMENT_PRICE_DISPLAY} for targeted updates to an existing California revocable living trust.`,
      "A full trust restatement may fit older or multi-change trusts, with a consultation required before quoting fees.",
      "Michael can also review whether current deeds and financial accounts are properly titled in your trust.",
    ],
    links: [
      {
        label: "Review California living trust options",
        href: "living-trusts.html",
      },
    ],
    primaryAction: "book",
  },
  {
    id: "urgent-visit",
    label: "Ill or hospitalized client support",
    serviceCode: "NOT_SURE_OTHER",
    summary:
      "When a client is ill or hospitalized near San Francisco, Michael starts by phone and arranges bedside signing once retained.",
    details: [
      "Every urgent matter begins with a phone call with Michael to review capacity, timing, and document needs.",
      `Once a fee agreement is signed, a ${TRAVEL_FEE_DISPLAY} flat travel fee applies for hospital or bedside visits within 10 miles of San Francisco.`,
      `For time-sensitive hospital requests, call Michael directly at ${FIRM_PHONE_DISPLAY} or request a follow-up message.`,
    ],
    links: [
      { label: `Call ${FIRM_PHONE_DISPLAY}`, href: FIRM_PHONE_HREF },
      { label: "See hospital travel details", href: "what-to-expect.html" },
    ],
    primaryAction: "form",
  },
];

const PAGE_PRIORITY = [
  {
    match: /\/?(probate|trust-administration)(\.html)?$/,
    topicId: "probate-admin",
  },
  { match: /\/?living-trusts(\.html)?$/, topicId: "existing-plan" },
  {
    match: /\/?(services|process|what-to-expect)(\.html)?$/,
    topicId: "fees",
  },
];

/**
 * Return ASSISTANT_TOPICS ordered so the topic most relevant to pathname comes first.
 */
export function getOrderedTopics(pathname = "") {
  const normalized = String(pathname || "")
    .split(/[?#]/)[0]
    .toLowerCase();
  const rule = PAGE_PRIORITY.find(({ match }) => match.test(normalized));
  if (!rule) return [...ASSISTANT_TOPICS];

  const priorityIndex = ASSISTANT_TOPICS.findIndex(
    (topic) => topic.id === rule.topicId,
  );
  if (priorityIndex <= 0) return [...ASSISTANT_TOPICS];

  return [
    ASSISTANT_TOPICS[priorityIndex],
    ...ASSISTANT_TOPICS.slice(0, priorityIndex),
    ...ASSISTANT_TOPICS.slice(priorityIndex + 1),
  ];
}
