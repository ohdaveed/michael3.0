// === PROBATE COST CALCULATOR ===
import { TRUST_PACKAGE_PRICE } from "./pricing.js";

(function () {
  var input = document.getElementById("estateValueInput");
  var calcBtn = document.getElementById("calcGoBtn");
  var output = document.getElementById("calcOutput");
  var probateCostEl = document.getElementById("calcProbateCost");
  var savingsEl = document.getElementById("calcSavings");
  var calcCta = document.getElementById("calcCta");
  var slider = document.getElementById("estateValueSlider");
  var sliderValueEl = document.getElementById("calcSliderValue");

  if (!input || !calcBtn || !output) return;

  function calcStatutoryFee(value) {
    // California Probate Code §§10800 (executor) and 10810 (attorney) — equal tiered schedules
    var fee;
    if (value <= 100000) {
      fee = value * 0.04;
    } else if (value <= 200000) {
      fee = 4000 + (value - 100000) * 0.03;
    } else if (value <= 1000000) {
      fee = 7000 + (value - 200000) * 0.02;
    } else if (value <= 10000000) {
      fee = 23000 + (value - 1000000) * 0.01;
    } else {
      fee = 113000 + (value - 10000000) * 0.005;
    }
    return fee * 2; // attorney + executor = doubled
  }

  function formatCurrency(n) {
    return "$" + Math.round(n).toLocaleString("en-US");
  }

  var errorMsg = document.createElement("p");
  errorMsg.className = "calc-error";
  errorMsg.setAttribute("role", "alert");
  errorMsg.hidden = true;
  input.parentNode.parentNode.appendChild(errorMsg);

  function calculate(opts) {
    opts = opts || {};
    // An empty field with the slider showing a value means "use that value";
    // erroring while $800,000 is on screen just below would be a trap.
    if (input.value === "" && slider) input.value = slider.value;
    var raw = input.valueAsNumber;
    if (!Number.isFinite(raw) || raw <= 0) {
      if (opts.silent) return;
      errorMsg.textContent =
        "Please enter an estate value greater than $0 (e.g. 800000).";
      errorMsg.hidden = false;
      input.focus();
      return;
    }
    // The field's own max is only a hint to the browser; typed values past
    // it still arrive here, and the statutory schedule is no guide that high.
    var max = Number(input.max);
    if (raw > max) {
      if (opts.silent) return;
      errorMsg.textContent =
        "Please enter a value up to " +
        formatCurrency(max) +
        ". For larger estates, talk with Michael directly.";
      errorMsg.hidden = false;
      output.hidden = true;
      input.focus();
      return;
    }
    errorMsg.hidden = true;
    var probateCost = calcStatutoryFee(raw);
    var trustPackage = TRUST_PACKAGE_PRICE;
    var savings = probateCost - trustPackage;

    probateCostEl.textContent = formatCurrency(probateCost) + " minimum";
    // An estimate, never a floor: the package price is a starting price and
    // not every asset avoids probate, so no "at least"/"minimum" wording here.
    savingsEl.textContent =
      savings > 0
        ? formatCurrency(savings) + " estimated"
        : "None (the package's starting price exceeds these fees)";

    if (calcCta) {
      // One label for booking everywhere on the page; the sr-only span keeps
      // the new-tab notice. Static strings only.
      calcCta.innerHTML =
        'Book a Complimentary Consultation<span class="sr-only"> (opens in a new tab)</span> →';
    }

    output.hidden = false;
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

  calcBtn.addEventListener("click", calculate);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") calculate();
  });

  if (slider && sliderValueEl) {
    // The slider covers typical estates; a typed value beyond its range
    // pins it to the end and reads "$5,000,000+" rather than misreporting.
    var syncSliderLabel = function (beyondRange) {
      sliderValueEl.textContent =
        formatCurrency(Number(slider.value)) + (beyondRange ? "+" : "");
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
        syncSliderLabel(raw > Number(slider.max));
        if (!output.hidden) calculate({ silent: true });
      }
    });
  }
})();
