import {
  DISCLOSURE_TEXT,
  SERVICE_OPTIONS,
  getOrderedTopics,
} from "./assistant-content.js";
import {
  CHAT_API_URL,
  FIRM_PHONE_DISPLAY,
  FIRM_PHONE_HREF,
} from "./assistant-config.js";
import { BOOKING_URL } from "./booking-url.js";
import { REPLY_TIME } from "./reply-time.js";
import { sendEvent } from "./analytics.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SEARCH_DEBOUNCE_MS = 300;
const MAX_FAQ_MATCHES = 3;

function createSvgIcon(paths, size = 18) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  for (const spec of paths) {
    const el = document.createElementNS(SVG_NS, spec.tag);
    for (const [attr, val] of Object.entries(spec.attrs)) {
      el.setAttribute(attr, val);
    }
    svg.appendChild(el);
  }
  return svg;
}

function createCloseIcon() {
  return createSvgIcon([
    { tag: "line", attrs: { x1: "18", y1: "6", x2: "6", y2: "18" } },
    { tag: "line", attrs: { x1: "6", y1: "6", x2: "18", y2: "18" } },
  ]);
}

function createArrowIcon(direction = "right") {
  const polyline = direction === "left" ? "15 18 9 12 15 6" : "9 18 15 12 9 6";
  return createSvgIcon([{ tag: "polyline", attrs: { points: polyline } }], 16);
}

function createBookingLink(className) {
  const link = document.createElement("a");
  link.href = BOOKING_URL;
  link.target = "_blank";
  link.rel = "noopener";
  link.dataset.cta = "book-consult";
  link.dataset.ctaLocation = "assistant";
  link.className = className;
  link.append("Book a Complimentary Consultation");

  const sr = document.createElement("span");
  sr.className = "sr-only";
  sr.textContent = " (opens in a new tab)";
  link.appendChild(sr);
  return link;
}

function createPhoneLink(className) {
  const link = document.createElement("a");
  link.href = FIRM_PHONE_HREF;
  link.dataset.ctaLocation = "assistant";
  link.className = className;
  link.textContent = `Call ${FIRM_PHONE_DISPLAY}`;
  return link;
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function countDigits(value) {
  return (value.match(/\d/g) || []).length;
}

function validateLeadValues({ firstName, lastName, email, phone, message }) {
  const errors = [];
  if (!firstName) {
    errors.push({ key: "firstName", text: "Please enter your first name." });
  }
  if (!lastName) {
    errors.push({ key: "lastName", text: "Please enter your last name." });
  }
  if (email && !isValidEmail(email)) {
    errors.push({ key: "email", text: "Please enter a valid email address." });
  }
  if (!email && !phone) {
    const missingContact = "Please provide an email address or phone number.";
    errors.push({ key: "email", text: missingContact });
    errors.push({ key: "phone", text: missingContact });
  } else if (phone && countDigits(phone) < 7) {
    errors.push({
      key: "phone",
      text: "Please enter a phone number with at least 7 digits.",
    });
  }
  if (!message) {
    errors.push({
      key: "message",
      text: "Please share a brief note about how Michael can help.",
    });
  }
  return errors;
}

function createFieldGroup({
  id,
  name,
  labelText,
  type = "text",
  autocomplete,
  maxLength,
  required = false,
  helperId,
  helperText,
  multiline = false,
}) {
  const group = document.createElement("div");
  group.className = "assistant-field";

  const label = document.createElement("label");
  label.htmlFor = id;
  label.className = "assistant-label";
  label.textContent = labelText;

  const control = multiline
    ? document.createElement("textarea")
    : document.createElement("input");
  control.id = id;
  control.name = name;
  control.className = multiline
    ? "assistant-input assistant-textarea"
    : "assistant-input";
  if (multiline) {
    control.rows = 4;
  } else {
    control.type = type;
  }
  if (autocomplete) control.autocomplete = autocomplete;
  if (maxLength) control.maxLength = maxLength;
  if (required) control.required = true;

  const errorEl = document.createElement("p");
  errorEl.id = `${id}Error`;
  errorEl.className = "assistant-field-error";
  errorEl.hidden = true;

  const base = helperId && helperText ? helperId : "";
  control.dataset.baseDescribedBy = base;
  if (base) {
    control.setAttribute("aria-describedby", base);
  }

  group.append(label, control);
  if (helperId && helperText) {
    const helper = document.createElement("p");
    helper.id = helperId;
    helper.className = "assistant-helper";
    helper.textContent = helperText;
    group.appendChild(helper);
  }
  group.appendChild(errorEl);
  return { group, control, errorEl };
}

function setFieldError(field, message) {
  const { control, errorEl } = field;
  const base = control.dataset.baseDescribedBy || "";
  if (message) {
    control.setAttribute("aria-invalid", "true");
    control.setAttribute(
      "aria-describedby",
      base ? `${base} ${errorEl.id}` : errorEl.id,
    );
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    control.removeAttribute("aria-invalid");
    if (base) {
      control.setAttribute("aria-describedby", base);
    } else {
      control.removeAttribute("aria-describedby");
    }
    errorEl.textContent = "";
    errorEl.hidden = true;
  }
}

function createFaqSearcher() {
  let fuseInstance = null;
  let loadPromise = null;
  let loadFailed = false;

  function ensureIndex() {
    if (fuseInstance) return Promise.resolve(fuseInstance);
    if (loadFailed) return Promise.resolve(null);
    if (!loadPromise) {
      loadPromise = Promise.all([
        import("fuse.js"),
        import("virtual:faq-index"),
      ])
        .then(([{ default: Fuse }, { FAQ_ENTRIES }]) => {
          fuseInstance = new Fuse(FAQ_ENTRIES, {
            keys: [
              { name: "question", weight: 0.7 },
              { name: "answer", weight: 0.3 },
            ],
            threshold: 0.35,
            ignoreLocation: true,
          });
          return fuseInstance;
        })
        .catch(() => {
          loadFailed = true;
          loadPromise = null;
          return null;
        });
    }
    return loadPromise;
  }

  return { ensureIndex };
}

function createHeader({ onClose }) {
  const header = document.createElement("div");
  header.className = "assistant-header";

  const headerText = document.createElement("div");
  headerText.className = "assistant-header-text";

  const eyebrow = document.createElement("p");
  eyebrow.className = "assistant-eyebrow";
  eyebrow.textContent = "Automated Site Guide";

  const title = document.createElement("h2");
  title.id = "assistantDialogTitle";
  title.className = "assistant-title";
  title.textContent = "Michael Lehr Estate Planning";

  headerText.append(eyebrow, title);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.id = "assistantCloseBtn";
  closeBtn.className = "assistant-close";
  closeBtn.setAttribute("aria-label", "Close assistant");
  closeBtn.appendChild(createCloseIcon());
  closeBtn.addEventListener("click", onClose);

  header.append(headerText, closeBtn);
  return { header, closeBtn };
}

function renderSearchFallback(container, statusEl) {
  container.replaceChildren();
  const note = document.createElement("p");
  note.className = "assistant-empty-note";
  note.textContent = "FAQ search could not load right now.";
  const link = document.createElement("a");
  link.href = "faq.html";
  link.className = "assistant-faq-link";
  link.textContent = "Browse all FAQs";
  container.append(note, link);
  container.hidden = false;
  if (statusEl) {
    statusEl.textContent = "FAQ search could not load right now.";
  }
}

function renderSearchMatches(container, results, query, onAskAbout) {
  container.replaceChildren();
  const topMatches = results.slice(0, MAX_FAQ_MATCHES);

  if (topMatches.length === 0) {
    const note = document.createElement("p");
    note.className = "assistant-empty-note";
    note.textContent = "No FAQ entry matched that search.";

    const askBtn = document.createElement("button");
    askBtn.type = "button";
    askBtn.id = "assistantEmptyAskBtn";
    askBtn.className = "btn-secondary-dark assistant-btn-secondary";
    askBtn.textContent = "Ask Michael about this";
    askBtn.addEventListener("click", () => onAskAbout(query));

    container.append(note, askBtn);
    container.hidden = false;
    return;
  }

  const list = document.createElement("ul");
  list.className = "assistant-faq-list";

  for (const match of topMatches) {
    const entry = match.item;
    const li = document.createElement("li");
    li.className = "assistant-faq-item";

    const question = document.createElement("p");
    question.className = "assistant-faq-question";
    question.textContent = entry.question;

    const answer = document.createElement("p");
    answer.className = "assistant-faq-answer";
    answer.textContent = entry.answer;

    const link = document.createElement("a");
    link.href = `faq.html#${encodeURIComponent(entry.id)}`;
    link.className = "assistant-faq-link";
    link.textContent = "Read full answer on FAQ page";

    li.append(question, answer, link);
    list.appendChild(li);
  }

  container.appendChild(list);
  container.hidden = false;
}

function createHomeView({
  searcher,
  onSelectTopic,
  onOpenForm,
  onAskAboutSearch,
}) {
  const view = document.createElement("div");
  view.id = "assistantHomeView";
  view.className = "assistant-view";

  const disclosure = document.createElement("p");
  disclosure.className = "assistant-disclosure";
  disclosure.textContent = DISCLOSURE_TEXT;

  const searchSection = document.createElement("div");
  searchSection.className = "assistant-search-section";

  const searchLabel = document.createElement("label");
  searchLabel.htmlFor = "assistantFaqSearch";
  searchLabel.className = "assistant-label";
  searchLabel.textContent = "Search estate planning FAQs";

  const searchWrap = document.createElement("div");
  searchWrap.className = "assistant-search-wrap";

  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.id = "assistantFaqSearch";
  searchInput.className = "assistant-input assistant-search-input";
  searchInput.placeholder = "e.g. living trust, probate, Medi-Cal";
  searchInput.autocomplete = "off";

  const searchClearBtn = document.createElement("button");
  searchClearBtn.type = "button";
  searchClearBtn.id = "assistantFaqClear";
  searchClearBtn.className = "assistant-search-clear";
  searchClearBtn.setAttribute("aria-label", "Clear FAQ search");
  searchClearBtn.hidden = true;
  searchClearBtn.appendChild(createCloseIcon());

  searchWrap.append(searchInput, searchClearBtn);

  const searchStatus = document.createElement("p");
  searchStatus.id = "assistantFaqStatus";
  searchStatus.className = "sr-only";
  searchStatus.setAttribute("aria-live", "polite");

  const searchResults = document.createElement("div");
  searchResults.id = "assistantFaqResults";
  searchResults.className = "assistant-faq-results";
  searchResults.hidden = true;

  searchSection.append(searchLabel, searchWrap, searchStatus, searchResults);

  const topicsSection = document.createElement("div");
  topicsSection.className = "assistant-topics-section";

  const topicsHeading = document.createElement("h3");
  topicsHeading.id = "assistantTopicsHeading";
  topicsHeading.className = "assistant-section-title";
  topicsHeading.tabIndex = -1;
  topicsHeading.textContent = "Common estate planning topics";

  const topicList = document.createElement("ul");
  topicList.id = "assistantTopicList";
  topicList.className = "assistant-topic-list";

  for (const topic of getOrderedTopics(window.location.pathname)) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "assistant-topic-btn";
    btn.dataset.topicId = topic.id;

    const span = document.createElement("span");
    span.textContent = topic.label;
    btn.append(span, createArrowIcon("right"));
    btn.addEventListener("click", () => {
      sendEvent("assistant_topic_select", { topic_id: topic.id });
      onSelectTopic(topic);
    });
    li.appendChild(btn);
    topicList.appendChild(li);
  }

  topicsSection.append(topicsHeading, topicList);

  const homeActions = document.createElement("div");
  homeActions.className = "assistant-actions";

  const homeBookLink = createBookingLink("btn-primary assistant-btn-primary");
  const homeFollowupBtn = document.createElement("button");
  homeFollowupBtn.type = "button";
  homeFollowupBtn.id = "assistantHomeFollowupBtn";
  homeFollowupBtn.className = "btn-secondary-dark assistant-btn-secondary";
  homeFollowupBtn.textContent = "Have Michael follow up";
  homeFollowupBtn.addEventListener("click", onOpenForm);

  homeActions.append(homeBookLink, homeFollowupBtn);
  view.append(disclosure, searchSection, topicsSection, homeActions);

  let searchTimer = null;

  async function handleSearchInput() {
    const query = searchInput.value.trim();
    searchClearBtn.hidden = query.length === 0;
    clearTimeout(searchTimer);

    if (query.length === 0) {
      searchResults.hidden = true;
      searchResults.replaceChildren();
      searchStatus.textContent = "";
      return;
    }

    const fuse = await searcher.ensureIndex();
    const latestQuery = searchInput.value.trim();
    if (!latestQuery) {
      clearTimeout(searchTimer);
      searchResults.hidden = true;
      searchResults.replaceChildren();
      searchStatus.textContent = "";
      return;
    }

    if (!fuse) {
      clearTimeout(searchTimer);
      renderSearchFallback(searchResults, searchStatus);
      return;
    }

    const results = fuse.search(latestQuery);
    renderSearchMatches(searchResults, results, latestQuery, onAskAboutSearch);

    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchStatus.textContent = `${results.length} FAQ match${results.length === 1 ? "" : "es"} found.`;
      sendEvent("assistant_faq_search", { result_count: results.length });
    }, SEARCH_DEBOUNCE_MS);
  }

  searchInput.addEventListener("input", handleSearchInput);
  searchClearBtn.addEventListener("click", () => {
    searchInput.value = "";
    handleSearchInput();
    searchInput.focus();
  });

  return { view, searchInput, topicsHeading };
}

function createTopicView({ onBack, onFollowup }) {
  const view = document.createElement("div");
  view.id = "assistantTopicView";
  view.className = "assistant-view";
  view.hidden = true;

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.id = "assistantTopicBackBtn";
  backBtn.className = "assistant-back-btn";
  backBtn.append(
    createArrowIcon("left"),
    document.createTextNode("Back to topics"),
  );
  backBtn.addEventListener("click", onBack);

  const title = document.createElement("h3");
  title.id = "assistantTopicTitle";
  title.className = "assistant-view-title";
  title.tabIndex = -1;

  const summary = document.createElement("p");
  summary.id = "assistantTopicSummary";
  summary.className = "assistant-topic-summary";

  const detailsList = document.createElement("ul");
  detailsList.id = "assistantTopicDetails";
  detailsList.className = "assistant-topic-details";

  const linksList = document.createElement("ul");
  linksList.id = "assistantTopicLinks";
  linksList.className = "assistant-topic-links";

  const actions = document.createElement("div");
  actions.id = "assistantTopicActions";
  actions.className = "assistant-actions";

  view.append(backBtn, title, summary, detailsList, linksList, actions);

  function render(topic) {
    title.textContent = topic.label;
    summary.textContent = topic.summary;

    detailsList.replaceChildren();
    for (const detail of topic.details) {
      const li = document.createElement("li");
      li.textContent = detail;
      detailsList.appendChild(li);
    }

    linksList.replaceChildren();
    const secondaryLinks =
      topic.id === "urgent-visit"
        ? topic.links.filter((item) => item.href !== FIRM_PHONE_HREF)
        : topic.links;
    linksList.hidden = secondaryLinks.length === 0;
    for (const item of secondaryLinks) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = item.href;
      a.className = "assistant-topic-link";
      a.textContent = item.label;
      li.appendChild(a);
      linksList.appendChild(li);
    }

    actions.replaceChildren();
    const followupBtn = document.createElement("button");
    followupBtn.type = "button";
    followupBtn.className =
      topic.primaryAction === "form"
        ? "btn-primary assistant-btn-primary"
        : "btn-secondary-dark assistant-btn-secondary";
    followupBtn.textContent = "Have Michael follow up";
    followupBtn.addEventListener("click", () => onFollowup(topic));

    if (topic.id === "urgent-visit") {
      const phoneBtn = createPhoneLink(
        "btn-secondary-dark assistant-btn-secondary",
      );
      actions.append(followupBtn, phoneBtn);
    } else if (topic.primaryAction === "form") {
      const bookBtn = createBookingLink(
        "btn-secondary-dark assistant-btn-secondary",
      );
      actions.append(followupBtn, bookBtn);
    } else {
      const bookBtn = createBookingLink("btn-primary assistant-btn-primary");
      actions.append(bookBtn, followupBtn);
    }
  }

  return { view, title, render };
}

function renderDeliveryAlert(alertEl) {
  alertEl.replaceChildren();

  const p1 = document.createElement("p");
  p1.textContent =
    "Your message could not be sent right now. Your details are still saved below.";

  const p2 = document.createElement("p");
  p2.className = "assistant-alert-links";
  p2.append("You can try again, use the ");

  const contactLink = document.createElement("a");
  contactLink.href = "contact.html#message";
  contactLink.dataset.ctaLocation = "assistant";
  contactLink.textContent = "contact page form";

  const phoneLink = document.createElement("a");
  phoneLink.href = FIRM_PHONE_HREF;
  phoneLink.dataset.ctaLocation = "assistant";
  phoneLink.textContent = FIRM_PHONE_DISPLAY;

  p2.append(contactLink, ", or call ", phoneLink, ".");
  alertEl.append(p1, p2);
  alertEl.hidden = false;
  alertEl.scrollIntoView({ block: "nearest" });
  alertEl.focus();
}

function createFormView({ onBack, onSuccess }) {
  const view = document.createElement("div");
  view.id = "assistantFormView";
  view.className = "assistant-view";
  view.hidden = true;

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.id = "assistantFormBackBtn";
  backBtn.className = "assistant-back-btn";
  backBtn.append(createArrowIcon("left"), document.createTextNode("Back"));
  backBtn.addEventListener("click", onBack);

  const title = document.createElement("h3");
  title.id = "assistantFormTitle";
  title.className = "assistant-view-title";
  title.tabIndex = -1;
  title.textContent = "Have Michael follow up";

  const intro = document.createElement("p");
  intro.className = "assistant-form-intro";
  intro.textContent = `Share a brief note and how to reach you. Michael usually replies within ${REPLY_TIME}.`;

  const leadForm = document.createElement("form");
  leadForm.id = "assistantLeadForm";
  leadForm.className = "assistant-form";
  leadForm.noValidate = true;

  const formAlert = document.createElement("div");
  formAlert.id = "assistantFormAlert";
  formAlert.className = "assistant-alert";
  formAlert.setAttribute("role", "alert");
  formAlert.tabIndex = -1;
  formAlert.hidden = true;

  const nameRow = document.createElement("div");
  nameRow.className = "assistant-field-row";

  const fields = {
    firstName: createFieldGroup({
      id: "assistantFirstName",
      name: "firstName",
      labelText: "First name",
      autocomplete: "given-name",
      maxLength: 80,
      required: true,
    }),
    lastName: createFieldGroup({
      id: "assistantLastName",
      name: "lastName",
      labelText: "Last name",
      autocomplete: "family-name",
      maxLength: 80,
      required: true,
    }),
    email: createFieldGroup({
      id: "assistantEmail",
      name: "email",
      labelText: "Email",
      type: "email",
      autocomplete: "email",
      maxLength: 254,
    }),
    phone: createFieldGroup({
      id: "assistantPhone",
      name: "phone",
      labelText: "Phone",
      type: "tel",
      autocomplete: "tel",
      maxLength: 40,
      helperId: "assistantContactHelp",
      helperText: "Email or phone is required",
    }),
    message: createFieldGroup({
      id: "assistantMessage",
      name: "message",
      labelText: "How can Michael help?",
      maxLength: 2000,
      required: true,
      helperId: "assistantMessageNote",
      helperText:
        "Share general questions only. Please avoid confidential account or medical details.",
      multiline: true,
    }),
  };

  nameRow.append(fields.firstName.group, fields.lastName.group);

  const serviceGroup = document.createElement("div");
  serviceGroup.className = "assistant-field";

  const serviceLabel = document.createElement("label");
  serviceLabel.htmlFor = "assistantService";
  serviceLabel.className = "assistant-label";
  serviceLabel.textContent = "Service needed";

  const serviceSelect = document.createElement("select");
  serviceSelect.id = "assistantService";
  serviceSelect.name = "serviceCode";
  serviceSelect.className = "assistant-input assistant-select";

  for (const product of SERVICE_OPTIONS) {
    const option = document.createElement("option");
    option.value = product.code;
    option.textContent = product.label;
    serviceSelect.appendChild(option);
  }
  serviceSelect.value = "NOT_SURE_OTHER";
  serviceGroup.append(serviceLabel, serviceSelect);

  const honeypotWrap = document.createElement("div");
  honeypotWrap.className = "assistant-hp";
  honeypotWrap.setAttribute("aria-hidden", "true");

  const honeypotLabel = document.createElement("label");
  honeypotLabel.htmlFor = "assistantWebsite";
  honeypotLabel.textContent = "Website";

  const honeypotInput = document.createElement("input");
  honeypotInput.type = "text";
  honeypotInput.id = "assistantWebsite";
  honeypotInput.name = "website";
  honeypotInput.tabIndex = -1;
  honeypotInput.autocomplete = "off";
  honeypotInput.value = "";
  honeypotWrap.append(honeypotLabel, honeypotInput);

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.id = "assistantSubmitBtn";
  submitBtn.className = "btn-primary assistant-btn-primary";
  submitBtn.textContent = "Send to Michael";

  leadForm.append(
    nameRow,
    fields.email.group,
    fields.phone.group,
    serviceGroup,
    fields.message.group,
    honeypotWrap,
    formAlert,
    submitBtn,
  );
  view.append(backBtn, title, intro, leadForm);

  fields.firstName.control.addEventListener("input", () =>
    setFieldError(fields.firstName, ""),
  );
  fields.lastName.control.addEventListener("input", () =>
    setFieldError(fields.lastName, ""),
  );
  fields.email.control.addEventListener("input", () => {
    setFieldError(fields.email, "");
    setFieldError(fields.phone, "");
  });
  fields.phone.control.addEventListener("input", () => {
    setFieldError(fields.phone, "");
    setFieldError(fields.email, "");
  });
  fields.message.control.addEventListener("input", () => {
    messagePrefilled = false;
    setFieldError(fields.message, "");
  });

  let currentTopicId = "";
  let isSubmitting = false;
  let messagePrefilled = false;

  function clearFeedback() {
    Object.values(fields).forEach((field) => setFieldError(field, ""));
    formAlert.hidden = true;
    formAlert.replaceChildren();
  }

  function prepare({ topicId = "", serviceCode = "", prefillMessage = "" }) {
    currentTopicId = topicId;
    if (serviceCode) {
      serviceSelect.value = serviceCode;
    }
    if (prefillMessage) {
      fields.message.control.value = prefillMessage;
      messagePrefilled = true;
    } else if (messagePrefilled) {
      fields.message.control.value = "";
      messagePrefilled = false;
    }
    clearFeedback();
  }

  function reset() {
    leadForm.reset();
    serviceSelect.value = "NOT_SURE_OTHER";
    currentTopicId = "";
    messagePrefilled = false;
    clearFeedback();
  }

  leadForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    clearFeedback();

    const values = {
      firstName: fields.firstName.control.value.trim(),
      lastName: fields.lastName.control.value.trim(),
      email: fields.email.control.value.trim(),
      phone: fields.phone.control.value.trim(),
      message: fields.message.control.value.trim(),
    };
    const serviceCode = serviceSelect.value || "NOT_SURE_OTHER";

    const errors = validateLeadValues(values);
    if (errors.length > 0) {
      for (const err of errors) {
        setFieldError(fields[err.key], err.text);
      }
      fields[errors[0].key].control.focus();
      return;
    }

    isSubmitting = true;
    submitBtn.setAttribute("aria-disabled", "true");
    submitBtn.textContent = "Sending...";

    const referringUrl =
      window.location.href.length <= 500
        ? window.location.href
        : (window.location.origin + window.location.pathname).slice(0, 500);

    const payload = {
      ...values,
      serviceCode,
      topic: currentTopicId,
      referringUrl,
      website: honeypotInput.value,
    };

    try {
      const response = await fetch(CHAT_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      sendEvent("generate_lead", {
        method: "website_assistant",
        service_code: serviceCode,
      });

      reset();
      onSuccess();
    } catch {
      renderDeliveryAlert(formAlert);
    } finally {
      isSubmitting = false;
      submitBtn.removeAttribute("aria-disabled");
      submitBtn.textContent = "Send to Michael";
    }
  });

  return { view, title, prepare, reset };
}

function createSuccessView({ onDone }) {
  const view = document.createElement("div");
  view.id = "assistantSuccessView";
  view.className = "assistant-view";
  view.hidden = true;

  const title = document.createElement("h3");
  title.id = "assistantSuccessTitle";
  title.className = "assistant-view-title";
  title.tabIndex = -1;
  title.textContent = "Message sent to Michael";

  const copy = document.createElement("p");
  copy.className = "assistant-success-copy";
  copy.textContent = `Thank you for reaching out. Michael has received your note and usually replies within ${REPLY_TIME}.`;

  const actions = document.createElement("div");
  actions.className = "assistant-actions";

  const bookLink = createBookingLink("btn-primary assistant-btn-primary");
  const doneBtn = document.createElement("button");
  doneBtn.type = "button";
  doneBtn.id = "assistantSuccessHomeBtn";
  doneBtn.className = "btn-secondary-dark assistant-btn-secondary";
  doneBtn.textContent = "Back to guide";
  doneBtn.addEventListener("click", onDone);

  actions.append(bookLink, doneBtn);
  view.append(title, copy, actions);
  return { view, title };
}

export function mountAssistantDrawer({ launcher }) {
  const dialog = document.createElement("section");
  dialog.id = "siteAssistantDialog";
  dialog.className = "assistant-drawer";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "false");
  dialog.setAttribute("aria-labelledby", "assistantDialogTitle");
  dialog.hidden = true;

  const searcher = createFaqSearcher();
  let activeTopic = null;
  let formReturnTarget = "home";

  const body = document.createElement("div");
  body.className = "assistant-body";

  let home;
  let topicView;
  let formView;
  let successView;

  function setView(activeView) {
    home.view.hidden = activeView !== home.view;
    topicView.view.hidden = activeView !== topicView.view;
    formView.view.hidden = activeView !== formView.view;
    successView.view.hidden = activeView !== successView.view;
    body.scrollTop = 0;
  }

  function openTopic(topic) {
    activeTopic = topic;
    topicView.render(topic);
    setView(topicView.view);
    topicView.title.focus();
  }

  function openForm({
    returnTo = "home",
    topicId = "",
    serviceCode = "",
    prefillMessage = "",
  } = {}) {
    formReturnTarget = returnTo;
    formView.prepare({ topicId, serviceCode, prefillMessage });
    setView(formView.view);
    formView.title.focus();
  }

  const header = createHeader({
    onClose: () => close({ restoreFocus: true }),
  });

  home = createHomeView({
    searcher,
    onSelectTopic: openTopic,
    onOpenForm: () =>
      openForm({ returnTo: "home", serviceCode: "NOT_SURE_OTHER" }),
    onAskAboutSearch: (query) =>
      openForm({
        returnTo: "home",
        serviceCode: "NOT_SURE_OTHER",
        prefillMessage: query,
      }),
  });

  topicView = createTopicView({
    onBack: () => {
      setView(home.view);
      home.topicsHeading.focus();
    },
    onFollowup: (topic) =>
      openForm({
        returnTo: "topic",
        topicId: topic.id,
        serviceCode: topic.serviceCode,
      }),
  });

  formView = createFormView({
    onBack: () => {
      if (formReturnTarget === "topic" && activeTopic) {
        openTopic(activeTopic);
      } else {
        setView(home.view);
        home.topicsHeading.focus();
      }
    },
    onSuccess: () => {
      setView(successView.view);
      successView.title.focus();
    },
  });

  successView = createSuccessView({
    onDone: () => {
      setView(home.view);
      home.searchInput.focus();
    },
  });

  body.append(home.view, topicView.view, formView.view, successView.view);
  dialog.append(header.header, body);

  const dock = launcher.closest(".sticky-dock");
  if (dock) {
    dock.appendChild(dialog);
  } else {
    document.body.appendChild(dialog);
  }

  function isOpen() {
    return !dialog.hidden;
  }

  function open() {
    if (!dialog.hidden) return;
    const wasSuccess = !successView.view.hidden;
    dialog.hidden = false;
    if (wasSuccess) {
      activeTopic = null;
      formReturnTarget = "home";
      formView.reset();
      setView(home.view);
    }
    dock?.classList.add("assistant-open");
    launcher.setAttribute("aria-expanded", "true");
    document.dispatchEvent(
      new CustomEvent("assistant:toggle", { detail: { open: true } }),
    );
    sendEvent("assistant_open");
    searcher.ensureIndex();
    header.closeBtn.focus();
  }

  function close({ restoreFocus = true } = {}) {
    if (dialog.hidden) return;
    // Remove .assistant-open before restoring focus so the launcher is
    // visible at <= 600px; keep dialog open and assistantOpen true until
    // after launcher.focus() so dockFocused() stays true on phone
    // scroll-down and over [data-hides-sticky-cta] sections.
    dock?.classList.remove("assistant-open");
    if (restoreFocus) {
      launcher.focus();
    }
    dialog.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    document.dispatchEvent(
      new CustomEvent("assistant:toggle", { detail: { open: false } }),
    );
  }

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !dialog.hidden) {
        if (document.querySelector(".nav-links.open")) return;
        event.preventDefault();
        close({ restoreFocus: true });
      }
    },
    true,
  );

  return { open, close, isOpen };
}
