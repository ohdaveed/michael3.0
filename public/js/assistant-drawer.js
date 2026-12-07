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

export function mountAssistantDrawer({ launcher }) {
  const dialog = document.createElement("section");
  dialog.id = "siteAssistantDialog";
  dialog.className = "assistant-drawer";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "false");
  dialog.setAttribute("aria-labelledby", "assistantDialogTitle");
  dialog.hidden = true;

  // --- Header ---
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

  header.append(headerText, closeBtn);

  // --- Scrollable body ---
  const body = document.createElement("div");
  body.className = "assistant-body";

  // --- View 1: Home ---
  const homeView = document.createElement("div");
  homeView.id = "assistantHomeView";
  homeView.className = "assistant-view";

  const disclosure = document.createElement("p");
  disclosure.className = "assistant-disclosure";
  disclosure.textContent = DISCLOSURE_TEXT;

  // FAQ search block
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

  // Topics block
  const topicsSection = document.createElement("div");
  topicsSection.className = "assistant-topics-section";

  const topicsHeading = document.createElement("h3");
  topicsHeading.className = "assistant-section-title";
  topicsHeading.textContent = "Common estate planning topics";

  const topicList = document.createElement("ul");
  topicList.id = "assistantTopicList";
  topicList.className = "assistant-topic-list";

  const orderedTopics = getOrderedTopics(window.location.pathname);
  for (const topic of orderedTopics) {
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
      showTopicView(topic);
    });
    li.appendChild(btn);
    topicList.appendChild(li);
  }

  topicsSection.append(topicsHeading, topicList);

  // Direct CTAs on home
  const homeActions = document.createElement("div");
  homeActions.className = "assistant-actions";

  const homeBookLink = createBookingLink("btn-primary assistant-btn-primary");
  const homeFollowupBtn = document.createElement("button");
  homeFollowupBtn.type = "button";
  homeFollowupBtn.id = "assistantHomeFollowupBtn";
  homeFollowupBtn.className = "btn-secondary-dark assistant-btn-secondary";
  homeFollowupBtn.textContent = "Have Michael follow up";
  homeFollowupBtn.addEventListener("click", () => {
    showFormView({ returnTo: "home", serviceCode: "NOT_SURE_OTHER" });
  });

  homeActions.append(homeBookLink, homeFollowupBtn);
  homeView.append(disclosure, searchSection, topicsSection, homeActions);

  // --- View 2: Topic ---
  const topicView = document.createElement("div");
  topicView.id = "assistantTopicView";
  topicView.className = "assistant-view";
  topicView.hidden = true;

  const topicBackBtn = document.createElement("button");
  topicBackBtn.type = "button";
  topicBackBtn.id = "assistantTopicBackBtn";
  topicBackBtn.className = "assistant-back-btn";
  topicBackBtn.append(
    createArrowIcon("left"),
    document.createTextNode("Back to topics"),
  );
  topicBackBtn.addEventListener("click", () => {
    showHomeView({ focusEl: topicsHeading });
  });

  const topicTitle = document.createElement("h3");
  topicTitle.id = "assistantTopicTitle";
  topicTitle.className = "assistant-view-title";
  topicTitle.tabIndex = -1;

  const topicSummary = document.createElement("p");
  topicSummary.id = "assistantTopicSummary";
  topicSummary.className = "assistant-topic-summary";

  const topicDetailsList = document.createElement("ul");
  topicDetailsList.id = "assistantTopicDetails";
  topicDetailsList.className = "assistant-topic-details";

  const topicLinksList = document.createElement("ul");
  topicLinksList.id = "assistantTopicLinks";
  topicLinksList.className = "assistant-topic-links";

  const topicActions = document.createElement("div");
  topicActions.id = "assistantTopicActions";
  topicActions.className = "assistant-actions";

  topicView.append(
    topicBackBtn,
    topicTitle,
    topicSummary,
    topicDetailsList,
    topicLinksList,
    topicActions,
  );

  // --- View 3: Follow-up Form ---
  const formView = document.createElement("div");
  formView.id = "assistantFormView";
  formView.className = "assistant-view";
  formView.hidden = true;

  const formBackBtn = document.createElement("button");
  formBackBtn.type = "button";
  formBackBtn.id = "assistantFormBackBtn";
  formBackBtn.className = "assistant-back-btn";
  formBackBtn.append(createArrowIcon("left"), document.createTextNode("Back"));

  const formTitle = document.createElement("h3");
  formTitle.id = "assistantFormTitle";
  formTitle.className = "assistant-view-title";
  formTitle.tabIndex = -1;
  formTitle.textContent = "Have Michael follow up";

  const formIntro = document.createElement("p");
  formIntro.className = "assistant-form-intro";
  formIntro.textContent = `Share a brief note and how to reach you. Michael replies within ${REPLY_TIME}.`;

  const leadForm = document.createElement("form");
  leadForm.id = "assistantLeadForm";
  leadForm.className = "assistant-form";
  leadForm.noValidate = true;

  const formAlert = document.createElement("div");
  formAlert.id = "assistantFormAlert";
  formAlert.className = "assistant-alert";
  formAlert.setAttribute("role", "alert");
  formAlert.hidden = true;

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
    if (!multiline) {
      control.type = type;
    } else {
      control.rows = 4;
    }
    if (autocomplete) control.autocomplete = autocomplete;
    if (maxLength) control.maxLength = maxLength;
    if (required) control.required = true;

    const errorEl = document.createElement("p");
    errorEl.id = `${id}Error`;
    errorEl.className = "assistant-field-error";
    errorEl.hidden = true;

    const describedBy = [];
    if (helperId && helperText) describedBy.push(helperId);
    control.dataset.baseDescribedBy = describedBy.join(" ");
    if (describedBy.length > 0) {
      control.setAttribute("aria-describedby", describedBy.join(" "));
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

  const nameRow = document.createElement("div");
  nameRow.className = "assistant-field-row";

  const firstNameField = createFieldGroup({
    id: "assistantFirstName",
    name: "firstName",
    labelText: "First name",
    autocomplete: "given-name",
    maxLength: 80,
    required: true,
  });
  const lastNameField = createFieldGroup({
    id: "assistantLastName",
    name: "lastName",
    labelText: "Last name",
    autocomplete: "family-name",
    maxLength: 80,
    required: true,
  });
  nameRow.append(firstNameField.group, lastNameField.group);

  const emailField = createFieldGroup({
    id: "assistantEmail",
    name: "email",
    labelText: "Email",
    type: "email",
    autocomplete: "email",
    maxLength: 254,
  });

  const phoneField = createFieldGroup({
    id: "assistantPhone",
    name: "phone",
    labelText: "Phone",
    type: "tel",
    autocomplete: "tel",
    maxLength: 40,
    helperId: "assistantContactHelp",
    helperText: "Email or phone is required",
  });

  // Service select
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

  const messageField = createFieldGroup({
    id: "assistantMessage",
    name: "message",
    labelText: "How can Michael help?",
    maxLength: 2000,
    required: true,
    helperId: "assistantMessageNote",
    helperText:
      "Share general questions only. Please avoid confidential account or medical details.",
    multiline: true,
  });

  // Honeypot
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
    emailField.group,
    phoneField.group,
    serviceGroup,
    messageField.group,
    honeypotWrap,
    formAlert,
    submitBtn,
  );

  formView.append(formBackBtn, formTitle, formIntro, leadForm);

  // --- View 4: Confirmation ---
  const successView = document.createElement("div");
  successView.id = "assistantSuccessView";
  successView.className = "assistant-view";
  successView.hidden = true;

  const successTitle = document.createElement("h3");
  successTitle.id = "assistantSuccessTitle";
  successTitle.className = "assistant-view-title";
  successTitle.tabIndex = -1;
  successTitle.textContent = "Message sent to Michael";

  const successCopy = document.createElement("p");
  successCopy.className = "assistant-success-copy";
  successCopy.textContent = `Thank you for reaching out. Michael has received your note and usually replies within ${REPLY_TIME}.`;

  const successActions = document.createElement("div");
  successActions.className = "assistant-actions";

  const successBookLink = createBookingLink(
    "btn-primary assistant-btn-primary",
  );
  const successHomeBtn = document.createElement("button");
  successHomeBtn.type = "button";
  successHomeBtn.id = "assistantSuccessHomeBtn";
  successHomeBtn.className = "btn-secondary-dark assistant-btn-secondary";
  successHomeBtn.textContent = "Back to guide";
  successHomeBtn.addEventListener("click", () => {
    showHomeView({ focusEl: searchInput });
  });

  successActions.append(successBookLink, successHomeBtn);
  successView.append(successTitle, successCopy, successActions);

  body.append(homeView, topicView, formView, successView);
  dialog.append(header, body);

  const dock = launcher.closest(".sticky-dock");
  if (dock) {
    dock.appendChild(dialog);
  } else {
    document.body.appendChild(dialog);
  }

  // --- State & Lazy FAQ Search ---
  let activeTopic = null;
  let activeTopicId = "";
  let formReturnTarget = "home";
  let fuseInstance = null;
  let searchLoadPromise = null;
  let searchLoadFailed = false;
  let searchTimer = null;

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

  function clearAllFieldErrors() {
    [
      firstNameField,
      lastNameField,
      emailField,
      phoneField,
      messageField,
    ].forEach((field) => setFieldError(field, ""));
  }

  firstNameField.control.addEventListener("input", () =>
    setFieldError(firstNameField, ""),
  );
  lastNameField.control.addEventListener("input", () =>
    setFieldError(lastNameField, ""),
  );
  emailField.control.addEventListener("input", () => {
    setFieldError(emailField, "");
    setFieldError(phoneField, "");
  });
  phoneField.control.addEventListener("input", () => {
    setFieldError(phoneField, "");
    setFieldError(emailField, "");
  });
  messageField.control.addEventListener("input", () =>
    setFieldError(messageField, ""),
  );

  function setView(activeView) {
    homeView.hidden = activeView !== homeView;
    topicView.hidden = activeView !== topicView;
    formView.hidden = activeView !== formView;
    successView.hidden = activeView !== successView;
    body.scrollTop = 0;
  }

  function showHomeView({ focusEl = closeBtn } = {}) {
    setView(homeView);
    if (focusEl && typeof focusEl.focus === "function") {
      focusEl.focus();
    }
  }

  function showTopicView(topic) {
    activeTopic = topic;
    topicTitle.textContent = topic.label;
    topicSummary.textContent = topic.summary;

    topicDetailsList.replaceChildren();
    for (const detail of topic.details) {
      const li = document.createElement("li");
      li.textContent = detail;
      topicDetailsList.appendChild(li);
    }

    topicLinksList.replaceChildren();
    const secondaryLinks =
      topic.id === "urgent-visit"
        ? topic.links.filter((item) => item.href !== FIRM_PHONE_HREF)
        : topic.links;
    topicLinksList.hidden = secondaryLinks.length === 0;
    for (const item of secondaryLinks) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = item.href;
      a.className = "assistant-topic-link";
      a.textContent = item.label;
      li.appendChild(a);
      topicLinksList.appendChild(li);
    }

    topicActions.replaceChildren();
    const followupBtn = document.createElement("button");
    followupBtn.type = "button";
    followupBtn.className =
      topic.primaryAction === "form"
        ? "btn-primary assistant-btn-primary"
        : "btn-secondary-dark assistant-btn-secondary";
    followupBtn.textContent = "Have Michael follow up";
    followupBtn.addEventListener("click", () => {
      showFormView({
        returnTo: "topic",
        topicId: topic.id,
        serviceCode: topic.serviceCode,
      });
    });

    if (topic.id === "urgent-visit") {
      const phoneBtn = createPhoneLink(
        "btn-secondary-dark assistant-btn-secondary",
      );
      topicActions.append(followupBtn, phoneBtn);
    } else if (topic.primaryAction === "form") {
      const bookBtn = createBookingLink(
        "btn-secondary-dark assistant-btn-secondary",
      );
      topicActions.append(followupBtn, bookBtn);
    } else {
      const bookBtn = createBookingLink("btn-primary assistant-btn-primary");
      topicActions.append(bookBtn, followupBtn);
    }

    setView(topicView);
    topicTitle.focus();
  }

  function showFormView({
    returnTo = "home",
    topicId = "",
    serviceCode = "",
    prefillMessage = "",
  } = {}) {
    formReturnTarget = returnTo;
    activeTopicId = topicId;
    if (serviceCode) {
      serviceSelect.value = serviceCode;
    }
    if (prefillMessage) {
      messageField.control.value = prefillMessage;
    }
    formAlert.hidden = true;
    formAlert.replaceChildren();
    clearAllFieldErrors();
    setView(formView);
    formTitle.focus();
  }

  formBackBtn.addEventListener("click", () => {
    if (formReturnTarget === "topic" && activeTopic) {
      showTopicView(activeTopic);
    } else {
      showHomeView({ focusEl: topicsHeading });
    }
  });

  function renderDeliveryAlert() {
    formAlert.replaceChildren();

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
    formAlert.append(p1, p2);
    formAlert.hidden = false;
    formAlert.scrollIntoView({ block: "nearest" });
  }

  leadForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearAllFieldErrors();
    formAlert.hidden = true;
    formAlert.replaceChildren();

    const firstName = firstNameField.control.value.trim();
    const lastName = lastNameField.control.value.trim();
    const email = emailField.control.value.trim();
    const phone = phoneField.control.value.trim();
    const message = messageField.control.value.trim();
    const serviceCode = serviceSelect.value || "NOT_SURE_OTHER";

    let firstInvalid = null;
    const flag = (field, text) => {
      setFieldError(field, text);
      if (!firstInvalid) firstInvalid = field.control;
    };

    if (!firstName) {
      flag(firstNameField, "Please enter your first name.");
    }
    if (!lastName) {
      flag(lastNameField, "Please enter your last name.");
    }
    if (email && !isValidEmail(email)) {
      flag(emailField, "Please enter a valid email address.");
    }
    if (!email && !phone) {
      flag(emailField, "Please provide an email address or phone number.");
      setFieldError(
        phoneField,
        "Please provide an email address or phone number.",
      );
    } else if (!email && countDigits(phone) < 7) {
      flag(phoneField, "Please enter a phone number with at least 7 digits.");
    }
    if (!message) {
      flag(
        messageField,
        "Please share a brief note about how Michael can help.",
      );
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Sending...";

    const payload = {
      firstName,
      lastName,
      email,
      phone,
      serviceCode,
      topic: activeTopicId,
      message,
      referringUrl: window.location.href,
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

      leadForm.reset();
      serviceSelect.value = "NOT_SURE_OTHER";
      activeTopicId = "";
      setView(successView);
      successTitle.focus();
    } catch {
      renderDeliveryAlert();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Send to Michael";
    }
  });

  function ensureSearchIndex() {
    if (fuseInstance) return Promise.resolve(fuseInstance);
    if (searchLoadFailed) return Promise.resolve(null);
    if (!searchLoadPromise) {
      searchLoadPromise = Promise.all([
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
          searchLoadFailed = true;
          searchLoadPromise = null;
          return null;
        });
    }
    return searchLoadPromise;
  }

  function renderSearchFallback() {
    searchResults.replaceChildren();
    const note = document.createElement("p");
    note.className = "assistant-empty-note";
    note.textContent = "FAQ search could not load right now.";
    const link = document.createElement("a");
    link.href = "faq.html";
    link.className = "assistant-faq-link";
    link.textContent = "Browse all FAQs";
    searchResults.append(note, link);
    searchResults.hidden = false;
  }

  function renderSearchMatches(results, query) {
    searchResults.replaceChildren();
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
      askBtn.addEventListener("click", () => {
        showFormView({
          returnTo: "home",
          serviceCode: "NOT_SURE_OTHER",
          prefillMessage: query,
        });
      });

      searchResults.append(note, askBtn);
      searchResults.hidden = false;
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

    searchResults.appendChild(list);
    searchResults.hidden = false;
  }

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

    const fuse = await ensureSearchIndex();
    const latestQuery = searchInput.value.trim();
    if (!latestQuery) {
      searchResults.hidden = true;
      searchResults.replaceChildren();
      return;
    }

    if (!fuse) {
      renderSearchFallback();
      return;
    }

    const results = fuse.search(latestQuery);
    renderSearchMatches(results, latestQuery);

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

  function isOpen() {
    return !dialog.hidden;
  }

  function open() {
    if (!dialog.hidden) return;
    dialog.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    document.dispatchEvent(
      new CustomEvent("assistant:toggle", { detail: { open: true } }),
    );
    sendEvent("assistant_open");
    ensureSearchIndex();
    closeBtn.focus();
  }

  function close({ restoreFocus = true } = {}) {
    if (dialog.hidden) return;
    dialog.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    document.dispatchEvent(
      new CustomEvent("assistant:toggle", { detail: { open: false } }),
    );
    if (restoreFocus) {
      launcher.focus();
    }
  }

  closeBtn.addEventListener("click", () => {
    close({ restoreFocus: true });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !dialog.hidden) {
      event.preventDefault();
      close({ restoreFocus: true });
    }
  });

  return { open, close, isOpen };
}
