// Upgrades the floating message link (#stickyMessage) into the interactive
// assistant launcher and lazily loads the drawer UI on first activation.
const legacyLink = document.getElementById("stickyMessage");

if (legacyLink) {
  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.id = "stickyMessage";
  launcher.className = "sticky-cta sticky-msg assistant-launcher";
  launcher.dataset.ctaLocation = legacyLink.dataset.ctaLocation || "sticky";
  launcher.setAttribute("aria-label", "Ask a question or send a message");
  launcher.setAttribute("aria-haspopup", "dialog");
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", "siteAssistantDialog");

  const icon = legacyLink.querySelector("svg");
  if (icon) {
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("focusable", "false");
    launcher.appendChild(icon);
  }

  // Place the launcher after #stickyCta in .sticky-dock so it stays flush at
  // the bottom-right corner whenever #stickyCta is hidden (visibility: hidden)
  // and matches left-to-right visual/Tab order when both controls show.
  const dock = legacyLink.closest(".sticky-dock");
  const stickyCta = document.getElementById("stickyCta");
  if (dock && stickyCta && stickyCta.parentElement === dock) {
    legacyLink.remove();
    stickyCta.after(launcher);
  } else {
    legacyLink.replaceWith(launcher);
  }

  let drawerInstance = null;
  let drawerLoading = null;

  launcher.addEventListener("click", async () => {
    if (drawerInstance) {
      if (drawerInstance.isOpen()) {
        drawerInstance.close();
      } else {
        drawerInstance.open();
      }
      return;
    }

    if (!drawerLoading) {
      drawerLoading = import("./assistant-drawer.js")
        .then(({ mountAssistantDrawer }) => {
          drawerInstance = mountAssistantDrawer({ launcher });
          return drawerInstance;
        })
        .catch((err) => {
          drawerLoading = null;
          throw err;
        });
    }

    try {
      const instance = await drawerLoading;
      instance.open();
    } catch {
      // Transient chunk failure; the next click retries loading the drawer.
    }
  });
}
