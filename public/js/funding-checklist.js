// Trust funding checklist (localStorage-persisted)
(function () {
  var list = document.getElementById("fundingChecklistList");
  if (!list) return;

  // Checkbox state is keyed by each item's data-funding-id (see below), so
  // renaming or removing an id just orphans its old localStorage entry
  // rather than corrupting others — no migration needed for item changes.
  var STORAGE_KEY = "lehr-law-funding-checklist";
  var track = document.getElementById("fundingProgress");
  var label = document.getElementById("fundingProgressLabel");
  var resetBtn = document.getElementById("fundingResetBtn");
  // Shown only at total of total: the end of the task gets a next step.
  var completeNote = document.getElementById("fundingCompleteNote");
  var checkboxes = Array.prototype.slice.call(
    list.querySelectorAll('input[type="checkbox"]'),
  );
  var total = checkboxes.length;

  function loadState() {
    try {
      return JSON.parse(window.localStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      return {};
    }
  }

  function saveState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // localStorage unavailable (private browsing, quota) - degrade to session-only state
    }
  }

  function clearState() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // localStorage unavailable
    }
  }

  function updateProgress() {
    var checked = checkboxes.filter(function (cb) {
      return cb.checked;
    }).length;
    var pct = total ? Math.round((checked / total) * 100) : 0;
    if (track) track.value = pct;
    label.textContent = checked + " of " + total + " assets retitled";
    if (resetBtn) resetBtn.hidden = checked === 0;
    if (completeNote) completeNote.hidden = !(total && checked === total);
  }

  function applyState(state) {
    checkboxes.forEach(function (cb) {
      cb.checked = Boolean(state[cb.getAttribute("data-funding-id")]);
    });
    updateProgress();
  }

  checkboxes.forEach(function (cb) {
    var id = cb.getAttribute("data-funding-id");
    cb.addEventListener("change", function () {
      var current = loadState();
      current[id] = cb.checked;
      saveState(current);
      updateProgress();
    });
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      clearState();
      applyState({});
      if (checkboxes[0]) checkboxes[0].focus();
    });
  }

  window.addEventListener("storage", function (event) {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    if (event.storageArea !== window.localStorage) return;
    applyState(loadState());
  });

  applyState(loadState());
})();
