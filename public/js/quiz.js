// === ESTATE READINESS QUIZ ===
import { BOOKING_URL } from "./booking-url.js";

(function () {
  const startView = document.getElementById("quizStartView");
  const questionsView = document.getElementById("quizQuestionsView");
  const resultView = document.getElementById("quizResultView");
  const startBtn = document.getElementById("quizStartBtn");
  const progressFill = document.getElementById("quizProgressFill");
  const progressLabel = document.getElementById("quizProgressLabel");
  const progressBar = document.getElementById("quizProgress");
  const questionArea = document.getElementById("quizQuestionArea");

  if (!startView || !questionsView || !resultView || !startBtn) return;

  // gapName/gapNote name each "No" answer on the result, so visitors don't
  // have to remember which questions they missed. canSkip adds a "Doesn't
  // apply" answer that is left out of the score rather than counted as a gap.
  const questions = [
    {
      text: "Do you have a living trust or will already in place?",
      gapName: "No living trust or will",
      gapNote: "Without one, California law and the probate court decide.",
      gapAnchor: "services.html#living-trusts",
      gapLabel: "Explore Living Trusts",
    },
    {
      text: "Has your estate plan been reviewed in the last 3 years?",
      gapName: "Plan not reviewed recently",
      gapNote: "Marriages, births, moves and new property can outdate it.",
      gapAnchor: "services.html#estate-planning",
      gapLabel: "Explore Estate Planning",
    },
    {
      text: "Do you have a healthcare directive and durable power of attorney?",
      gapName: "No health care directive or power of attorney",
      gapNote: "These name who decides for you if you can't.",
      gapAnchor: "services.html#wills-powers-of-attorney",
      gapLabel: "Explore Wills & Powers of Attorney",
    },
    {
      text: "Are beneficiaries clearly named on all your accounts and insurance policies?",
      gapName: "Beneficiaries not confirmed",
      gapNote: "Outdated designations can override the rest of the plan.",
      gapAnchor: "services.html#funding-checklist",
      gapLabel: "See the Trust Funding Checklist",
    },
    {
      text: "Have you set up a guardianship plan or provisions for dependents?",
      gapName: "No plan for dependents",
      gapNote: "A guardian nomination keeps that choice in your hands.",
      gapAnchor: "services.html#estate-planning",
      gapLabel: "Explore Estate Planning",
      canSkip: true,
    },
  ];

  let current = 0;
  let gaps = [];
  let skipped = 0;

  function optionButton(answer, label, ariaPrefix, questionText) {
    return (
      '<button type="button" class="quiz-option-btn" data-answer="' +
      answer +
      '" aria-label="' +
      ariaPrefix +
      ": " +
      questionText +
      '">' +
      label +
      "</button>"
    );
  }

  function showQuestion(index) {
    const question = questions[index];
    const currentQuestion = index + 1;
    const pct = Math.round((currentQuestion / questions.length) * 100);
    progressFill.style.width = pct + "%";
    progressBar.setAttribute("aria-valuenow", currentQuestion);
    progressBar.setAttribute("aria-valuemax", questions.length);
    progressLabel.textContent =
      "Question " + currentQuestion + " of " + questions.length;

    questionArea.innerHTML =
      '<p class="quiz-question-text">' +
      question.text +
      "</p>" +
      '<div class="quiz-options">' +
      optionButton("yes", "Yes", "Yes", question.text) +
      optionButton("no", "No / Not sure", "No or not sure", question.text) +
      (question.canSkip
        ? optionButton("na", "Doesn't apply", "Doesn't apply", question.text)
        : "") +
      "</div>";

    questionArea.querySelectorAll(".quiz-option-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (this.dataset.answer === "no") gaps.push(question);
        if (this.dataset.answer === "na") skipped++;
        current++;
        if (current < questions.length) {
          showQuestion(current);
        } else {
          showResult();
        }
      });
    });

    var firstOptionButton = questionArea.querySelector(".quiz-option-btn");
    if (firstOptionButton) {
      firstOptionButton.focus();
    }
  }

  function showResult() {
    questionsView.hidden = true;
    resultView.hidden = false;

    var applicable = questions.length - skipped;
    var noCount = gaps.length;
    var score = applicable - noCount;
    var message, detail, urgencyClass;

    // Tiering: 0 gaps reads as "well-prepared", 1-2 as a few fixable gaps,
    // 3+ as significant exposure worth a call.
    if (noCount === 0) {
      message = "Your estate looks well-prepared.";
      detail =
        "You've checked all the key boxes. Schedule a free review with Michael to make sure nothing has changed and your documents are fully up to date.";
      urgencyClass = "quiz-result--good";
    } else if (noCount <= 2) {
      message =
        "You have " +
        noCount +
        " gap" +
        (noCount > 1 ? "s" : "") +
        " worth addressing.";
      detail =
        "A free consultation with Michael can confirm what's needed and how to put it in place.";
      urgencyClass = "quiz-result--medium";
    } else {
      message = "Your estate has " + noCount + " significant gaps.";
      detail =
        "Without these protections, probate can mean months in court, statutory fees, and avoidable pressure on your family. A free consultation can sort out what to fix first.";
      urgencyClass = "quiz-result--urgent";
    }

    var gapList = noCount
      ? '<ul class="quiz-gap-list">' +
        gaps
          .map(function (gap) {
            return (
              "<li><strong>" +
              gap.gapName +
              "</strong><span>" +
              gap.gapNote +
              '</span><a href="' +
              gap.gapAnchor +
              '">' +
              gap.gapLabel +
              " →</a></li>"
            );
          })
          .join("") +
        "</ul>"
      : "";

    // Booking is the primary action and messaging the equal second door;
    // each gap's service link sits with that gap in the list above.
    var actionsHtml =
      '<div class="quiz-result-actions">' +
      '<a href="' +
      BOOKING_URL +
      '" target="_blank" rel="noopener" data-cta="book-consult" class="btn-primary">Book a Free Consultation<span class="sr-only"> (opens in a new tab)</span> →</a>' +
      '<a href="contact.html#contact" class="btn-secondary">Send a message</a>' +
      "</div>";

    resultView.className = "quiz-result-view " + urgencyClass;
    resultView.innerHTML =
      '<div class="quiz-result-score">' +
      score +
      "/" +
      applicable +
      "</div>" +
      '<p class="quiz-result-score-label">Estate readiness score</p>' +
      '<h3 class="quiz-result-message" tabindex="-1">' +
      message +
      "</h3>" +
      gapList +
      '<p class="quiz-result-detail">' +
      detail +
      "</p>" +
      actionsHtml +
      '<button type="button" class="quiz-retake-btn" id="quizRetakeBtn">Retake the check</button>';

    resultView
      .querySelector("#quizRetakeBtn")
      .addEventListener("click", resetQuiz);
    // The answer buttons that held focus are gone; move it to the result so
    // keyboard and screen-reader users land on what changed.
    resultView.querySelector(".quiz-result-message").focus();
  }

  function resetQuiz() {
    current = 0;
    gaps = [];
    skipped = 0;
    resultView.hidden = true;
    resultView.innerHTML = "";
    startView.hidden = false;
    startBtn.focus();
  }

  startBtn.addEventListener("click", function () {
    startView.hidden = true;
    questionsView.hidden = false;
    showQuestion(0);
  });
})();
