// === PROBATE COST CALCULATOR ===
import { TRUST_PACKAGE_PRICE } from "./pricing.js";

(function () {
  var input = document.getElementById("estateValueInput");
  var calcBtn = document.getElementById("calcGoBtn");
  var output = document.getElementById("calcOutput");
  var probateCostEl = document.getElementById("calcProbateCost");
  var perRoleEl = document.getElementById("calcPerRoleCost");
  var noteEl = document.getElementById("calcNote");
  var savingsEl = document.getElementById("calcSavings");
  var slider = document.getElementById("estateValueSlider");
  var sliderValueEl = document.getElementById("calcSliderValue");
  var statusEl = document.getElementById("calcStatus");

  if (!input || !calcBtn || !output) return;

  // Above this the statute leaves the fee on the excess to the court.
  var STATUTORY_CEILING = 25000000;
  // Personal property at or below this (Prob. Code § 13100, from 2025-04-01)
  // can usually pass by small-estate affidavit instead of probate.
  var SMALL_ESTATE_LIMIT = 208850;

  // One role's statutory ordinary fee: California Probate Code § 10810
  // (attorney) and § 10800 (executor) use the same schedule, on the gross
  // estate value, and each role is paid separately.
  function perRoleStatutoryFee(value) {
    var v = Math.min(value, STATUTORY_CEILING);
    if (v <= 100000) return v * 0.04;
    if (v <= 200000) return 4000 + (v - 100000) * 0.03;
    if (v <= 1000000) return 7000 + (v - 200000) * 0.02;
    if (v <= 10000000) return 23000 + (v - 1000000) * 0.01;
    return 113000 + (v - 10000000) * 0.005;
  }

  function scheduleNote(value) {
    if (value <= SMALL_ESTATE_LIMIT) {
      return (
        "At or below " +
        formatCurrency(SMALL_ESTATE_LIMIT) +
        ", a California estate of personal property can generally pass by small-estate affidavit rather than full formal probate, so these fees may not apply."
      );
    }
    if (value > STATUTORY_CEILING) {
      return (
        "Above " +
        formatCurrency(STATUTORY_CEILING) +
        ", the court sets a reasonable fee for the excess, so these figures cover the first " +
        formatCurrency(STATUTORY_CEILING) +
        " only."
      );
    }
    return "";
  }

  function formatCurrency(n) {
    return "$" + Math.round(n).toLocaleString("en-US");
  }

  var errorMsg = document.createElement("p");
  errorMsg.className = "calc-error";
  errorMsg.id = "calcError";
  errorMsg.setAttribute("role", "alert");
  errorMsg.hidden = true;
  input.parentNode.parentNode.appendChild(errorMsg);

  var baseDescribedBy = input.getAttribute("aria-describedby") || "";

  var inputWrapper = input.closest(".calc-input-wrapper");

  function showError(message) {
    // One short shake ties the message to the field. Removing the class and
    // reading layout restarts it, so a second bad submit shakes again.
    if (inputWrapper) {
      inputWrapper.classList.remove("calc-input-wrapper--shake");
      void inputWrapper.offsetWidth;
      inputWrapper.classList.add("calc-input-wrapper--shake");
    }
    errorMsg.textContent = message;
    errorMsg.hidden = false;
    input.setAttribute("aria-invalid", "true");
    input.setAttribute(
      "aria-describedby",
      (errorMsg.id + " " + baseDescribedBy).trim(),
    );
  }

  function clearError() {
    errorMsg.hidden = true;
    input.removeAttribute("aria-invalid");
    if (baseDescribedBy) {
      input.setAttribute("aria-describedby", baseDescribedBy);
    } else {
      input.removeAttribute("aria-describedby");
    }
  }

  // The results region is not a live region: dragging the slider would
  // announce every step. One summary goes to the always-mounted status node
  // once the value has settled.
  var announceTimer;
  function announce(message) {
    if (!statusEl) return;
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () {
      statusEl.textContent = message;
    }, 250);
  }

  var hasCalculated = false;
  function calculate(opts) {
    opts = opts || {};
    // An empty field with the slider showing a value means "use that value";
    // erroring while $800,000 is on screen just below would be a trap.
    if (
      !opts.silent &&
      input.value === "" &&
      !input.validity.badInput &&
      slider
    ) {
      input.value = slider.value;
    }
    var raw = input.valueAsNumber;
    // The field's own max is only a hint to the browser; typed values past
    // it still arrive here, and the statutory schedule is no guide that high.
    var max = Number(input.max);
    if (!Number.isFinite(raw) || raw <= 0 || raw > max) {
      output.hidden = true;
      clearTimeout(announceTimer);
      if (statusEl) statusEl.textContent = "";
      probateCostEl.textContent = "—";
      savingsEl.textContent = "—";
      if (perRoleEl) perRoleEl.textContent = "—";
      if (noteEl) noteEl.textContent = "";
      if (opts.silent) return;
      showError(
        raw > max
          ? "Please enter a value up to " +
              formatCurrency(max) +
              ". For larger estates, talk with Michael directly."
          : "Please enter an estate value greater than $0 (e.g. 800000).",
      );
      input.focus();
      return;
    }
    clearError();
    // Round each role before doubling, so the combined figure is always
    // exactly twice the per-role one shown above it.
    var perRole = Math.round(perRoleStatutoryFee(raw));
    var probateCost = perRole * 2;
    var trustPackage = TRUST_PACKAGE_PRICE;
    var savings = probateCost - trustPackage;

    if (perRoleEl) perRoleEl.textContent = formatCurrency(perRole) + " each";
    probateCostEl.textContent = formatCurrency(probateCost);
    if (noteEl) {
      var note = scheduleNote(raw);
      noteEl.textContent = note;
      noteEl.hidden = !note;
    }
    // An estimate, never a floor: the package price is a starting price and
    // not every asset avoids probate, so no "at least"/"minimum" wording here.
    savingsEl.textContent =
      savings > 0
        ? formatCurrency(savings) + " estimated"
        : "None (the package's starting price exceeds these fees)";

    // An explicit recalculation over results already on screen re-runs a
    // short settle on the figures (microinteractions.css), so a click that
    // changes little still visibly did something. Removing the class and
    // reading layout restarts the animation.
    var wasShown = !output.hidden;
    hasCalculated = true;
    output.hidden = false;
    if (wasShown && !opts.silent) {
      output.classList.remove("calc-output--updated");
      void output.offsetWidth;
      output.classList.add("calc-output--updated");
    }
    announce(
      "Estimated statutory probate fees: " +
        probateCostEl.textContent +
        ". Estimated difference after the package's starting price: " +
        (savings > 0 ? formatCurrency(savings) : "none") +
        ".",
    );
    if (!opts.silent) {
      var reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      output.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "nearest",
      });
    }
  }

  // Once the visitor has corrected the value, the error should not sit
  // there until they press Calculate again.
  input.addEventListener("input", function () {
    if (errorMsg.hidden) return;
    var raw = input.valueAsNumber;
    if (Number.isFinite(raw) && raw > 0 && raw <= Number(input.max)) {
      clearError();
    }
  });

  calcBtn.addEventListener("click", calculate);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      calculate();
    }
  });

  if (slider && sliderValueEl) {
    // The slider covers typical estates; a typed value outside its range
    // pins it to the nearer end and reads "$5,000,000+" or "under $50,000"
    // rather than claiming the end value was entered.
    var syncSliderLabel = function (outside) {
      var end = formatCurrency(Number(slider.value));
      var label =
        outside === "above"
          ? end + "+"
          : outside === "below"
            ? "under " + end
            : end;
      sliderValueEl.textContent = label;
      slider.setAttribute("aria-valuetext", label);
    };
    syncSliderLabel();

    slider.addEventListener("input", function () {
      syncSliderLabel();
      input.value = slider.value;
      calculate({ silent: true });
    });

    input.addEventListener("input", function () {
      var raw = input.valueAsNumber;
      if (Number.isFinite(raw)) {
        var clamped = Math.min(
          Math.max(raw, Number(slider.min)),
          Number(slider.max),
        );
        slider.value = String(clamped);
        syncSliderLabel(
          raw > Number(slider.max)
            ? "above"
            : raw < Number(slider.min)
              ? "below"
              : "",
        );
      } else {
        syncSliderLabel();
      }
      if (hasCalculated) calculate({ silent: true });
    });
  }
})();
