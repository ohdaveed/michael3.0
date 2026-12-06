// Interactive Onboarding Tour using driver.js
// Walks a visitor through the six #step-* cards on process.html; gated on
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
              "This tour walks through the six steps Michael uses to build your estate plan, from first call to funded trust.",
            side: "bottom",
            align: "center",
          },
        },
        {
          element: "#step-consultation",
          popover: {
            title: "Step 1: Complimentary Consultation",
            description: `You meet with Michael for ${CONSULT_MINUTES} minutes (by ${MEETING_OPTIONS}). He reviews your assets and goals and quotes a flat fee up front.`,
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-design",
          popover: {
            title: "Step 2: Designing Your Plan",
            description:
              "You complete a secure questionnaire, and Michael uses your answers to design your will, trust, and health care directives.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-drafting",
          popover: {
            title: "Step 3: Drafting & Revisions",
            description:
              "Michael drafts your documents and revises them as many times as you need, until you understand and approve every clause.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-signing",
          popover: {
            title: "Step 4: The Signing Ceremony",
            description:
              "You sign in person with witnesses and a notary, so the documents are properly executed.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-implementation",
          popover: {
            title: "Step 5: Funding Your Trust",
            description:
              "Michael prepares the new deeds for your real estate and coaches you, account by account, through retitling your bank and brokerage accounts into the trust.",
            side: "top",
            align: "start",
          },
        },
        {
          element: "#step-ongoing",
          popover: {
            title: "Step 6: Ongoing Support",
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
              "Ready to take the first step? Book your complimentary consultation with Michael.",
            side: "top",
            align: "center",
          },
        },
      ],
    });
    driverObj.drive();
  });
})();
