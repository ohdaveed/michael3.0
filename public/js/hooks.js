// Runs `fn` once, right after the browser's next layout. Startup code that
// reads scroll position or page height makes the browser lay out the page on
// the spot whenever the page has changed since the last layout, which costs
// about 100-200 ms on a phone (Lighthouse "forced reflow"). ResizeObserver
// callbacks run just after layout, so the same read there costs nothing.
function afterLayout(fn) {
  if (typeof ResizeObserver !== "function") {
    window.requestAnimationFrame(() => setTimeout(fn, 0));
    return;
  }
  const observer = new ResizeObserver(() => {
    observer.disconnect();
    fn();
  });
  observer.observe(document.documentElement);
}

/**
 * Monitors scroll position and notifies when it crosses a threshold.
 *
 * @param {Function} callback - Receives the passed state and current scroll position.
 * @param {number|Function} threshold - A threshold value or a function that returns one.
 * @return {Function} A cleanup function that removes the scroll listener.
 */
export function useScroll(callback, threshold) {
  let ticked = false;
  let previouslyPassed = null;

  const getThreshold = () => {
    return typeof threshold === "function" ? threshold() : threshold;
  };

  const checkScroll = () => {
    const currentScroll = window.scrollY;
    const thresh = getThreshold();
    const isPassed = currentScroll > thresh;

    if (isPassed !== previouslyPassed) {
      previouslyPassed = isPassed;
      callback(isPassed, currentScroll);
    }
  };

  const handler = () => {
    if (!ticked) {
      window.requestAnimationFrame(() => {
        checkScroll();
        ticked = false;
      });
      ticked = true;
    }
  };

  // Start from the top of the page without measuring, which is where almost
  // every load begins, so the first paint already has the right state (the
  // nav drops the `scrolled` class most pages ship with). A page that opens
  // already scrolled (a reload, a back navigation or an anchor link) is
  // corrected after the next layout. Thresholds are never negative, so the
  // top is never "passed".
  previouslyPassed = false;
  callback(false, 0);
  afterLayout(checkScroll);

  window.addEventListener("scroll", handler, { passive: true });

  return () => {
    window.removeEventListener("scroll", handler);
  };
}

/**
 * Reports the scroll direction each time it changes.
 *
 * Movement under `tolerance` pixels is ignored, and the anchor stays put, so
 * jitter and iOS rubber-banding don't flip the direction while a slow, steady
 * scroll still adds up. Positions are clamped to the scrollable range, so
 * overscroll past either end doesn't register.
 *
 * @param {Function} callback - Receives "up" or "down" and the current scroll position.
 * @param {Object} [options]
 * @param {number} [options.tolerance=8] - Pixels of movement needed to count as a direction.
 * @return {Function} A cleanup function that removes the scroll listener. Its
 *   `reset()` method forgets the current direction and re-anchors at the
 *   current position, so the next movement past `tolerance` is reported even
 *   if it continues the old direction.
 */
export function useScrollDirection(callback, { tolerance = 8 } = {}) {
  let ticked = false;
  let direction = null;

  const position = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return Math.min(Math.max(window.scrollY, 0), Math.max(max, 0));
  };

  const height = () => document.documentElement.scrollHeight;

  // Anchored after the next layout, not now, so startup doesn't force one.
  // Until then (null) there is nothing to compare a scroll against.
  let lastY = null;
  let lastHeight = null;
  const anchor = () => {
    lastY = position();
    lastHeight = height();
  };
  afterLayout(() => {
    if (lastY === null) anchor();
  });

  // When content above the viewport grows or shrinks (a late image, an
  // accordion closing above the reader), the browser's scroll anchoring moves
  // the page by the same amount so the text stays put. Nobody scrolled, so a
  // move that matches the change in page height goes into the anchor instead
  // of being reported.
  const isAnchoring = (shift, h) =>
    shift !== 0 && Math.abs(shift - (h - lastHeight)) < tolerance;

  // Anchoring after an ordinary layout reaches this observer before the
  // scroll event it causes. It also records height changes that move nothing
  // (content growing below the reader), so a stale height can't make a later
  // real scroll look like anchoring.
  const resizeObserver =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (lastY === null) return;
          const h = height();
          const shift = position() - lastY;
          if (isAnchoring(shift, h)) lastY += shift;
          lastHeight = h;
        })
      : null;
  resizeObserver?.observe(document.body);

  const checkScroll = () => {
    if (lastY === null) {
      anchor();
      return;
    }
    const y = position();
    const h = height();
    // Anchoring after a layout that a script forced (by reading a size right
    // after changing the page) reaches here before the observer runs.
    const anchoring = isAnchoring(y - lastY, h);
    lastHeight = h;
    if (anchoring) {
      lastY = y;
      return;
    }
    if (Math.abs(y - lastY) < tolerance) return;

    const next = y > lastY ? "down" : "up";
    lastY = y;
    if (next !== direction) {
      direction = next;
      callback(next, y);
    }
  };

  const handler = () => {
    if (!ticked) {
      window.requestAnimationFrame(() => {
        checkScroll();
        ticked = false;
      });
      ticked = true;
    }
  };

  window.addEventListener("scroll", handler, { passive: true });

  const cleanup = () => {
    window.removeEventListener("scroll", handler);
    resizeObserver?.disconnect();
  };
  cleanup.reset = () => {
    direction = null;
    anchor();
  };
  return cleanup;
}

/**
 * Creates an IntersectionObserver wrapper for observing elements immediately or on demand.
 * Supports `(elementsOrSelector, callback, options)` and `(callback, options)` signatures.
 *
 * @param {string|Element|Element[]|NodeList|Function} first - Elements, a selector, or the observer callback.
 * @param {Function|Object} [second] - The observer callback or options.
 * @param {Object} [third] - Observer options when `first` specifies elements.
 * @return {Function} A function that observes targets and exposes observer control methods.
 */
export function useIntersectionObserver(first, second, third) {
  let elementsOrSelector = null;
  let callback;
  let options;

  if (typeof first === "function") {
    callback = first;
    options = second;
  } else {
    elementsOrSelector = first;
    callback = second;
    options = third;
  }

  const observer = new IntersectionObserver(callback, options);

  const observe = (targets) => {
    if (!targets) return;
    const elements =
      typeof targets === "string"
        ? document.querySelectorAll(targets)
        : targets;

    if (elements instanceof NodeList || Array.isArray(elements)) {
      elements.forEach((el) => observer.observe(el));
    } else if (elements instanceof Element) {
      observer.observe(elements);
    } else if (
      typeof HTMLCollection !== "undefined" &&
      elements instanceof HTMLCollection
    ) {
      Array.from(elements).forEach((el) => observer.observe(el));
    }
  };

  if (elementsOrSelector) {
    observe(elementsOrSelector);
  }

  const fn = (targets) => {
    observe(targets);
    return observer;
  };
  fn.observe = observe;
  fn.unobserve = (el) => observer.unobserve(el);
  fn.disconnect = () => observer.disconnect();
  fn.observer = observer;

  return fn;
}

/**
 * Initializes accordion items with accessibility attributes and exclusive toggle behavior.
 *
 * @param {string} accordionSelector - Selector for the accordion items.
 * @param {string} questionSelector - Selector for each item's trigger button.
 * @param {string} answerSelector - Selector for each item's answer panel.
 * @param {string} activeClass - Class applied to the expanded item.
 */
export function useAccordion(
  accordionSelector,
  questionSelector,
  answerSelector,
  activeClass,
) {
  const accordionItems = document.querySelectorAll(accordionSelector);

  accordionItems.forEach((faqItem, idx) => {
    const button = faqItem.querySelector(questionSelector);
    const answer = faqItem.querySelector(answerSelector);
    if (!button || !answer) return;

    // Set up accessibility attributes
    const answerId = answer.id || `faq-answer-${idx + 1}`;
    answer.id = answerId;
    button.setAttribute("aria-controls", answerId);
    answer.setAttribute("role", "region");

    if (!answer.hasAttribute("aria-labelledby")) {
      const buttonId = button.id || `faq-question-${idx + 1}`;
      button.id = buttonId;
      answer.setAttribute("aria-labelledby", buttonId);
    }

    const isActive = faqItem.classList.contains(activeClass);
    button.setAttribute("aria-expanded", String(isActive));
    answer.hidden = !isActive;

    button.addEventListener("click", () => {
      const itemIsActive = faqItem.classList.contains(activeClass);

      // Close other items
      accordionItems.forEach((item) => {
        item.classList.remove(activeClass);
        const itemButton = item.querySelector(questionSelector);
        const itemAnswer = item.querySelector(answerSelector);
        itemButton?.setAttribute("aria-expanded", "false");
        if (itemAnswer) itemAnswer.hidden = true;
      });

      // If it wasn't active, open it
      if (!itemIsActive) {
        faqItem.classList.add(activeClass);
        button.setAttribute("aria-expanded", "true");
        answer.hidden = false;
      }
    });
  });
}

/**
 * Runs a class's CSS animation from the start, even if the class is already
 * on the element. Reading layout between the two makes the browser notice.
 *
 * @param {HTMLElement} el
 * @param {string} className
 */
export function replayAnimation(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}
