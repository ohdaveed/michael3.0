// === ESTATE READINESS QUIZ ===
import { sendEvent } from "./analytics.js";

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

  // gapName/gapNote describe each "No" on the result: what is missing and
  // what Michael does about it, so the result reads as next steps rather
  // than a grade. needsPlan questions only make sense after "Yes" to the
  // first question and are skipped otherwise. canSkip adds a "Doesn't
  // apply" answer that is never treated as a gap. service is the
  // product-contract code the result's consultation button prefills when
  // that gap is on the result; only gaps that map to one product carry it.
  const questions = [
    {
      id: "plan",
      text: "Do you have a living trust or will already in place?",
      gapName: "A living trust or will",
      gapNote:
        "Michael drafts the documents and walks you through what each one does.",
      gapAnchor: "living-trusts.html",
      gapLabel: "About living trusts",
      service: "TRUST_PACKAGE",
    },
    {
      id: "reviewed",
      needsPlan: true,
      text: "Has your plan been reviewed in the last 3 years?",
      gapName: "A fresh review of your plan",
      gapNote:
        "Marriages, births, moves, and new property can outdate a plan; Michael reviews it against your life now.",
      gapAnchor: "services.html#estate-planning",
      gapLabel: "About plan reviews",
    },
    {
      id: "funded",
      needsPlan: true,
      text: "If you own a home, is it deeded to your trust, and are your accounts and beneficiaries aligned with it?",
      gapName: "Funding the trust",
      gapNote:
        "A trust only avoids probate for what it holds. Michael prepares the deed and coaches you through retitling the rest.",
      gapAnchor: "services.html#funding-checklist",
      gapLabel: "See the funding checklist",
    },
    {
      id: "directives",
      text: "Do you have a health care directive and durable power of attorney?",
      gapName: "Health care directive and power of attorney",
      gapNote:
        "These name who decides for you if you can't; both come with the trust package.",
      gapAnchor: "services.html#wills-powers-of-attorney",
      gapLabel: "About wills and powers of attorney",
    },
    {
      id: "dependents",
      canSkip: true,
      text: "Have you named a guardian or made provisions for dependents?",
      gapName: "A plan for dependents",
      gapNote: "A guardian nomination keeps that choice in your hands.",
      gapAnchor: "estate-planning.html",
      gapLabel: "About estate planning",
    },
  ];

  // answers[id] = "yes" | "no" | "na". `path` is the list of questions the
  // visitor has actually been shown, so Back retraces it exactly.
  let answers = {};
  let path = [];

  function askable() {
    return questions.filter(function (q) {
      // Until the first question is answered, count the follow-ups too, so
      // the visitor sees the full length; a "No" then shortens it.
      return !q.needsPlan || answers.plan !== "no";
    });
  }

  function optionButton(answer, label, ariaPrefix, questionText, selected) {
    return (
      '<button type="button" class="quiz-option-btn" data-answer="' +
      answer +
      '" aria-label="' +
      ariaPrefix +
      ": " +
      questionText +
      '"' +
      (selected ? ' aria-pressed="true"' : "") +
      ">" +
      label +
      "</button>"
    );
  }

  function showQuestion(question) {
    const list = askable();
    const position = list.indexOf(question) + 1;
    const pct = Math.round((position / list.length) * 100);
    progressFill.style.width = pct + "%";
    progressBar.setAttribute("aria-valuenow", position);
    progressBar.setAttribute("aria-valuemax", list.length);
    progressLabel.textContent = "Question " + position + " of " + list.length;

    const prior = answers[question.id];
    questionArea.innerHTML =
      '<p class="quiz-question-text">' +
      question.text +
      "</p>" +
      '<div class="quiz-options">' +
      optionButton("yes", "Yes", "Yes", question.text, prior === "yes") +
      optionButton(
        "no",
        "No / Not sure",
        "No or not sure",
        question.text,
        prior === "no",
      ) +
      (question.canSkip
        ? optionButton(
            "na",
            "Doesn't apply",
            "Doesn't apply",
            question.text,
            prior === "na",
          )
        : "") +
      "</div>" +
      (path.length > 1
        ? '<button type="button" class="quiz-back-btn" id="quizBackBtn">← Previous question</button>'
        : "");

    questionArea.querySelectorAll(".quiz-option-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        answers[question.id] = this.dataset.answer;
        // Answers to questions that no longer apply must not count later.
        if (answers.plan === "no") {
          delete answers.reviewed;
          delete answers.funded;
        }
        const list = askable();
        const next = list[list.indexOf(question) + 1];
        if (next) {
          path.push(next);
          showQuestion(next);
        } else {
          showResult();
        }
      });
    });

    const backBtn = questionArea.querySelector("#quizBackBtn");
    if (backBtn) {
      backBtn.addEventListener("click", function () {
        path.pop();
        showQuestion(path[path.length - 1]);
      });
    }

    const firstOptionButton = questionArea.querySelector(".quiz-option-btn");
    if (firstOptionButton) firstOptionButton.focus();
  }

  function showResult() {
    questionsView.hidden = true;
    resultView.hidden = false;

    const gaps = askable().filter(function (q) {
      return answers[q.id] === "no";
    });

    // Plain next steps, no score: an older visitor planning for a parent or
    // for incapacity should come away informed, not graded.
    const message = gaps.length
      ? "Here's what to look at next."
      : "Your plan covers the basics.";
    const detail = gaps.length
      ? "A complimentary consultation is the simplest way to confirm what's needed. There's no obligation to go further."
      : "A complimentary review with Michael can confirm nothing has changed since your documents were signed.";

    const gapList = gaps.length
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

    const serviceGap = gaps.find(function (q) {
      return q.service;
    });
    const consultHref = serviceGap
      ? "contact.html?service=" + serviceGap.service + "#message"
      : "contact.html#message";
    const actionsHtml =
      '<div class="quiz-result-actions">' +
      '<a href="' +
      consultHref +
      '" data-cta="request-consult" class="btn-primary">Request a complimentary consultation →</a>' +
      "</div>";

    resultView.className =
      "quiz-result-view " +
      (gaps.length ? "quiz-result--gaps" : "quiz-result--good");
    resultView.innerHTML =
      '<h3 class="quiz-result-message" tabindex="-1">' +
      message +
      "</h3>" +
      gapList +
      '<p class="quiz-result-detail">' +
      detail +
      "</p>" +
      actionsHtml +
      '<button type="button" class="quiz-retake-btn" id="quizRetakeBtn">Start over</button>';

    resultView
      .querySelector("#quizRetakeBtn")
      .addEventListener("click", resetQuiz);
    // The answer buttons that held focus are gone; move it to the result so
    // keyboard and screen-reader users land on what changed.
    resultView.querySelector(".quiz-result-message").focus();

    // Counts only: which questions a visitor answered "No" to describes
    // their estate, so it never leaves the page.
    sendEvent("quiz_complete", {
      gap_count: gaps.length,
      question_count: askable().length,
    });
  }

  function resetQuiz() {
    answers = {};
    path = [];
    resultView.hidden = true;
    resultView.innerHTML = "";
    startView.hidden = false;
    startBtn.focus();
  }

  startBtn.addEventListener("click", function () {
    startView.hidden = true;
    questionsView.hidden = false;
    path = [questions[0]];
    showQuestion(questions[0]);
    sendEvent("quiz_start");
  });
})();
