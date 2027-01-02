// Interactive Onboarding Tour using driver.js
// Walks a visitor through the eight #step-* cards on process.html and the
// closing support note; gated on
// #start-tour-btn existing so this is a no-op on every other page.
// driver.js and its stylesheet are imported dynamically on first click so
// the library never loads on pages without the tour (i.e. everything but
// process.html) and costs nothing until the visitor starts the tour.
import { CONSULT_MINUTES, MEETING_OPTIONS } from "./consultation.js";

(function () {
  const startBtn = document.getElementById("start-tour-btn");
  if (!startBtn) return;

  startBtn.addEventListener("click", async () => {
    let driver;
    try {
      const [mod] = await Promise.all([
        import("driver.js"),
        import("driver.js/dist/driver.css"),
      ]);
      driver = mod.driver;
    } catch {
      // Chunk failed to load (transient network failure) — bail quietly;
      // the import lives inside the click handler, so the next click
      // retries it.
      return;
    }
    const driverObj = driver({
      showProgress: true,
      allowClose: true,
      animate: true,
      overlayColor: "rgba(10, 25, 47, 0.85)", // Deep navy matching site theme
      steps: [
        {
          element: "#start-tour-btn",
          popover: {
            title: "Welcome to the Guided Tour!",
            description:
              "This tour walks through the eight steps Michael uses to build your estate plan, from your first request to a funded trust.",
            side: "bottom",
            align: "center",
          },
        },
        {
          element: "#step-request",
          popover: {
            title: "Step 1: Request a Consultation",
            description:
              "A short form: a sentence about what you want in place is enough. Leave out account and family specifics until Michael has agreed to represent you.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-booking",
          popover: {
            title: "Step 2: Book Your Time",
            description: `Michael reads every request himself. For matters he takes on, he emails a scheduling link, and you pick a ${CONSULT_MINUTES}-minute slot by ${MEETING_OPTIONS}.`,
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-consultation",
          popover: {
            title: "Step 3: Complimentary Consultation",
            description: `You meet with Michael for ${CONSULT_MINUTES} minutes (by ${MEETING_OPTIONS}). He reviews your assets and goals and quotes a flat fee up front.`,
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-fee-agreement",
          popover: {
            title: "Step 4: Sign Your Fee Agreement",
            description:
              "Michael sends the fee agreement for e-signature, listing the documents you need and your flat fee. No work begins until it is signed.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-documents",
          popover: {
            title: "Step 5: Upload Your Documents",
            description:
              "A private upload link for your ID, the current deed, any existing estate documents, and recent account statements, so none of it travels by email.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-design",
          popover: {
            title: "Step 6: Questionnaire and Design Review",
            description:
              "You complete a secure questionnaire, and Michael uses your answers to design your will, trust, and health care directives.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-drafting",
          popover: {
            title: "Step 7: Drafts and Unlimited Revisions",
            description:
              "Michael drafts your documents and revises them as many times as you need, until you understand and approve every clause.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-signing",
          popover: {
            title: "Step 8: Sign and Fund",
            description:
              "You sign with witnesses and a notary, at Michael's office or with a notary near you. He then records your deed, guides you through funding each account, and follows up to confirm it is done.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-ongoing",
          popover: {
            title: "After That: Ongoing Support",
            description:
              "When your life changes (a birth, a marriage, a move, or a major purchase), Michael can update your plan to match.",
            side: "top",
            align: "start",
          },
        },
        {
          element: ".cta-banner",
          popover: {
            title: "Begin Your Plan Today",
            description:
              "Ready to take the first step? Request a complimentary consultation with Michael.",
            side: "top",
            align: "center",
          },
        },
      ],
    });
    driverObj.drive();
  });
})();
