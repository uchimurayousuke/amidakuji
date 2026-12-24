(function () {
  "use strict";

  var STORAGE_KEY = "amidakuji_quiz_v1";
  var W = 1280;
  var H = 720;
  var DRUMROLL_DURATION = 1.35;
  var TIMER_CIRCUMFERENCE = 2 * Math.PI * 42; // r=42 in viewBox 100x100

  var EVENT_DATA = window.EVENT_DATA || {};
  var QUIZ_DATA_VERSION = (EVENT_DATA.quiz && EVENT_DATA.quiz.dataVersion) || "default";

  var FALLBACK_QUESTIONS = [
    {
      answer: "×",
      category: "雑学",
      question: "タコの心臓は、人間と同じく「1つ」だけである。",
      explanation: "タコには心臓がなんと「3つ」あります！（体全体に血を送る心臓1つ＋左右のエラに送る心臓2つ）"
    },
    {
      answer: "〇",
      category: "グルメ",
      question: "「いちご」は農林水産省の分類では、果物ではなく「野菜」に分類されている。",
      explanation: "草になる実は「野菜」（果実的野菜）、木になる実は「果物」と分類されます。スイカやメロンも野菜です！"
    },
    {
      answer: "×",
      category: "年末年始",
      question: "お正月に食べる「おせち料理」の「黒豆」には、「お金持ちになれますように」という意味が込められている。",
      explanation: "黒豆は「まめ（健康・勤勉）に働けますように」という願いが込められています。金運は「栗きんとん」です！"
    },
    {
      answer: "〇",
      category: "日本",
      question: "日本の都道府県の中で、名前に「山」がつく県は全部で6つある。",
      explanation: "山形・山梨・富山・和歌山・岡山・山口の6県です！"
    },
    {
      answer: "×",
      category: "からだ",
      question: "人間の爪は、足の爪のほうが手の爪よりも伸びるのが早い。",
      explanation: "手の爪は1日に約0.1mm、足の爪はその半分ほど。よく使い血流が多い手のほうが早く伸びます！"
    },
    {
      answer: "〇",
      category: "ことば",
      question: "「あみだくじ」の語源は、仏教の「阿弥陀如来（あみだにょらい）」の後光（光背）の形から来ている。",
      explanation: "昔は中心から放射状に線を引いており、阿弥陀如来の光背に似ていたことから「あみだくじ」と呼ばれるようになりました！"
    },
    {
      answer: "×",
      category: "生活",
      question: "500円玉以外の日本の硬貨で、側面にギザギザが入っているのは「100円玉」だけである。",
      explanation: "100円玉だけでなく「50円玉」の側面にもギザギザが入っています！"
    },
    {
      answer: "〇",
      category: "動物",
      question: "キリンの首の骨の数は、人間と同じ「7個」である。",
      explanation: "キリンも人間もほとんどの哺乳類は頸椎（首の骨）が7個。キリンの骨は1つ1つがとても長いのです！"
    },
    {
      answer: "×",
      category: "雑学",
      question: "東京タワーの高さ（333m）は、エッフェル塔の高さ（約330m）よりも低い。",
      explanation: "エッフェル塔はアンテナ込みでも約330m。東京タワーの333mのほうがわずかに高いです！"
    },
    {
      answer: "〇",
      category: "年末年始",
      question: "初夢で見ると縁起が良いとされる「一富士・二鷹・三茄子」には、実は「四扇・五煙草・六座頭」と続きがある。",
      explanation: "「四扇（しおうぎ）・五煙草（ごたばこ）・六座頭（ろくざとう）」まで続くのが江戸時代から伝わる説です！"
    }
  ];

  var DEFAULT_QUESTIONS = (EVENT_DATA.quiz && Array.isArray(EVENT_DATA.quiz.questions) && EVENT_DATA.quiz.questions.length > 0)
    ? EVENT_DATA.quiz.questions
    : FALLBACK_QUESTIONS;

  var DEFAULT_OPTIONS = {
    title: "年末ジャンボ 〇×クイズ大会",
    thinkingSeconds: 10,
    autoStartTimer: false,
    useDrumroll: true,
    showCategory: true
  };

  var state = {
    active: false,
    title: DEFAULT_OPTIONS.title,
    questions: cloneQuestions(DEFAULT_QUESTIONS),
    options: Object.assign({}, DEFAULT_OPTIONS),
    currentIndex: 0,
    phase: "title", // "title" | "question" | "thinking" | "timeup" | "drumroll" | "answer" | "finale"
    phaseTime: 0,
    thinkingRemaining: 10,
    timerPaused: false,
    lastTickWhole: -1,
    revealedMap: {},
    globalTime: 0,
    lastRaf: null,
    rafId: null,
    nobilAnim: null,
    confetti: [],
    confettiStartTime: -99,
    confettiMode: "none", // "none" | "answer" | "finale"
    confettiAnswerIsMaru: true,
    editorMode: "list", // "list" | "bulk"
    draftQuestions: [],
    excelImportMode: "draft", // "draft" | "apply"
    toastTimer: null
  };

  var config = {
    sound: null,
    onSwitchToAmidakuji: null,
    onSoundStateChange: null
  };

  var els = {};
  var initialized = false;

  function cloneQuestions(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var q = list[i] || {};
      out.push({
        answer: normalizeAnswer(q.answer),
        category: String(q.category || "").trim(),
        question: String(q.question || "").trim(),
        explanation: String(q.explanation || "").trim()
      });
    }
    return out;
  }

  function normalizeAnswer(val) {
    if (window.QuizExcel && typeof window.QuizExcel.normalizeAnswer === "function") {
      return window.QuizExcel.normalizeAnswer(val);
    }
    var s = String(val || "").trim().toUpperCase();
    if (s === "×" || s === "X" || s === "Ｘ" || s === "FALSE" || s === "NO" || s === "バツ" || s === "ばつ" || s === "✕" || s === "✖" || s === "❌") {
      return "×";
    }
    return "〇";
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createBurstConfetti(seed, count, originYRatio) {
    var rng = mulberry32(seed || 2026);
    var items = [];
    for (var i = 0; i < (count || 130); i++) {
      var angle = -Math.PI * 0.92 + rng() * Math.PI * 0.84;
      var speed = 190 + rng() * 380;
      items.push({
        ox: W * (0.28 + rng() * 0.44),
        oy: H * (originYRatio != null ? originYRatio : 0.35),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90,
        w: 7 + rng() * 8,
        h: 10 + rng() * 9,
        rot: rng() * Math.PI * 2,
        vRot: (rng() - 0.5) * 10,
        freq: 2.2 + rng() * 4.2,
        phase: rng() * Math.PI * 2
      });
    }
    return items;
  }

  function shuffleArray(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function blurActiveButton() {
    var ae = document.activeElement;
    if (ae && typeof ae.blur === "function" && ae.tagName === "BUTTON") {
      ae.blur();
    }
  }

  function unlockSound() {
    if (!config.sound) return;
    config.sound.unlock().then(function () {
      if (typeof config.onSoundStateChange === "function") {
        config.onSoundStateChange();
      }
    });
  }

  function saveToStorage() {
    try {
      var payload = {
        dataVersion: QUIZ_DATA_VERSION,
        title: state.title,
        questions: state.questions,
        options: state.options,
        currentIndex: state.currentIndex,
        phase: state.phase === "drumroll" ? "question" : state.phase,
        revealedMap: state.revealedMap
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function loadFromStorage() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.dataVersion !== QUIZ_DATA_VERSION) return false;
      if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) return false;

      var loadedQ = [];
      for (var i = 0; i < parsed.questions.length; i++) {
        var q = parsed.questions[i];
        if (!q || !String(q.question || "").trim()) continue;
        loadedQ.push({
          answer: normalizeAnswer(q.answer),
          category: String(q.category || "").trim(),
          question: String(q.question || "").trim(),
          explanation: String(q.explanation || "").trim()
        });
      }
      if (loadedQ.length === 0) return false;

      state.questions = loadedQ;
      state.options = Object.assign({}, DEFAULT_OPTIONS, parsed.options || {});
      state.title = String(parsed.title || state.options.title || DEFAULT_OPTIONS.title).trim() || DEFAULT_OPTIONS.title;
      state.options.title = state.title;
      state.options.thinkingSeconds = Number(state.options.thinkingSeconds);
      if (isNaN(state.options.thinkingSeconds) || state.options.thinkingSeconds < 0) {
        state.options.thinkingSeconds = 10;
      }

      state.currentIndex = Math.max(0, Math.min(state.questions.length - 1, Number(parsed.currentIndex) || 0));
      state.revealedMap = (parsed.revealedMap && typeof parsed.revealedMap === "object") ? parsed.revealedMap : {};
      var savedPhase = String(parsed.phase || "title");
      if (["title", "question", "thinking", "timeup", "answer", "finale"].indexOf(savedPhase) >= 0) {
        state.phase = savedPhase === "thinking" ? "question" : savedPhase;
      } else {
        state.phase = "title";
      }
      state.thinkingRemaining = state.options.thinkingSeconds;
      return true;
    } catch (e) {
      return false;
    }
  }

  function cacheElements() {
    els.stage = document.getElementById("quiz-stage");
    els.bgCanvas = document.getElementById("quiz-bg-canvas");
    els.fxCanvas = document.getElementById("quiz-fx-canvas");
    els.bgCtx = els.bgCanvas ? els.bgCanvas.getContext("2d") : null;
    els.fxCtx = els.fxCanvas ? els.fxCanvas.getContext("2d") : null;

    els.progressBadge = document.getElementById("quiz-progress-badge");
    els.btnPrev = document.getElementById("btn-quiz-prev");
    els.btnAction = document.getElementById("btn-quiz-action");
    els.btnTimerToggle = document.getElementById("btn-quiz-timer-toggle");
    els.btnReplay = document.getElementById("btn-quiz-replay");
    els.btnList = document.getElementById("btn-quiz-list");
    els.btnToolbarImport = document.getElementById("btn-quiz-toolbar-import");
    els.btnSetup = document.getElementById("btn-quiz-setup");
    els.quizToast = document.getElementById("quiz-toast");

    // Stage views
    els.viewTitle = document.getElementById("quiz-view-title");
    els.titleHeading = document.getElementById("quiz-title-heading");
    els.titleCountBadge = document.getElementById("quiz-title-count-badge");
    els.titleTimerBadge = document.getElementById("quiz-title-timer-badge");
    els.btnStageStart = document.getElementById("btn-quiz-stage-start");

    els.viewPlay = document.getElementById("quiz-view-play");
    els.qNumBadge = document.getElementById("quiz-q-num-badge");
    els.qCatBadge = document.getElementById("quiz-q-cat-badge");
    els.timerBox = document.getElementById("quiz-timer-box");
    els.timerRing = document.getElementById("quiz-timer-ring");
    els.timerText = document.getElementById("quiz-timer-text");
    els.timerLabel = document.getElementById("quiz-timer-label");

    els.questionCard = document.getElementById("quiz-question-card");
    els.questionText = document.getElementById("quiz-question-text");
    els.statusBanner = document.getElementById("quiz-status-banner");

    els.choicesRow = document.getElementById("quiz-choices-row");
    els.cardMaru = document.getElementById("quiz-card-maru");
    els.cardBatu = document.getElementById("quiz-card-batu");
    els.maruBadge = document.getElementById("quiz-maru-badge");
    els.batuBadge = document.getElementById("quiz-batu-badge");

    els.answerStamp = document.getElementById("quiz-answer-stamp");
    els.stampSymbol = document.getElementById("quiz-stamp-symbol");
    els.stampLabel = document.getElementById("quiz-stamp-label");

    els.explainCard = document.getElementById("quiz-explain-card");
    els.explainHeading = document.getElementById("quiz-explain-heading");
    els.explainText = document.getElementById("quiz-explain-text");

    els.btnStageMain = document.getElementById("btn-quiz-stage-main");
    els.btnStageAnswer = document.getElementById("btn-quiz-stage-answer");

    els.viewFinale = document.getElementById("quiz-view-finale");
    els.finaleTitle = document.getElementById("quiz-finale-title");
    els.finaleSub = document.getElementById("quiz-finale-sub");
    els.btnFinaleList = document.getElementById("btn-quiz-finale-list");
    els.btnFinaleRestart = document.getElementById("btn-quiz-finale-restart");
    els.btnFinaleAmidakuji = document.getElementById("btn-quiz-finale-amidakuji");

    // Setup modal
    els.modalSetup = document.getElementById("modal-quiz-setup");
    els.btnCloseSetup = document.getElementById("btn-close-quiz-setup");
    els.btnCancelSetup = document.getElementById("btn-cancel-quiz-setup");
    els.btnApplySetup = document.getElementById("btn-apply-quiz-setup");
    els.btnResetProgress = document.getElementById("btn-quiz-reset-progress");
    els.inputTitle = document.getElementById("input-quiz-title");
    els.optTimer = document.getElementById("opt-quiz-timer");
    els.optAutostart = document.getElementById("opt-quiz-autostart");
    els.optDrumroll = document.getElementById("opt-quiz-drumroll");
    els.optCategory = document.getElementById("opt-quiz-category");
    els.tabEditorList = document.getElementById("tab-quiz-editor-list");
    els.tabEditorBulk = document.getElementById("tab-quiz-editor-bulk");
    els.setupCount = document.getElementById("quiz-setup-count");
    els.listPanel = document.getElementById("quiz-editor-list-panel");
    els.bulkPanel = document.getElementById("quiz-editor-bulk-panel");
    els.editorRows = document.getElementById("quiz-editor-rows");
    els.btnAddRow = document.getElementById("btn-quiz-add-row");
    els.inputBulk = document.getElementById("input-quiz-bulk");
    els.btnShuffle = document.getElementById("btn-quiz-shuffle");
    els.btnLoadSample = document.getElementById("btn-quiz-load-sample");
    els.btnImportExcel = document.getElementById("btn-quiz-import-excel");
    els.btnDownloadTemplate = document.getElementById("btn-quiz-download-template");
    els.inputExcelFile = document.getElementById("input-quiz-excel-file");
    els.excelDropzone = document.getElementById("quiz-excel-dropzone");
    els.importStatus = document.getElementById("quiz-import-status");

    // List modal
    els.modalList = document.getElementById("modal-quiz-list");
    els.btnCloseList = document.getElementById("btn-close-quiz-list");
    els.btnOkList = document.getElementById("btn-ok-quiz-list");
    els.listSummary = document.getElementById("quiz-list-summary");
    els.optListSpoiler = document.getElementById("opt-quiz-list-spoiler");
    els.listTbody = document.getElementById("quiz-list-tbody");
    els.btnCopyList = document.getElementById("btn-copy-quiz-list");
  }

  function isModalOpen() {
    var setupOpen = els.modalSetup && !els.modalSetup.classList.contains("hidden");
    var listOpen = els.modalList && !els.modalList.classList.contains("hidden");
    return setupOpen || listOpen;
  }

  function closeModals() {
    if (els.modalSetup) els.modalSetup.classList.add("hidden");
    if (els.modalList) els.modalList.classList.add("hidden");
  }

  function getCurrentQuestion() {
    if (!state.questions.length) return null;
    var idx = Math.max(0, Math.min(state.questions.length - 1, state.currentIndex));
    return state.questions[idx];
  }

  function stopDrumrollSound() {
    if (config.sound && typeof config.sound.stopQuizDrumroll === "function") {
      config.sound.stopQuizDrumroll();
    }
  }

  // --- Phase Transitions ---
  function goToTitle() {
    stopDrumrollSound();
    state.phase = "title";
    state.phaseTime = 0;
    state.timerPaused = false;
    state.confettiMode = "none";
    saveToStorage();
    renderUI();
  }

  function startQuestion(index, playSfx) {
    if (!state.questions.length) return;
    stopDrumrollSound();
    state.currentIndex = Math.max(0, Math.min(state.questions.length - 1, index));
    state.phase = "question";
    state.phaseTime = 0;
    state.timerPaused = false;
    state.thinkingRemaining = state.options.thinkingSeconds;
    state.lastTickWhole = Math.ceil(state.thinkingRemaining);
    state.confettiMode = "none";

    if (playSfx !== false && config.sound) {
      unlockSound();
      config.sound.playQuizQuestion();
    }

    if (state.options.autoStartTimer && state.options.thinkingSeconds > 0) {
      beginThinking(true);
      return;
    }

    saveToStorage();
    renderUI();
  }

  function beginThinking(skipSound) {
    if (state.options.thinkingSeconds <= 0) {
      triggerRevealFlow();
      return;
    }
    stopDrumrollSound();
    state.phase = "thinking";
    state.phaseTime = 0;
    state.timerPaused = false;
    if (state.thinkingRemaining <= 0 || state.thinkingRemaining > state.options.thinkingSeconds) {
      state.thinkingRemaining = state.options.thinkingSeconds;
    }
    state.lastTickWhole = Math.ceil(state.thinkingRemaining);
    if (!skipSound && config.sound) {
      unlockSound();
      config.sound.playQuizTick(state.lastTickWhole <= 3);
    }
    saveToStorage();
    renderUI();
  }

  function toggleThinkingPause() {
    if (state.phase === "question") {
      if (state.options.thinkingSeconds > 0) {
        beginThinking(false);
      }
      return;
    }
    if (state.phase !== "thinking") return;
    state.timerPaused = !state.timerPaused;
    renderUI();
  }

  function enterTimeUp() {
    stopDrumrollSound();
    state.phase = "timeup";
    state.phaseTime = 0;
    state.thinkingRemaining = 0;
    state.timerPaused = false;
    if (config.sound) {
      unlockSound();
      config.sound.playQuizTimeUp();
    }
    saveToStorage();
    renderUI();
  }

  function triggerRevealFlow() {
    if (state.options.useDrumroll) {
      enterDrumroll();
    } else {
      revealAnswer();
    }
  }

  function enterDrumroll() {
    stopDrumrollSound();
    state.phase = "drumroll";
    state.phaseTime = 0;
    state.timerPaused = false;
    if (config.sound) {
      unlockSound();
      config.sound.startQuizDrumroll(DRUMROLL_DURATION * 1000);
    }
    renderUI();
  }

  function revealAnswer() {
    stopDrumrollSound();
    var q = getCurrentQuestion();
    if (!q) return;
    var isMaru = q.answer === "〇";
    state.phase = "answer";
    state.phaseTime = 0;
    state.timerPaused = false;
    state.revealedMap[state.currentIndex] = true;
    state.confetti = createBurstConfetti((Date.now() & 0xffff) + state.currentIndex * 31, 130, 0.36);
    state.confettiStartTime = state.globalTime;
    state.confettiMode = "answer";
    state.confettiAnswerIsMaru = isMaru;

    if (config.sound) {
      unlockSound();
      config.sound.playQuizReveal(isMaru);
    }
    saveToStorage();
    renderUI();
  }

  function enterFinale() {
    stopDrumrollSound();
    state.phase = "finale";
    state.phaseTime = 0;
    state.timerPaused = false;
    state.confetti = createBurstConfetti((Date.now() & 0xffff) + 999, 175, 0.14);
    state.confettiStartTime = state.globalTime + 0.42;
    state.confettiMode = "finale";

    if (config.sound) {
      unlockSound();
      config.sound.playKusudama(true);
    }
    saveToStorage();
    renderUI();
  }

  function goNext() {
    if (state.phase === "title") {
      startQuestion(0, true);
      return;
    }
    if (state.phase === "finale") return;
    if (state.currentIndex + 1 < state.questions.length) {
      startQuestion(state.currentIndex + 1, true);
    } else {
      enterFinale();
    }
  }

  function goPrev() {
    if (state.phase === "title") return;
    if (state.phase === "finale") {
      startQuestion(state.questions.length - 1, true);
      return;
    }
    if (state.currentIndex > 0) {
      startQuestion(state.currentIndex - 1, true);
    } else {
      goToTitle();
    }
  }

  function handlePrimaryAction() {
    unlockSound();
    if (state.phase === "title") {
      startQuestion(0, true);
    } else if (state.phase === "question") {
      if (state.options.thinkingSeconds > 0) {
        beginThinking(false);
      } else {
        triggerRevealFlow();
      }
    } else if (state.phase === "thinking") {
      enterTimeUp();
    } else if (state.phase === "timeup") {
      triggerRevealFlow();
    } else if (state.phase === "drumroll") {
      revealAnswer();
    } else if (state.phase === "answer") {
      goNext();
    } else if (state.phase === "finale") {
      startQuestion(0, true);
    }
  }

  // --- UI Synchronization ---
  function getActionLabel() {
    var hasTimer = state.options.thinkingSeconds > 0;
    if (state.phase === "title") return "▶ クイズスタート (Space)";
    if (state.phase === "question") {
      return hasTimer ? "⏱ タイマー開始 (Space)" : "🎉 正解を発表！ (Space)";
    }
    if (state.phase === "thinking") return "🛑 回答締切 (Space)";
    if (state.phase === "timeup") return "🎉 正解を発表！ (Space)";
    if (state.phase === "drumroll") return "⚡ 今すぐ正解！ (Space)";
    if (state.phase === "answer") {
      return (state.currentIndex + 1 < state.questions.length)
        ? "▶ 次の問題へ (Space)"
        : "🎊 エンディングへ (Space)";
    }
    return "↺ 最初からもう一度";
  }

  function renderTimerUI() {
    if (!els.timerBox) return;
    var total = state.options.thinkingSeconds;
    if (total <= 0) {
      els.timerBox.classList.add("hidden");
      return;
    }
    els.timerBox.classList.remove("hidden");
    var rem = state.phase === "question" ? total : Math.max(0, state.thinkingRemaining);
    var displaySec = state.phase === "timeup" ? 0 : Math.ceil(rem);
    var ratio = total > 0 ? Math.max(0, Math.min(1, rem / total)) : 0;

    if (els.timerText) {
      els.timerText.textContent = String(displaySec);
    }
    if (els.timerRing) {
      els.timerRing.style.strokeDasharray = String(TIMER_CIRCUMFERENCE);
      els.timerRing.style.strokeDashoffset = String(TIMER_CIRCUMFERENCE * (1 - ratio));
    }

    var isUrgent = state.phase === "thinking" && displaySec <= 3 && displaySec > 0;
    var isTimeUp = state.phase === "timeup" || (state.phase === "thinking" && displaySec === 0);
    els.timerBox.classList.toggle("is-urgent", isUrgent);
    els.timerBox.classList.toggle("is-timeup", isTimeUp);
    els.timerBox.classList.toggle("is-paused", state.phase === "thinking" && state.timerPaused);
  }

  function renderUI() {
    if (!initialized || !els.stage) return;
    var totalQ = state.questions.length;
    var q = getCurrentQuestion();

    // Header badge & toolbar buttons
    if (els.progressBadge) {
      if (state.phase === "title") {
        els.progressBadge.textContent = "待機中・全 " + totalQ + " 問";
      } else if (state.phase === "finale") {
        els.progressBadge.textContent = "全 " + totalQ + " 問 終了！";
      } else {
        els.progressBadge.textContent = "第 " + (state.currentIndex + 1) + " / " + totalQ + " 問";
      }
    }

    var actionText = getActionLabel();
    if (els.btnAction) els.btnAction.textContent = actionText;
    if (els.btnStageMain) els.btnStageMain.textContent = actionText;

    if (els.btnPrev) els.btnPrev.disabled = state.phase === "title";
    if (els.btnReplay) els.btnReplay.disabled = state.phase === "title" || state.phase === "finale";

    if (els.btnTimerToggle) {
      var canToggleTimer = (state.phase === "question" || state.phase === "thinking") && state.options.thinkingSeconds > 0;
      els.btnTimerToggle.disabled = !canToggleTimer;
      if (state.phase === "thinking") {
        els.btnTimerToggle.textContent = state.timerPaused ? "▶ 再開 (T)" : "⏸ 一時停止 (T)";
        els.btnTimerToggle.classList.toggle("is-active", !state.timerPaused);
      } else {
        els.btnTimerToggle.textContent = "⏱ タイマー (T)";
        els.btnTimerToggle.classList.remove("is-active");
      }
    }

    // Views
    if (els.viewTitle) els.viewTitle.classList.toggle("hidden", state.phase !== "title");
    if (els.viewFinale) els.viewFinale.classList.toggle("hidden", state.phase !== "finale");
    var isPlay = state.phase !== "title" && state.phase !== "finale";
    if (els.viewPlay) els.viewPlay.classList.toggle("hidden", !isPlay);

    // Title view
    if (els.titleHeading) els.titleHeading.textContent = state.title;
    if (els.titleCountBadge) els.titleCountBadge.textContent = "全 " + totalQ + " 問";
    if (els.titleTimerBadge) {
      els.titleTimerBadge.textContent = state.options.thinkingSeconds > 0
        ? "シンキング " + state.options.thinkingSeconds + "秒"
        : "タイマーなし";
    }

    // Finale view
    if (els.finaleTitle) els.finaleTitle.textContent = "全 " + totalQ + " 問 クイズ大会終了！";
    if (els.finaleSub) els.finaleSub.textContent = state.title + " — ご参加ありがとうございました！";

    // Play view
    if (isPlay && q) {
      if (els.qNumBadge) {
        els.qNumBadge.textContent = "第 " + (state.currentIndex + 1) + " 問 / 全 " + totalQ + " 問";
      }
      if (els.qCatBadge) {
        var showCat = state.options.showCategory && !!q.category;
        els.qCatBadge.classList.toggle("hidden", !showCat);
        if (showCat) els.qCatBadge.textContent = q.category;
      }
      if (els.questionText) {
        els.questionText.textContent = q.question;
        var len = q.question.length;
        els.questionText.classList.toggle("is-long", len >= 42 && len < 68);
        els.questionText.classList.toggle("is-xlong", len >= 68);
      }

      renderTimerUI();

      // Status banner
      if (els.statusBanner) {
        var bannerMsg = "";
        var bannerKind = "";
        if (state.phase === "timeup") {
          bannerMsg = "⌛ タイムアップ！回答締切！";
          bannerKind = "is-timeup";
        } else if (state.phase === "drumroll") {
          bannerMsg = "🥁 運命の正解発表…！";
          bannerKind = "is-drumroll";
        } else if (state.phase === "thinking" && state.timerPaused) {
          bannerMsg = "⏸ タイマー一時停止中";
          bannerKind = "is-paused";
        }
        els.statusBanner.textContent = bannerMsg;
        els.statusBanner.className = "quiz-status-banner" + (bannerMsg ? " " + bannerKind : " hidden");
      }

      var isAnswer = state.phase === "answer";
      var isMaru = q.answer === "〇";
      var isDrumroll = state.phase === "drumroll";

      if (els.cardMaru && els.cardBatu) {
        els.cardMaru.classList.remove("is-winner", "is-dimmed", "is-drum-hi");
        els.cardBatu.classList.remove("is-winner", "is-dimmed", "is-drum-hi");

        if (isAnswer) {
          if (isMaru) {
            els.cardMaru.classList.add("is-winner");
            els.cardBatu.classList.add("is-dimmed");
          } else {
            els.cardBatu.classList.add("is-winner");
            els.cardMaru.classList.add("is-dimmed");
          }
        } else if (isDrumroll) {
          var step = Math.floor(state.phaseTime / 0.11) % 2;
          if (step === 0) els.cardMaru.classList.add("is-drum-hi");
          else els.cardBatu.classList.add("is-drum-hi");
        }
      }

      if (els.maruBadge) {
        els.maruBadge.textContent = isAnswer && isMaru ? "正解！" : "";
        els.maruBadge.classList.toggle("hidden", !(isAnswer && isMaru));
      }
      if (els.batuBadge) {
        els.batuBadge.textContent = isAnswer && !isMaru ? "正解！" : "";
        els.batuBadge.classList.toggle("hidden", !(isAnswer && !isMaru));
      }

      if (els.answerStamp) {
        els.answerStamp.classList.toggle("hidden", !isAnswer);
        els.answerStamp.classList.toggle("is-maru", isAnswer && isMaru);
        els.answerStamp.classList.toggle("is-batu", isAnswer && !isMaru);
        if (els.stampSymbol) els.stampSymbol.textContent = isMaru ? "〇" : "×";
        if (els.stampLabel) els.stampLabel.textContent = isMaru ? "正解は 〇！" : "正解は ×！";
      }

      if (els.explainCard) {
        els.explainCard.classList.toggle("hidden", !isAnswer);
        if (isAnswer) {
          if (els.explainHeading) {
            els.explainHeading.textContent = isMaru ? "⭕ 正解は「〇（マル）」！" : "❌ 正解は「×（バツ）」！";
          }
          if (els.explainText) {
            els.explainText.textContent = q.explanation || "解説はありません。";
          }
        }
      }

      if (els.btnStageAnswer) {
        var showQuickAnswer = state.phase === "question" || state.phase === "thinking";
        els.btnStageAnswer.classList.toggle("hidden", !showQuickAnswer);
      }
    }
  }

  // --- Canvas Rendering ---
  function getNobilTargetPose() {
    if (state.phase === "title" || state.phase === "question") {
      return { phase: "intro", onSlide: false };
    }
    if (state.phase === "thinking") {
      var rem = Math.ceil(state.thinkingRemaining);
      if (rem <= 3 && !state.timerPaused) {
        return { phase: "slowmo", onSlide: false };
      }
      return { phase: state.timerPaused ? "intro" : "chase", onSlide: false };
    }
    if (state.phase === "timeup") {
      return { phase: "chase", onSlide: true };
    }
    if (state.phase === "drumroll") {
      return { phase: "sprint", onSlide: false };
    }
    if (state.phase === "answer" || state.phase === "finale") {
      return { phase: "goal", onSlide: false };
    }
    return { phase: "intro", onSlide: false };
  }

  function renderCanvases() {
    var bgCtx = els.bgCtx;
    var fxCtx = els.fxCtx;
    if (!bgCtx || !fxCtx) return;

    var MR = window.MatsuriRenderer;
    bgCtx.clearRect(0, 0, W, H);
    fxCtx.clearRect(0, 0, W, H);

    if (MR && MR.drawBackground) {
      MR.drawBackground(bgCtx, W, H, state.globalTime);
    }

    // Subtle Washi stage frame matching amidakuji
    if (MR && MR.roundRectPath) {
      bgCtx.save();
      bgCtx.fillStyle = "rgba(255, 253, 248, 0.72)";
      bgCtx.strokeStyle = "#e3b458";
      bgCtx.lineWidth = 3;
      MR.roundRectPath(bgCtx, 36, 56, W - 72, H - 76, 22);
      bgCtx.fill();
      bgCtx.stroke();
      bgCtx.restore();
    }

    // Phase-specific ambient effects on background canvas
    if (state.phase === "answer") {
      var q = getCurrentQuestion();
      var isMaru = q && q.answer === "〇";
      bgCtx.save();
      bgCtx.translate(W / 2, H * 0.52);
      bgCtx.rotate(state.globalTime * 0.25);
      var rayCount = 14;
      for (var r = 0; r < rayCount; r++) {
        bgCtx.rotate((Math.PI * 2) / rayCount);
        bgCtx.fillStyle = isMaru ? "rgba(217, 43, 43, 0.085)" : "rgba(37, 99, 235, 0.085)";
        bgCtx.beginPath();
        bgCtx.moveTo(0, 0);
        bgCtx.lineTo(-42, -780);
        bgCtx.lineTo(42, -780);
        bgCtx.closePath();
        bgCtx.fill();
      }
      bgCtx.restore();
    } else if (state.phase === "drumroll") {
      if (MR && MR.drawSpeedLines) {
        MR.drawSpeedLines(bgCtx, W, H, state.globalTime, "#d97706");
      }
      var dGrad = bgCtx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.65);
      dGrad.addColorStop(0, "rgba(0,0,0,0)");
      dGrad.addColorStop(1, "rgba(45, 10, 10, 0.34)");
      bgCtx.fillStyle = dGrad;
      bgCtx.fillRect(0, 0, W, H);
    } else if (state.phase === "thinking" && Math.ceil(state.thinkingRemaining) <= 3 && !state.timerPaused) {
      var pulse = 0.5 + 0.5 * Math.sin(state.globalTime * 11);
      var tGrad = bgCtx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.68);
      tGrad.addColorStop(0, "rgba(0,0,0,0)");
      tGrad.addColorStop(1, "rgba(185, 28, 28, " + (0.22 + pulse * 0.16) + ")");
      bgCtx.fillStyle = tGrad;
      bgCtx.fillRect(0, 0, W, H);
    }

    // Nobilkun Mascot at bottom-left
    if (window.NobilkunAnim && state.nobilAnim) {
      var isBig = state.phase === "title" || state.phase === "finale";
      var nobilSize = isBig ? 94 : 74;
      var nobilX = isBig ? 124 : 102;
      var nobilY = isBig ? 606 : 622;
      window.NobilkunAnim.draw(bgCtx, nobilX, nobilY, {
        size: nobilSize,
        pattern: state.nobilAnim.activePattern,
        prevPattern: state.nobilAnim.prevPattern,
        patternBlend: window.NobilkunAnim.getBlendedFactor(state.nobilAnim.patternBlend),
        time: state.globalTime,
        dirX: state.nobilAnim.smoothDirX,
        dirY: state.nobilAnim.smoothDirY,
        glowColor: state.phase === "answer" || state.phase === "finale"
          ? "rgba(255, 200, 80, 0.55)"
          : "rgba(255, 215, 120, 0.25)"
      });
    }

    // Foreground FX Canvas: Confetti & Finale Kusudama
    if (state.phase === "finale") {
      drawFinaleKusudama(fxCtx, W, H, state.phaseTime);
    }

    if (state.confettiMode !== "none" && state.confetti.length > 0) {
      var confElapsed = state.globalTime - state.confettiStartTime;
      if (confElapsed > 0 && confElapsed < 5.5) {
        var colors = state.confettiMode === "finale"
          ? ["#ffd447", "#ef4444", "#ffffff", "#fb923c", "#fde047"]
          : state.confettiAnswerIsMaru
          ? ["#ef4444", "#f59e0b", "#ffffff", "#fde047", "#fb7185"]
          : ["#2563eb", "#60a5fa", "#ffffff", "#f59e0b", "#fde047"];

        for (var c = 0; c < state.confetti.length; c++) {
          var p = state.confetti[c];
          var px = p.ox + p.vx * confElapsed + Math.sin(confElapsed * p.freq + p.phase) * 18;
          var py = p.oy + p.vy * confElapsed + 0.5 * 360 * confElapsed * confElapsed;
          if (py > H + 40) continue;

          fxCtx.save();
          fxCtx.translate(px, py);
          fxCtx.rotate(p.rot + confElapsed * p.vRot);
          fxCtx.scale(Math.cos(confElapsed * 5 + p.phase), 1);
          fxCtx.fillStyle = colors[c % colors.length];
          fxCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          fxCtx.restore();
        }
      }
    }
  }

  function drawFinaleKusudama(ctx, w, h, elapsed) {
    var MR = window.MatsuriRenderer;
    var easeBack = MR && MR.easeOutBack ? MR.easeOutBack : function (t) { return t; };
    var clamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };

    var dropP = clamp01(elapsed / 0.42);
    var crackP = clamp01((elapsed - 0.40) / 0.55);
    var preShake = (elapsed > 0.30 && elapsed < 0.50)
      ? Math.sin(elapsed * 55) * 0.08 * (1 - clamp01((elapsed - 0.30) / 0.20))
      : 0;

    var cx = w * 0.5;
    var radius = 58;
    var cy = 34 + easeBack(dropP) * 68;
    var splitAngle = easeBack(crackP) * 0.85;
    var hingeOffset = easeBack(crackP) * 14;

    if (crackP > 0) {
      ctx.save();
      ctx.translate(cx, cy + 12);
      ctx.rotate(state.globalTime * 0.45);
      for (var i = 0; i < 16; i++) {
        ctx.rotate((Math.PI * 2) / 16);
        ctx.fillStyle = "rgba(255, 212, 71, 0.24)";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-24, -520);
        ctx.lineTo(24, -520);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.strokeStyle = "#d9a020";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, cy - radius + 8);
    ctx.stroke();

    for (var side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.translate(cx + side * hingeOffset, cy - radius);
      ctx.rotate(-side * splitAngle + preShake);
      ctx.translate(0, radius);

      ctx.beginPath();
      if (side === -1) {
        ctx.arc(0, 0, radius, Math.PI * 0.5, Math.PI * 1.5);
      } else {
        ctx.arc(0, 0, radius, -Math.PI * 0.5, Math.PI * 0.5);
      }
      ctx.closePath();

      var grad = ctx.createRadialGradient(-12, -14, 5, 0, 0, radius);
      grad.addColorStop(0, "#ffe680");
      grad.addColorStop(1, "#d48806");
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.strokeStyle = "#d92b2b";
      ctx.lineWidth = 5;
      ctx.beginPath();
      if (side === -1) {
        ctx.arc(0, 0, radius * 0.65, Math.PI * 0.6, Math.PI * 1.4);
      } else {
        ctx.arc(0, 0, radius * 0.65, -Math.PI * 0.4, Math.PI * 0.4);
      }
      ctx.stroke();

      ctx.restore();
    }
  }

  // --- Animation Loop ---
  function tick(ts) {
    if (!state.active) {
      state.rafId = null;
      return;
    }
    if (state.lastRaf == null) state.lastRaf = ts;
    var dt = Math.min(0.05, (ts - state.lastRaf) / 1000);
    state.lastRaf = ts;
    state.globalTime += dt;
    state.phaseTime += dt;

    if (state.phase === "thinking" && !state.timerPaused) {
      state.thinkingRemaining = Math.max(0, state.thinkingRemaining - dt);
      var whole = Math.ceil(state.thinkingRemaining);
      if (whole !== state.lastTickWhole && whole > 0) {
        state.lastTickWhole = whole;
        if (config.sound) {
          config.sound.playQuizTick(whole <= 3);
        }
      }
      renderTimerUI();
      if (state.thinkingRemaining <= 0) {
        enterTimeUp();
      }
    } else if (state.phase === "drumroll") {
      // Alternate card highlights rapidly during drumroll
      if (els.cardMaru && els.cardBatu) {
        var step = Math.floor(state.phaseTime / 0.11) % 2;
        els.cardMaru.classList.toggle("is-drum-hi", step === 0);
        els.cardBatu.classList.toggle("is-drum-hi", step !== 0);
      }
      if (state.phaseTime >= DRUMROLL_DURATION) {
        revealAnswer();
      }
    }

    if (window.NobilkunAnim && state.nobilAnim) {
      var pose = getNobilTargetPose();
      window.NobilkunAnim.updateAnimState(state.nobilAnim, dt, pose.phase, pose.onSlide, 0, 1, false);
    }

    renderCanvases();
    state.rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (state.rafId != null) return;
    state.lastRaf = null;
    state.rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (state.rafId != null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.lastRaf = null;
  }

  // --- Setup Modal & Editor ---
  function questionsToBulkText(list) {
    var lines = [];
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      var cols = [
        normalizeAnswer(q.answer),
        String(q.question || "").replace(/\r?\n/g, " ").trim()
      ];
      var exp = String(q.explanation || "").replace(/\r?\n/g, " ").trim();
      var cat = String(q.category || "").replace(/\r?\n/g, " ").trim();
      if (exp || cat) cols.push(exp);
      if (cat) cols.push(cat);
      lines.push(cols.join(" | "));
    }
    return lines.join("\n");
  }

  function bulkTextToQuestions(text) {
    var lines = String(text || "").split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var parts = line.split("|");
      var ans = "〇";
      var qText = "";
      var exp = "";
      var cat = "";

      if (parts.length >= 2) {
        ans = normalizeAnswer(parts[0]);
        qText = (parts[1] || "").trim();
        exp = (parts[2] || "").trim();
        cat = (parts[3] || "").trim();
      } else {
        qText = line;
      }

      if (!qText) continue;
      out.push({
        answer: ans,
        category: cat,
        question: qText,
        explanation: exp
      });
    }
    return out;
  }

  function updateSetupCount() {
    if (!els.setupCount) return;
    var count = state.editorMode === "bulk"
      ? bulkTextToQuestions(els.inputBulk ? els.inputBulk.value : "").length
      : state.draftQuestions.length;
    els.setupCount.textContent = count + "問";
  }

  function renderEditorRows() {
    if (!els.editorRows) return;
    els.editorRows.innerHTML = "";

    for (var i = 0; i < state.draftQuestions.length; i++) {
      (function (idx) {
        var q = state.draftQuestions[idx];
        var row = document.createElement("div");
        row.className = "quiz-editor-row";

        var head = document.createElement("div");
        head.className = "quiz-editor-row-head";

        var num = document.createElement("span");
        num.className = "quiz-editor-num";
        num.textContent = "Q" + (idx + 1);

        var ansBtn = document.createElement("button");
        ansBtn.type = "button";
        ansBtn.className = "quiz-ans-toggle " + (q.answer === "〇" ? "is-maru" : "is-batu");
        ansBtn.textContent = q.answer === "〇" ? "〇 マル" : "× バツ";
        ansBtn.addEventListener("click", function () {
          q.answer = q.answer === "〇" ? "×" : "〇";
          ansBtn.className = "quiz-ans-toggle " + (q.answer === "〇" ? "is-maru" : "is-batu");
          ansBtn.textContent = q.answer === "〇" ? "〇 マル" : "× バツ";
        });

        var catInput = document.createElement("input");
        catInput.type = "text";
        catInput.className = "quiz-editor-cat";
        catInput.placeholder = "ジャンル（例: 雑学）";
        catInput.value = q.category || "";
        catInput.addEventListener("input", function () {
          q.category = catInput.value;
        });

        var tools = document.createElement("div");
        tools.className = "quiz-editor-row-tools";

        var btnUp = document.createElement("button");
        btnUp.type = "button";
        btnUp.className = "btn btn-sm";
        btnUp.textContent = "↑";
        btnUp.title = "上へ移動";
        btnUp.disabled = idx === 0;
        btnUp.addEventListener("click", function () {
          if (idx <= 0) return;
          var tmp = state.draftQuestions[idx - 1];
          state.draftQuestions[idx - 1] = state.draftQuestions[idx];
          state.draftQuestions[idx] = tmp;
          renderEditorRows();
        });

        var btnDown = document.createElement("button");
        btnDown.type = "button";
        btnDown.className = "btn btn-sm";
        btnDown.textContent = "↓";
        btnDown.title = "下へ移動";
        btnDown.disabled = idx >= state.draftQuestions.length - 1;
        btnDown.addEventListener("click", function () {
          if (idx >= state.draftQuestions.length - 1) return;
          var tmp = state.draftQuestions[idx + 1];
          state.draftQuestions[idx + 1] = state.draftQuestions[idx];
          state.draftQuestions[idx] = tmp;
          renderEditorRows();
        });

        var btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "btn btn-sm btn-danger";
        btnDel.textContent = "削除";
        btnDel.disabled = state.draftQuestions.length <= 1;
        btnDel.addEventListener("click", function () {
          if (state.draftQuestions.length <= 1) return;
          state.draftQuestions.splice(idx, 1);
          renderEditorRows();
          updateSetupCount();
        });

        tools.appendChild(btnUp);
        tools.appendChild(btnDown);
        tools.appendChild(btnDel);

        head.appendChild(num);
        head.appendChild(ansBtn);
        head.appendChild(catInput);
        head.appendChild(tools);

        var fields = document.createElement("div");
        fields.className = "quiz-editor-fields";

        var qInput = document.createElement("input");
        qInput.type = "text";
        qInput.className = "quiz-editor-q";
        qInput.placeholder = "問題文を入力…";
        qInput.value = q.question || "";
        qInput.addEventListener("input", function () {
          q.question = qInput.value;
        });

        var expInput = document.createElement("input");
        expInput.type = "text";
        expInput.className = "quiz-editor-exp";
        expInput.placeholder = "解説（任意）";
        expInput.value = q.explanation || "";
        expInput.addEventListener("input", function () {
          q.explanation = expInput.value;
        });

        fields.appendChild(qInput);
        fields.appendChild(expInput);

        row.appendChild(head);
        row.appendChild(fields);
        els.editorRows.appendChild(row);
      })(i);
    }
    updateSetupCount();
  }

  function setEditorMode(mode) {
    if (mode === state.editorMode) return;
    if (mode === "bulk") {
      if (els.inputBulk) {
        els.inputBulk.value = questionsToBulkText(state.draftQuestions);
      }
    } else {
      var parsed = bulkTextToQuestions(els.inputBulk ? els.inputBulk.value : "");
      if (parsed.length > 0) {
        state.draftQuestions = parsed;
      }
      renderEditorRows();
    }
    state.editorMode = mode;
    if (els.tabEditorList) els.tabEditorList.classList.toggle("is-active", mode === "list");
    if (els.tabEditorBulk) els.tabEditorBulk.classList.toggle("is-active", mode === "bulk");
    if (els.listPanel) els.listPanel.classList.toggle("hidden", mode !== "list");
    if (els.bulkPanel) els.bulkPanel.classList.toggle("hidden", mode !== "bulk");
    updateSetupCount();
  }

  function openSetupModal() {
    closeModals();
    state.draftQuestions = cloneQuestions(state.questions);
    state.editorMode = "list";
    if (els.inputTitle) els.inputTitle.value = state.title;
    if (els.optTimer) els.optTimer.value = String(state.options.thinkingSeconds);
    if (els.optAutostart) els.optAutostart.checked = !!state.options.autoStartTimer;
    if (els.optDrumroll) els.optDrumroll.checked = !!state.options.useDrumroll;
    if (els.optCategory) els.optCategory.checked = !!state.options.showCategory;

    if (els.tabEditorList) els.tabEditorList.classList.add("is-active");
    if (els.tabEditorBulk) els.tabEditorBulk.classList.remove("is-active");
    if (els.listPanel) els.listPanel.classList.remove("hidden");
    if (els.bulkPanel) els.bulkPanel.classList.add("hidden");
    if (els.inputBulk) els.inputBulk.value = questionsToBulkText(state.draftQuestions);
    setImportStatus("", false);

    renderEditorRows();
    if (els.modalSetup) els.modalSetup.classList.remove("hidden");
  }

  function applySetupModal() {
    var nextQuestions = state.editorMode === "bulk"
      ? bulkTextToQuestions(els.inputBulk ? els.inputBulk.value : "")
      : cloneQuestions(state.draftQuestions).filter(function (q) { return q.question.length > 0; });

    if (!nextQuestions.length) {
      alert("問題を1問以上入力してください。");
      return;
    }

    var nextTitle = (els.inputTitle ? els.inputTitle.value.trim() : "") || DEFAULT_OPTIONS.title;
    var nextTimer = Number(els.optTimer ? els.optTimer.value : 10);
    if (isNaN(nextTimer) || nextTimer < 0) nextTimer = 10;

    state.title = nextTitle;
    state.questions = nextQuestions;
    state.options = {
      title: nextTitle,
      thinkingSeconds: nextTimer,
      autoStartTimer: !!(els.optAutostart && els.optAutostart.checked),
      useDrumroll: !!(els.optDrumroll && els.optDrumroll.checked),
      showCategory: !!(els.optCategory && els.optCategory.checked)
    };

    if (state.currentIndex >= state.questions.length) {
      state.currentIndex = 0;
      state.phase = "title";
    }
    state.thinkingRemaining = state.options.thinkingSeconds;
    closeModals();
    saveToStorage();
    renderUI();
  }

  function setImportStatus(msg, isError) {
    if (!els.importStatus) return;
    if (!msg) {
      els.importStatus.textContent = "";
      els.importStatus.className = "quiz-import-status hidden";
      return;
    }
    els.importStatus.textContent = msg;
    els.importStatus.className = "quiz-import-status " + (isError ? "is-err" : "is-ok");
  }

  function showToast(msg) {
    if (!els.quizToast) return;
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    els.quizToast.textContent = msg;
    els.quizToast.classList.remove("hidden");
    state.toastTimer = setTimeout(function () {
      if (els.quizToast) els.quizToast.classList.add("hidden");
      state.toastTimer = null;
    }, 4200);
  }

  function triggerExcelPicker(mode) {
    state.excelImportMode = mode === "apply" ? "apply" : "draft";
    if (els.inputExcelFile) {
      els.inputExcelFile.value = "";
      els.inputExcelFile.click();
    }
  }

  function handleExcelFileSelected(file, mode) {
    if (!file || !window.QuizExcel) return;
    var effectiveMode = mode === "apply" ? "apply" : "draft";
    window.QuizExcel.parseFile(file).then(function (res) {
      var imported = cloneQuestions(res.questions);
      if (!imported.length) {
        throw new Error("読み込める問題がありませんでした。");
      }
      var skipNote = res.skippedRows > 0 ? ("（空行 " + res.skippedRows + "行を除外）") : "";
      if (effectiveMode === "apply") {
        stopDrumrollSound();
        state.questions = imported;
        state.currentIndex = 0;
        state.revealedMap = {};
        state.phase = "title";
        state.phaseTime = 0;
        state.timerPaused = false;
        state.confettiMode = "none";
        state.thinkingRemaining = state.options.thinkingSeconds;
        saveToStorage();
        renderUI();
        showToast("✔ 「" + file.name + "」（" + res.sheetName + "）から " + imported.length + "問を読み込みました！" + skipNote);
      } else {
        state.draftQuestions = imported;
        if (els.inputBulk) els.inputBulk.value = questionsToBulkText(imported);
        renderEditorRows();
        updateSetupCount();
        setImportStatus("✔ 「" + file.name + "」（" + res.sheetName + "）から " + imported.length + "問を読み込みました" + skipNote + "。「この内容で保存する」で反映されます。", false);
      }
    }).catch(function (err) {
      var msg = (err && err.message) ? err.message : "Excelファイルの読み込みに失敗しました。";
      if (effectiveMode === "apply") {
        alert(msg);
      } else {
        setImportStatus("✖ " + msg, true);
      }
    });
  }

  // --- Question List Modal ---
  function renderListModalRows() {
    if (!els.listTbody) return;
    var showSpoilers = !!(els.optListSpoiler && els.optListSpoiler.checked);
    var revealedCount = 0;
    for (var k = 0; k < state.questions.length; k++) {
      if (state.revealedMap[k]) revealedCount += 1;
    }
    if (els.listSummary) {
      els.listSummary.textContent = "公開済み " + revealedCount + "問 / 全" + state.questions.length + "問";
    }

    els.listTbody.innerHTML = "";
    for (var i = 0; i < state.questions.length; i++) {
      (function (idx) {
        var q = state.questions[idx];
        var isRevealed = !!state.revealedMap[idx];
        var isCurrent = state.phase !== "title" && state.phase !== "finale" && state.currentIndex === idx;

        var tr = document.createElement("tr");
        if (isCurrent) tr.className = "is-current-row";

        var tdNum = document.createElement("td");
        tdNum.textContent = "Q" + (idx + 1);

        var tdStatus = document.createElement("td");
        var badge = document.createElement("span");
        badge.className = isCurrent
          ? "quiz-list-status is-current"
          : isRevealed
          ? "quiz-list-status is-done"
          : "quiz-list-status";
        badge.textContent = isCurrent ? "進行中" : isRevealed ? "公開済" : "未公開";
        tdStatus.appendChild(badge);

        var tdQ = document.createElement("td");
        tdQ.textContent = q.question;

        var tdAns = document.createElement("td");
        if (isRevealed || showSpoilers) {
          var ansPill = document.createElement("span");
          ansPill.className = "quiz-list-ans " + (q.answer === "〇" ? "is-maru" : "is-batu");
          ansPill.textContent = q.answer;
          tdAns.appendChild(ansPill);
        } else {
          var hiddenPill = document.createElement("span");
          hiddenPill.className = "quiz-list-ans is-hidden";
          hiddenPill.textContent = "？";
          tdAns.appendChild(hiddenPill);
        }

        var tdOp = document.createElement("td");
        var btnJump = document.createElement("button");
        btnJump.type = "button";
        btnJump.className = "btn btn-sm";
        btnJump.textContent = "この問題へ";
        btnJump.addEventListener("click", function () {
          closeModals();
          startQuestion(idx, true);
        });
        tdOp.appendChild(btnJump);

        tr.appendChild(tdNum);
        tr.appendChild(tdStatus);
        tr.appendChild(tdQ);
        tr.appendChild(tdAns);
        tr.appendChild(tdOp);
        els.listTbody.appendChild(tr);
      })(i);
    }
  }

  function openListModal() {
    closeModals();
    if (els.optListSpoiler) els.optListSpoiler.checked = false;
    renderListModalRows();
    if (els.modalList) els.modalList.classList.remove("hidden");
  }

  function formatQuestionsPlainText() {
    var lines = ["【" + state.title + "】"];
    for (var i = 0; i < state.questions.length; i++) {
      var q = state.questions[i];
      var catPrefix = q.category ? ("[" + q.category + "] ") : "";
      lines.push("Q" + (i + 1) + ". " + catPrefix + q.question);
      lines.push("  答え: " + q.answer + (q.explanation ? ("（" + q.explanation + "）") : ""));
    }
    return lines.join("\n");
  }

  // --- Event Binding ---
  function bindEvents() {
    if (els.btnAction) {
      els.btnAction.addEventListener("click", function () {
        blurActiveButton();
        handlePrimaryAction();
      });
    }
    if (els.btnStageMain) {
      els.btnStageMain.addEventListener("click", function () {
        blurActiveButton();
        handlePrimaryAction();
      });
    }
    if (els.btnStageStart) {
      els.btnStageStart.addEventListener("click", function () {
        blurActiveButton();
        handlePrimaryAction();
      });
    }
    if (els.btnStageAnswer) {
      els.btnStageAnswer.addEventListener("click", function () {
        blurActiveButton();
        if (state.phase === "question" || state.phase === "thinking") {
          unlockSound();
          triggerRevealFlow();
        }
      });
    }
    if (els.btnPrev) {
      els.btnPrev.addEventListener("click", function () {
        blurActiveButton();
        goPrev();
      });
    }
    if (els.btnTimerToggle) {
      els.btnTimerToggle.addEventListener("click", function () {
        blurActiveButton();
        toggleThinkingPause();
      });
    }
    if (els.btnReplay) {
      els.btnReplay.addEventListener("click", function () {
        blurActiveButton();
        if (state.phase !== "title" && state.phase !== "finale") {
          startQuestion(state.currentIndex, true);
        }
      });
    }
    if (els.btnList) {
      els.btnList.addEventListener("click", function () {
        blurActiveButton();
        openListModal();
      });
    }
    if (els.btnToolbarImport) {
      els.btnToolbarImport.addEventListener("click", function () {
        blurActiveButton();
        triggerExcelPicker("apply");
      });
    }
    if (els.btnSetup) {
      els.btnSetup.addEventListener("click", function () {
        blurActiveButton();
        openSetupModal();
      });
    }

    // Finale buttons
    if (els.btnFinaleList) {
      els.btnFinaleList.addEventListener("click", function () {
        blurActiveButton();
        openListModal();
        if (els.optListSpoiler) {
          els.optListSpoiler.checked = true;
          renderListModalRows();
        }
      });
    }
    if (els.btnFinaleRestart) {
      els.btnFinaleRestart.addEventListener("click", function () {
        blurActiveButton();
        state.revealedMap = {};
        startQuestion(0, true);
      });
    }
    if (els.btnFinaleAmidakuji) {
      els.btnFinaleAmidakuji.addEventListener("click", function () {
        blurActiveButton();
        if (typeof config.onSwitchToAmidakuji === "function") {
          config.onSwitchToAmidakuji();
        }
      });
    }

    // Setup Modal handlers
    if (els.btnCloseSetup) els.btnCloseSetup.addEventListener("click", closeModals);
    if (els.btnCancelSetup) els.btnCancelSetup.addEventListener("click", closeModals);
    if (els.btnApplySetup) els.btnApplySetup.addEventListener("click", applySetupModal);
    if (els.tabEditorList) {
      els.tabEditorList.addEventListener("click", function () { setEditorMode("list"); });
    }
    if (els.tabEditorBulk) {
      els.tabEditorBulk.addEventListener("click", function () { setEditorMode("bulk"); });
    }
    if (els.inputBulk) {
      els.inputBulk.addEventListener("input", updateSetupCount);
    }
    if (els.btnAddRow) {
      els.btnAddRow.addEventListener("click", function () {
        state.draftQuestions.push({ answer: "〇", category: "", question: "", explanation: "" });
        renderEditorRows();
        if (els.editorRows) {
          els.editorRows.scrollTop = els.editorRows.scrollHeight;
        }
      });
    }
    if (els.btnShuffle) {
      els.btnShuffle.addEventListener("click", function () {
        if (state.editorMode === "bulk") {
          var parsed = bulkTextToQuestions(els.inputBulk.value);
          els.inputBulk.value = questionsToBulkText(shuffleArray(parsed));
        } else {
          state.draftQuestions = shuffleArray(state.draftQuestions);
          renderEditorRows();
        }
        updateSetupCount();
      });
    }
    if (els.btnLoadSample) {
      els.btnLoadSample.addEventListener("click", function () {
        state.draftQuestions = cloneQuestions(DEFAULT_QUESTIONS);
        if (els.inputTitle) els.inputTitle.value = DEFAULT_OPTIONS.title;
        if (els.inputBulk) els.inputBulk.value = questionsToBulkText(state.draftQuestions);
        setImportStatus("", false);
        renderEditorRows();
        updateSetupCount();
      });
    }
    if (els.btnImportExcel) {
      els.btnImportExcel.addEventListener("click", function () {
        triggerExcelPicker("draft");
      });
    }
    if (els.btnDownloadTemplate) {
      els.btnDownloadTemplate.addEventListener("click", function () {
        if (window.QuizExcel && typeof window.QuizExcel.downloadTemplate === "function") {
          window.QuizExcel.downloadTemplate(DEFAULT_QUESTIONS.slice(0, 3), "marubatsu_quiz_template.xlsx");
        }
      });
    }
    if (els.inputExcelFile) {
      els.inputExcelFile.addEventListener("change", function () {
        var file = els.inputExcelFile.files && els.inputExcelFile.files[0];
        els.inputExcelFile.value = "";
        if (file) handleExcelFileSelected(file, state.excelImportMode);
      });
    }
    if (els.excelDropzone) {
      els.excelDropzone.addEventListener("dragover", function (ev) {
        ev.preventDefault();
        els.excelDropzone.classList.add("is-dragover");
      });
      els.excelDropzone.addEventListener("dragleave", function () {
        els.excelDropzone.classList.remove("is-dragover");
      });
      els.excelDropzone.addEventListener("drop", function (ev) {
        ev.preventDefault();
        els.excelDropzone.classList.remove("is-dragover");
        var file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (file) handleExcelFileSelected(file, "draft");
      });
    }
    if (els.btnResetProgress) {
      els.btnResetProgress.addEventListener("click", function () {
        if (!confirm("進行状況（公開履歴・現在の問題番号）をリセットしてタイトル画面に戻りますか？")) return;
        state.revealedMap = {};
        state.currentIndex = 0;
        closeModals();
        goToTitle();
      });
    }

    // List Modal handlers
    if (els.btnCloseList) els.btnCloseList.addEventListener("click", closeModals);
    if (els.btnOkList) els.btnOkList.addEventListener("click", closeModals);
    if (els.optListSpoiler) els.optListSpoiler.addEventListener("change", renderListModalRows);
    if (els.btnCopyList) {
      els.btnCopyList.addEventListener("click", function () {
        var txt = formatQuestionsPlainText();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            alert("問題と答えの一覧をクリップボードにコピーしました！");
          }).catch(function () {
            prompt("以下をコピーしてください：", txt);
          });
        } else {
          prompt("以下をコピーしてください：", txt);
        }
      });
    }
  }

  // --- Public API ---
  function init(opts) {
    config = Object.assign(config, opts || {});
    if (!initialized) {
      cacheElements();
      if (!loadFromStorage()) {
        state.title = DEFAULT_OPTIONS.title;
        state.questions = cloneQuestions(DEFAULT_QUESTIONS);
        state.options = Object.assign({}, DEFAULT_OPTIONS);
        state.phase = "title";
        state.currentIndex = 0;
        state.revealedMap = {};
        state.thinkingRemaining = state.options.thinkingSeconds;
      }
      if (window.NobilkunAnim) {
        state.nobilAnim = window.NobilkunAnim.createAnimState();
        window.NobilkunAnim.updateAnimState(state.nobilAnim, 0, "intro", false, 0, 1, true);
      }
      bindEvents();
      initialized = true;
      renderUI();
    }
  }

  function activate() {
    if (!initialized) init();
    state.active = true;
    renderUI();
    renderCanvases();
    startLoop();
  }

  function deactivate() {
    state.active = false;
    stopDrumrollSound();
    stopLoop();
    closeModals();
  }

  function isActive() {
    return state.active;
  }

  function handleKeydown(ev) {
    if (!state.active) return;

    if (ev.key === "Escape") {
      if (isModalOpen()) {
        closeModals();
        ev.preventDefault();
      }
      return;
    }

    if (isModalOpen()) return;

    if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      handlePrimaryAction();
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      goNext();
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      goPrev();
    } else if (ev.key === "a" || ev.key === "A") {
      if (state.phase === "question" || state.phase === "thinking") {
        ev.preventDefault();
        unlockSound();
        triggerRevealFlow();
      }
    } else if (ev.key === "t" || ev.key === "T") {
      if (state.phase === "question" || state.phase === "thinking") {
        ev.preventDefault();
        toggleThinkingPause();
      }
    } else if (ev.key === "r" || ev.key === "R") {
      if (state.phase !== "title" && state.phase !== "finale") {
        ev.preventDefault();
        startQuestion(state.currentIndex, true);
      }
    }
  }

  function getSummary() {
    return {
      title: state.title,
      count: state.questions.length,
      thinkingSeconds: state.options.thinkingSeconds
    };
  }

  window.MatsuriQuiz = {
    init: init,
    activate: activate,
    deactivate: deactivate,
    isActive: isActive,
    handleKeydown: handleKeydown,
    getSummary: getSummary
  };
})();
