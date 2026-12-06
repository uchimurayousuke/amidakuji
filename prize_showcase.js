(function () {
  "use strict";

  function parsePrizeEntry(rawText, laneIndex) {
    var raw = String(rawText || "").trim();
    var parts = raw.split("|");
    var head = (parts[0] || "").trim();
    var desc = parts.slice(1).join("|").trim();
    var isGrand = head.charAt(0) === "★";
    var title = isGrand ? (head.slice(1).trim() || "特賞") : (head || "景品");

    return {
      laneIndex: laneIndex,
      raw: raw,
      isGrand: isGrand,
      title: title,
      description: desc,
      revealed: false
    };
  }

  function shuffleCopy(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function orderEntries(entries, orderMode) {
    if (orderMode === "lane_order") {
      return entries.slice();
    }
    if (orderMode === "random") {
      return shuffleCopy(entries);
    }
    // Default "grand_last": regular prizes first, ★ grand prizes saved for last
    var normals = [];
    var grands = [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].isGrand) {
        grands.push(entries[i]);
      } else {
        normals.push(entries[i]);
      }
    }
    return normals.concat(grands);
  }

  var state = {
    open: false,
    view: "intro", // "intro" | "presenting" | "summary"
    orderMode: "grand_last",
    stepReveal: true,
    rawPrizes: [],
    items: [],
    currentIndex: 0,
    config: {}
  };

  var els = {};
  var initialized = false;

  function cacheElements() {
    els.overlay = document.getElementById("showcase-overlay");
    els.progress = document.getElementById("showcase-progress");
    els.btnClose = document.getElementById("btn-showcase-close");

    els.viewIntro = document.getElementById("showcase-view-intro");
    els.introCounts = document.getElementById("showcase-intro-counts");
    els.selectOrder = document.getElementById("showcase-order");
    els.checkStepReveal = document.getElementById("showcase-step-reveal");
    els.btnStart = document.getElementById("btn-showcase-start");

    els.viewPresenting = document.getElementById("showcase-view-presenting");
    els.stageCard = document.getElementById("showcase-stage-card");
    els.cardMeta = document.getElementById("showcase-card-meta");
    els.cardBadge = document.getElementById("showcase-card-badge");
    els.cardTitle = document.getElementById("showcase-card-title");
    els.cardDesc = document.getElementById("showcase-card-desc");
    els.btnCardReveal = document.getElementById("btn-showcase-reveal");
    els.chipStrip = document.getElementById("showcase-chip-strip");

    els.btnPrev = document.getElementById("btn-showcase-prev");
    els.btnNext = document.getElementById("btn-showcase-next");
    els.btnRevealAll = document.getElementById("btn-showcase-reveal-all");
    els.btnRestart = document.getElementById("btn-showcase-restart");

    els.viewSummary = document.getElementById("showcase-view-summary");
    els.summaryGrid = document.getElementById("showcase-summary-grid");
    els.btnBackIntro = document.getElementById("btn-showcase-back-to-intro");
    els.btnDone = document.getElementById("btn-showcase-done");
  }

  function rebuildItems() {
    var parsed = [];
    for (var i = 0; i < state.rawPrizes.length; i++) {
      parsed.push(parsePrizeEntry(state.rawPrizes[i], i));
    }
    state.items = orderEntries(parsed, state.orderMode);
    if (!state.stepReveal) {
      for (var j = 0; j < state.items.length; j++) {
        state.items[j].revealed = true;
      }
    }
    state.currentIndex = 0;
  }

  function render() {
    if (!els.overlay) return;
    els.overlay.classList.toggle("hidden", !state.open);
    if (!state.open) return;

    els.viewIntro.classList.toggle("hidden", state.view !== "intro");
    els.viewPresenting.classList.toggle("hidden", state.view !== "presenting");
    els.viewSummary.classList.toggle("hidden", state.view !== "summary");

    var total = state.items.length;
    var grandCount = 0;
    for (var g = 0; g < state.items.length; g++) {
      if (state.items[g].isGrand) grandCount++;
    }

    if (state.view === "intro") {
      els.progress.textContent = "発表待機中";
      els.introCounts.textContent = "全 " + total + " 個の景品（うち ★特賞 " + grandCount + " 個）";
      els.selectOrder.value = state.orderMode;
      els.checkStepReveal.checked = state.stepReveal;
      return;
    }

    if (state.view === "presenting") {
      var idx = Math.max(0, Math.min(state.currentIndex, total - 1));
      var item = state.items[idx];
      els.progress.textContent = (idx + 1) + " / " + total;
      els.cardMeta.textContent = "第 " + (idx + 1) + " 景品（盤面 " + (item.laneIndex + 1) + " 番レーン）";

      els.stageCard.classList.toggle("is-mystery", !item.revealed);
      els.stageCard.classList.toggle("is-revealed", item.revealed);
      els.stageCard.classList.toggle("is-grand", item.isGrand && item.revealed);
      els.stageCard.classList.toggle("is-grand-teaser", item.isGrand && !item.revealed);

      if (!item.revealed) {
        els.cardBadge.textContent = item.isGrand ? "★ 特賞スタンバイ" : "未公開";
        els.cardTitle.textContent = "？？？";
        els.cardDesc.textContent = "「公開する」または Space キーで発表します";
        els.cardDesc.classList.remove("hidden");
        els.btnCardReveal.classList.remove("hidden");
      } else {
        els.cardBadge.textContent = item.isGrand ? "★ 特賞" : "通常景品";
        els.cardTitle.textContent = item.title;
        if (item.description) {
          els.cardDesc.textContent = item.description;
          els.cardDesc.classList.remove("hidden");
        } else {
          els.cardDesc.textContent = "";
          els.cardDesc.classList.add("hidden");
        }
        els.btnCardReveal.classList.add("hidden");
      }

      els.btnPrev.disabled = idx === 0;
      if (!item.revealed) {
        els.btnNext.textContent = "👀 公開する";
      } else if (idx < total - 1) {
        els.btnNext.textContent = "次の景品 →";
      } else {
        els.btnNext.textContent = "全景品一覧へ →";
      }

      // Bottom chip strip
      els.chipStrip.innerHTML = "";
      for (var c = 0; c < total; c++) {
        var chipItem = state.items[c];
        var chip = document.createElement("button");
        chip.type = "button";
        chip.className = "showcase-chip";
        if (c === idx) chip.classList.add("is-current");
        if (chipItem.revealed) chip.classList.add("is-revealed");
        if (chipItem.isGrand && chipItem.revealed) chip.classList.add("is-grand");
        chip.setAttribute("data-index", String(c));
        chip.textContent = (c + 1) + ". " + (chipItem.revealed ? chipItem.title : "？？？");
        els.chipStrip.appendChild(chip);
      }
      return;
    }

    // Summary view
    els.progress.textContent = "全 " + total + " 個一覧";
    els.summaryGrid.innerHTML = "";
    for (var s = 0; s < total; s++) {
      var sItem = state.items[s];
      var card = document.createElement("button");
      card.type = "button";
      card.className = "showcase-summary-item";
      if (sItem.isGrand) card.classList.add("is-grand");
      card.setAttribute("data-index", String(s));

      var numEl = document.createElement("span");
      numEl.className = "summary-num";
      numEl.textContent = (s + 1) + (sItem.isGrand ? " ★特賞" : "");

      var titleEl = document.createElement("strong");
      titleEl.className = "summary-title";
      titleEl.textContent = sItem.title;

      card.appendChild(numEl);
      card.appendChild(titleEl);

      if (sItem.description) {
        var descEl = document.createElement("span");
        descEl.className = "summary-desc";
        descEl.textContent = sItem.description;
        card.appendChild(descEl);
      }
      els.summaryGrid.appendChild(card);
    }
  }

  function startPresentation() {
    if (state.items.length === 0) return;
    state.view = "presenting";
    state.currentIndex = 0;
    if (!state.stepReveal) {
      for (var i = 0; i < state.items.length; i++) {
        state.items[i].revealed = true;
      }
    }
    if (typeof state.config.onStart === "function") {
      state.config.onStart();
    }
    if (state.items[0].revealed && typeof state.config.onReveal === "function") {
      state.config.onReveal(state.items[0], 0);
    }
    render();
  }

  function revealCurrent() {
    if (state.view !== "presenting") return false;
    var item = state.items[state.currentIndex];
    if (!item || item.revealed) return false;
    item.revealed = true;
    if (typeof state.config.onReveal === "function") {
      state.config.onReveal(item, state.currentIndex);
    }
    render();
    return true;
  }

  function advance() {
    if (!state.open) return;
    if (state.view === "intro") {
      startPresentation();
      return;
    }
    if (state.view === "presenting") {
      var item = state.items[state.currentIndex];
      if (item && !item.revealed) {
        revealCurrent();
        return;
      }
      if (state.currentIndex < state.items.length - 1) {
        state.currentIndex += 1;
        var nextItem = state.items[state.currentIndex];
        if (!state.stepReveal && !nextItem.revealed) {
          nextItem.revealed = true;
        }
        if (nextItem.revealed && typeof state.config.onReveal === "function") {
          state.config.onReveal(nextItem, state.currentIndex);
        }
        render();
      } else {
        state.view = "summary";
        render();
      }
      return;
    }
    if (state.view === "summary") {
      close();
    }
  }

  function prev() {
    if (!state.open || state.view !== "presenting") return;
    if (state.currentIndex > 0) {
      state.currentIndex -= 1;
      render();
    }
  }

  function jumpTo(index, forceReveal) {
    if (index < 0 || index >= state.items.length) return;
    state.view = "presenting";
    state.currentIndex = index;
    if (forceReveal && !state.items[index].revealed) {
      state.items[index].revealed = true;
    }
    render();
  }

  function revealAllAndShowSummary() {
    for (var i = 0; i < state.items.length; i++) {
      state.items[i].revealed = true;
    }
    state.view = "summary";
    render();
  }

  function setOrderMode(mode) {
    state.orderMode = mode || "grand_last";
    rebuildItems();
    render();
  }

  function setStepReveal(enabled) {
    state.stepReveal = !!enabled;
    rebuildItems();
    render();
  }

  function open(prizes) {
    state.rawPrizes = Array.isArray(prizes) ? prizes.slice() : [];
    state.view = "intro";
    state.open = true;
    rebuildItems();
    render();
  }

  function close() {
    if (!state.open) return;
    state.open = false;
    render();
    if (typeof state.config.onClose === "function") {
      state.config.onClose();
    }
  }

  function isOpen() {
    return state.open;
  }

  function handleKeyDown(ev) {
    if (!state.open) return;
    var tag = ev.target && ev.target.tagName;
    if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;

    if (ev.key === "Escape") {
      ev.preventDefault();
      close();
    } else if (ev.key === " " || ev.key === "Enter" || ev.key === "ArrowRight") {
      ev.preventDefault();
      advance();
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      prev();
    } else if (ev.key === "g" || ev.key === "G") {
      ev.preventDefault();
      if (state.view === "summary") {
        state.view = "presenting";
        render();
      } else {
        revealAllAndShowSummary();
      }
    }
  }

  function bindEvents() {
    if (initialized) return;
    initialized = true;

    if (els.btnClose) els.btnClose.addEventListener("click", close);
    if (els.btnStart) els.btnStart.addEventListener("click", startPresentation);
    if (els.btnCardReveal) els.btnCardReveal.addEventListener("click", revealCurrent);
    if (els.btnNext) els.btnNext.addEventListener("click", advance);
    if (els.btnPrev) els.btnPrev.addEventListener("click", prev);
    if (els.btnRevealAll) els.btnRevealAll.addEventListener("click", revealAllAndShowSummary);
    if (els.btnRestart) {
      els.btnRestart.addEventListener("click", function () {
        state.view = "intro";
        rebuildItems();
        render();
      });
    }
    if (els.btnBackIntro) {
      els.btnBackIntro.addEventListener("click", function () {
        state.view = "intro";
        rebuildItems();
        render();
      });
    }
    if (els.btnDone) els.btnDone.addEventListener("click", close);

    if (els.selectOrder) {
      els.selectOrder.addEventListener("change", function () {
        setOrderMode(els.selectOrder.value);
      });
    }
    if (els.checkStepReveal) {
      els.checkStepReveal.addEventListener("change", function () {
        setStepReveal(els.checkStepReveal.checked);
      });
    }

    if (els.chipStrip) {
      els.chipStrip.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("[data-index]") : null;
        if (!btn) return;
        var idx = parseInt(btn.getAttribute("data-index"), 10);
        if (!isNaN(idx)) jumpTo(idx, false);
      });
    }

    if (els.summaryGrid) {
      els.summaryGrid.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("[data-index]") : null;
        if (!btn) return;
        var idx = parseInt(btn.getAttribute("data-index"), 10);
        if (!isNaN(idx)) jumpTo(idx, true);
      });
    }

    if (els.overlay) {
      els.overlay.addEventListener("click", function (ev) {
        if (ev.target === els.overlay) close();
      });
    }

    document.addEventListener("keydown", handleKeyDown);
  }

  function init(config) {
    state.config = config || {};
    cacheElements();
    bindEvents();
  }

  window.PrizeShowcase = {
    init: init,
    open: open,
    close: close,
    isOpen: isOpen,
    // Exposed for programmatic control & testing
    parsePrizeEntry: parsePrizeEntry,
    orderEntries: orderEntries,
    startPresentation: startPresentation,
    revealCurrent: revealCurrent,
    advance: advance,
    prev: prev,
    jumpTo: jumpTo,
    revealAllAndShowSummary: revealAllAndShowSummary,
    setOrderMode: setOrderMode,
    setStepReveal: setStepReveal,
    getState: function () { return state; }
  };
})();
