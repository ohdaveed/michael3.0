import { useAccordion } from "./hooks.js";

// FAQ Accordion
useAccordion(".faq-item", ".faq-question", ".faq-answer", "active");

// Each .faq-item has a stable id, so faq.html#medi-cal opens that answer.
function openFromHash() {
  const id = decodeURIComponent(window.location.hash.slice(1));
  const item = id && document.getElementById(id);
  if (!item || !item.classList.contains("faq-item")) return;
  if (!item.classList.contains("active")) {
    item.querySelector(".faq-question")?.click();
  }
  item.scrollIntoView({ block: "start" });
}
openFromHash();
window.addEventListener("hashchange", openFromHash);

// FAQ Search with Fuse.js — imported dynamically so the library is only
// fetched on the page that actually has the search box (faq.html), instead
// of riding along in the shared bundle on every page.
(async function () {
  const searchInput = document.getElementById("faqSearchInput");
  const clearBtn = document.getElementById("faqSearchClear");
  const noResults = document.getElementById("faqNoResults");
  const searchStatus = document.getElementById("faqSearchStatus");
  const faqItems = Array.from(document.querySelectorAll(".faq-item"));

  if (!searchInput || faqItems.length === 0) return;

  let Fuse;
  try {
    ({ default: Fuse } = await import("fuse.js"));
  } catch {
    // Chunk failed to load (transient network failure) — hide the search
    // UI rather than leave a dead input; the accordion still works.
    const container = searchInput.closest(".faq-search-container");
    if (container) container.hidden = true;
    return;
  }

  // 1. Index the DOM elements
  const faqData = faqItems.map((item, index) => {
    const questionText =
      item.querySelector(".faq-question span")?.textContent || "";
    const answerText = item.querySelector(".faq-answer p")?.textContent || "";
    return {
      element: item,
      index: index,
      question: questionText,
      answer: answerText,
    };
  });

  // 2. Initialize Fuse.js
  const fuse = new Fuse(faqData, {
    keys: [
      { name: "question", weight: 0.7 },
      { name: "answer", weight: 0.3 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
  });

  // A group whose questions are all filtered out hides its heading too.
  const faqGroups = Array.from(document.querySelectorAll(".faq-group"));
  function syncGroups() {
    faqGroups.forEach((group) => {
      group.hidden = !Array.from(group.querySelectorAll(".faq-item")).some(
        (item) => item.style.display !== "none",
      );
    });
  }

  // Filtering is instant, but the live region is only written once typing
  // pauses, so a screen reader announces the final count rather than one per
  // keystroke.
  const STATUS_DELAY_MS = 300;
  let statusTimer;
  function announce(text) {
    if (!searchStatus) return;
    clearTimeout(statusTimer);
    if (!text) {
      searchStatus.textContent = "";
      return;
    }
    statusTimer = setTimeout(() => {
      searchStatus.textContent = text;
    }, STATUS_DELAY_MS);
  }

  function performSearch() {
    const query = searchInput.value.trim();

    if (clearBtn) {
      clearBtn.hidden = query.length === 0;
    }

    if (query.length === 0) {
      // Show all if empty query
      faqItems.forEach((item) => {
        item.style.display = "";
      });
      if (noResults) noResults.style.display = "none";
      announce("");
      syncGroups();
      return;
    }

    const results = fuse.search(query);
    const matchedElements = new Set(results.map((r) => r.item.element));

    faqItems.forEach((item) => {
      if (matchedElements.has(item)) {
        item.style.display = "";
      } else {
        item.style.display = "none";
        // Reset state of hidden items
        item.classList.remove("active");
        const button = item.querySelector(".faq-question");
        const answer = item.querySelector(".faq-answer");
        if (button) button.setAttribute("aria-expanded", "false");
        if (answer) answer.hidden = true;
      }
    });

    if (noResults) {
      noResults.style.display = results.length === 0 ? "block" : "none";
    }
    syncGroups();

    announce(
      `${results.length} question${results.length === 1 ? "" : "s"} found matching "${query}".`,
    );
  }

  searchInput.addEventListener("input", performSearch);

  // The box empties at once; only a copy of the old words fades out.
  function dissolveText(text) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ghost = document.createElement("span");
    ghost.className = "faq-search-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.textContent = text;
    searchInput.classList.add("is-clearing");
    ghost.addEventListener("animationend", () => {
      ghost.remove();
      searchInput.classList.remove("is-clearing");
    });
    searchInput.parentElement.appendChild(ghost);
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      dissolveText(searchInput.value);
      searchInput.value = "";
      performSearch();
      searchInput.focus();
    });
  }
})();
