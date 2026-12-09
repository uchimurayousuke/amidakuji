(function () {
  "use strict";

  var STORAGE_KEY = "amidakuji_display_v1";

  var DEFAULTS = {
    contrast: 100,
    brightness: 100,
    saturate: 100,
    sepia: 0
  };

  var PRESETS = {
    standard: { contrast: 100, brightness: 100, saturate: 100, sepia: 0 },
    bright_room: { contrast: 122, brightness: 92, saturate: 122, sepia: 5 },
    vivid: { contrast: 132, brightness: 96, saturate: 132, sepia: 0 },
    dark_room: { contrast: 108, brightness: 82, saturate: 95, sepia: 12 },
    soft: { contrast: 90, brightness: 100, saturate: 82, sepia: 4 }
  };

  var state = {
    open: false,
    settings: Object.assign({}, DEFAULTS)
  };

  var els = {};
  var initialized = false;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function sanitizeSettings(raw) {
    var src = raw || {};
    return {
      contrast: clamp(Math.round(Number(src.contrast != null ? src.contrast : DEFAULTS.contrast)) || DEFAULTS.contrast, 70, 160),
      brightness: clamp(Math.round(Number(src.brightness != null ? src.brightness : DEFAULTS.brightness)) || DEFAULTS.brightness, 65, 135),
      saturate: clamp(Math.round(Number(src.saturate != null ? src.saturate : DEFAULTS.saturate)) || DEFAULTS.saturate, 50, 170),
      sepia: clamp(Math.round(Number(src.sepia != null ? src.sepia : DEFAULTS.sepia)) || 0, 0, 35)
    };
  }

  function isDefaultSettings(s) {
    return s.contrast === DEFAULTS.contrast &&
      s.brightness === DEFAULTS.brightness &&
      s.saturate === DEFAULTS.saturate &&
      s.sepia === DEFAULTS.sepia;
  }

  function matchesPreset(s, preset) {
    return s.contrast === preset.contrast &&
      s.brightness === preset.brightness &&
      s.saturate === preset.saturate &&
      s.sepia === preset.sepia;
  }

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function loadFromStorage() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return false;
      state.settings = sanitizeSettings(parsed);
      return true;
    } catch (e) {
      return false;
    }
  }

  function cacheElements() {
    els.hostBar = document.getElementById("host-bar");
    els.btnDisplay = document.getElementById("btn-display");
    els.popover = document.getElementById("display-popover");
    els.btnClose = document.getElementById("btn-close-display");
    els.btnReset = document.getElementById("btn-reset-display");
    els.presetButtons = els.popover ? els.popover.querySelectorAll("[data-preset]") : [];

    els.contrast = document.getElementById("tone-contrast");
    els.brightness = document.getElementById("tone-brightness");
    els.saturate = document.getElementById("tone-saturate");
    els.sepia = document.getElementById("tone-sepia");

    els.contrastVal = document.getElementById("tone-contrast-val");
    els.brightnessVal = document.getElementById("tone-brightness-val");
    els.saturateVal = document.getElementById("tone-saturate-val");
    els.sepiaVal = document.getElementById("tone-sepia-val");
  }

  function applyFilter() {
    var s = state.settings;
    var isDefault = isDefaultSettings(s);
    var filterValue = isDefault
      ? "none"
      : "contrast(" + s.contrast + "%) brightness(" + s.brightness + "%) saturate(" + s.saturate + "%) sepia(" + s.sepia + "%)";

    document.documentElement.style.setProperty("--stage-filter", filterValue);

    if (els.btnDisplay) {
      els.btnDisplay.classList.toggle("is-active", state.open);
      els.btnDisplay.classList.toggle("has-custom-tone", !isDefault);
    }

    if (els.presetButtons && els.presetButtons.length) {
      for (var i = 0; i < els.presetButtons.length; i++) {
        var btn = els.presetButtons[i];
        var pid = btn.getAttribute("data-preset");
        var preset = PRESETS[pid];
        btn.classList.toggle("is-selected", !!(preset && matchesPreset(s, preset)));
      }
    }
  }

  function syncControls() {
    var s = state.settings;
    if (els.contrast) els.contrast.value = String(s.contrast);
    if (els.brightness) els.brightness.value = String(s.brightness);
    if (els.saturate) els.saturate.value = String(s.saturate);
    if (els.sepia) els.sepia.value = String(s.sepia);

    if (els.contrastVal) els.contrastVal.textContent = s.contrast + "%";
    if (els.brightnessVal) els.brightnessVal.textContent = s.brightness + "%";
    if (els.saturateVal) els.saturateVal.textContent = s.saturate + "%";
    if (els.sepiaVal) els.sepiaVal.textContent = s.sepia + "%";
  }

  function updateFromInputs() {
    state.settings = sanitizeSettings({
      contrast: els.contrast ? els.contrast.value : DEFAULTS.contrast,
      brightness: els.brightness ? els.brightness.value : DEFAULTS.brightness,
      saturate: els.saturate ? els.saturate.value : DEFAULTS.saturate,
      sepia: els.sepia ? els.sepia.value : DEFAULTS.sepia
    });
    syncControls();
    applyFilter();
    saveToStorage();
  }

  function positionPopover() {
    if (!els.popover) return;
    var topPx = 56;
    if (els.hostBar) {
      var rect = els.hostBar.getBoundingClientRect();
      if (rect && rect.bottom > 0) {
        topPx = Math.round(rect.bottom + 8);
      }
    }
    els.popover.style.top = topPx + "px";
  }

  function open() {
    if (!initialized) init();
    state.open = true;
    positionPopover();
    if (els.popover) els.popover.classList.remove("hidden");
    syncControls();
    applyFilter();
  }

  function close() {
    state.open = false;
    if (els.popover) els.popover.classList.add("hidden");
    applyFilter();
  }

  function toggle() {
    if (state.open) close();
    else open();
  }

  function isOpen() {
    return state.open;
  }

  function applyPreset(presetId) {
    var preset = PRESETS[presetId];
    if (!preset) return;
    state.settings = Object.assign({}, preset);
    syncControls();
    applyFilter();
    saveToStorage();
  }

  function reset() {
    applyPreset("standard");
  }

  function getSettings() {
    return Object.assign({}, state.settings);
  }

  function blurIfButton(el) {
    if (el && typeof el.blur === "function") el.blur();
  }

  function bindEvents() {
    if (els.btnDisplay) {
      els.btnDisplay.addEventListener("click", function () {
        blurIfButton(els.btnDisplay);
        toggle();
      });
    }
    if (els.btnClose) {
      els.btnClose.addEventListener("click", function () {
        blurIfButton(els.btnClose);
        close();
      });
    }
    if (els.btnReset) {
      els.btnReset.addEventListener("click", function () {
        blurIfButton(els.btnReset);
        reset();
      });
    }

    if (els.presetButtons && els.presetButtons.length) {
      for (var i = 0; i < els.presetButtons.length; i++) {
        (function (btn) {
          btn.addEventListener("click", function () {
            blurIfButton(btn);
            applyPreset(btn.getAttribute("data-preset"));
          });
        })(els.presetButtons[i]);
      }
    }

    var sliders = [els.contrast, els.brightness, els.saturate, els.sepia];
    for (var j = 0; j < sliders.length; j++) {
      if (sliders[j]) {
        sliders[j].addEventListener("input", updateFromInputs);
      }
    }

    if (els.popover) {
      els.popover.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape") {
          ev.stopPropagation();
          close();
        }
      });
    }

    window.addEventListener("resize", function () {
      if (state.open) positionPopover();
    });

    window.addEventListener("hashchange", function () {
      if (state.open) {
        requestAnimationFrame(positionPopover);
      }
    });

    var modeTabs = document.querySelectorAll(".mode-tab");
    for (var k = 0; k < modeTabs.length; k++) {
      modeTabs[k].addEventListener("click", function () {
        if (state.open) {
          requestAnimationFrame(positionPopover);
        }
      });
    }
  }

  function init() {
    if (initialized) return;
    cacheElements();
    loadFromStorage();
    syncControls();
    applyFilter();
    bindEvents();
    initialized = true;
  }

  window.DisplayTone = {
    init: init,
    toggle: toggle,
    open: open,
    close: close,
    isOpen: isOpen,
    applyPreset: applyPreset,
    reset: reset,
    getSettings: getSettings,
    reposition: positionPopover
  };
})();
