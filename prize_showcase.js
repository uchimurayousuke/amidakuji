(function () {
  "use strict";

  var W = 1280;
  var H = 720;
  var FONT_FAMILY = "'Yu Gothic UI', 'Meiryo', 'Hiragino Kaku Gothic ProN', sans-serif";
  var DB_NAME = "amidakuji_showcase_media_v1";
  var STORE_NAME = "prizes";
  var OPENING_DURATION = 1.55;
  var OPENING_GRAB_DELAY = 0.22;
  var NOBIL_SHOWCASE_SIZE = 104;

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

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOutCubic(t) {
    t = clamp01(t);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutBack(t) {
    t = clamp01(t);
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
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

  function createStars(count) {
    var rng = mulberry32(9021);
    var stars = [];
    for (var i = 0; i < count; i++) {
      stars.push({
        x: 60 + rng() * (W - 120),
        y: 80 + rng() * 380,
        r: 1.0 + rng() * 2.2,
        phase: rng() * Math.PI * 2,
        speed: 1.5 + rng() * 3.0
      });
    }
    return stars;
  }

  function createConfetti(seed, count) {
    var rng = mulberry32(seed || 2026);
    var items = [];
    for (var i = 0; i < (count || 140); i++) {
      var angle = -Math.PI * 0.92 + rng() * Math.PI * 0.84;
      var speed = 200 + rng() * 390;
      items.push({
        ox: W * (0.28 + rng() * 0.44),
        oy: H * 0.42,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 110,
        w: 7 + rng() * 8,
        h: 10 + rng() * 9,
        rot: rng() * Math.PI * 2,
        vRot: (rng() - 0.5) * 10,
        freq: 2 + rng() * 4,
        phase: rng() * Math.PI * 2
      });
    }
    return items;
  }

  // --- IndexedDB Media Storage (keyed by item.title) ---
  var mediaMap = {}; // title -> { awardTitle: string, imageDataUrl: string }
  var imageCache = {}; // dataUrl -> HTMLImageElement
  var dbPromise = null;

  function openMediaDb() {
    if (dbPromise) return dbPromise;
    if (!window.indexedDB) {
      dbPromise = Promise.resolve(null);
      return dbPromise;
    }
    dbPromise = new Promise(function (resolve) {
      try {
        var req = window.indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "key" });
          }
        };
        req.onsuccess = function (ev) {
          resolve(ev.target.result);
        };
        req.onerror = function () {
          resolve(null);
        };
      } catch (e) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function ensureImageCached(dataUrl) {
    if (!dataUrl || imageCache[dataUrl]) return;
    var img = new Image();
    img.onload = function () {
      if (state.open && state.view === "presenting") {
        renderStageCanvas();
      }
    };
    img.src = dataUrl;
    imageCache[dataUrl] = img;
  }

  function preloadBuiltInMedia() {
    var builtInMap = (window.EVENT_DATA && window.EVENT_DATA.showcaseMedia) || {};
    var keys = Object.keys(builtInMap);
    for (var i = 0; i < keys.length; i++) {
      var entry = builtInMap[keys[i]];
      if (entry && entry.imageDataUrl) {
        ensureImageCached(entry.imageDataUrl);
      }
    }
  }

  function loadAllMedia() {
    return openMediaDb().then(function (db) {
      if (!db) return mediaMap;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var store = tx.objectStore(STORE_NAME);
          var req = store.getAll();
          req.onsuccess = function () {
            var rows = req.result || [];
            for (var i = 0; i < rows.length; i++) {
              var r = rows[i];
              if (r && r.key) {
                mediaMap[r.key] = {
                  awardTitle: r.awardTitle || "",
                  imageDataUrl: r.imageDataUrl || ""
                };
                if (r.imageDataUrl) ensureImageCached(r.imageDataUrl);
              }
            }
            resolve(mediaMap);
          };
          req.onerror = function () { resolve(mediaMap); };
        } catch (e) {
          resolve(mediaMap);
        }
      });
    });
  }

  function saveMediaEntry(key, patch) {
    if (!key) return Promise.resolve();
    var curr = mediaMap[key] || { awardTitle: "", imageDataUrl: "" };
    var next = {
      key: key,
      awardTitle: patch.awardTitle !== undefined ? String(patch.awardTitle) : curr.awardTitle,
      imageDataUrl: patch.imageDataUrl !== undefined ? String(patch.imageDataUrl) : curr.imageDataUrl
    };
    mediaMap[key] = {
      awardTitle: next.awardTitle,
      imageDataUrl: next.imageDataUrl
    };
    if (next.imageDataUrl) ensureImageCached(next.imageDataUrl);

    return openMediaDb().then(function (db) {
      if (!db) return;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          var store = tx.objectStore(STORE_NAME);
          if (!next.awardTitle && !next.imageDataUrl) {
            store.delete(key);
          } else {
            store.put(next);
          }
          tx.oncomplete = function () { resolve(); };
          tx.onerror = function () { resolve(); };
        } catch (e) {
          resolve();
        }
      });
    });
  }

  function resizeImageFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("画像の読み込みに失敗しました。")); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error("画像形式を読み取れませんでした。")); };
        img.onload = function () {
          var maxW = 960;
          var maxH = 720;
          var w = img.naturalWidth || img.width || 1;
          var h = img.naturalHeight || img.height || 1;
          var ratio = Math.min(1, maxW / w, maxH / h);
          var outW = Math.max(1, Math.round(w * ratio));
          var outH = Math.max(1, Math.round(h * ratio));

          var cvs = document.createElement("canvas");
          cvs.width = outW;
          cvs.height = outH;
          var cctx = cvs.getContext("2d");
          cctx.drawImage(img, 0, 0, outW, outH);

          var isPngOrWebp = /image\/(png|webp|gif)/i.test(file.type || "");
          var dataUrl = isPngOrWebp
            ? cvs.toDataURL("image/png")
            : cvs.toDataURL("image/jpeg", 0.86);
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function getItemMedia(item) {
    if (!item) return { awardTitle: "", imageDataUrl: "" };
    var builtInMap = (window.EVENT_DATA && window.EVENT_DATA.showcaseMedia) || {};
    var builtIn = builtInMap[item.title] || {};
    var local = mediaMap[item.title] || {};
    var awardTitle = (local.awardTitle && local.awardTitle.trim()) ? local.awardTitle : (builtIn.awardTitle || "");
    var imageDataUrl = local.imageDataUrl || builtIn.imageDataUrl || "";
    if (imageDataUrl && !imageCache[imageDataUrl]) {
      ensureImageCached(imageDataUrl);
    }
    return { awardTitle: awardTitle, imageDataUrl: imageDataUrl };
  }

  function getAwardDisplayTitle(item, idx) {
    var media = getItemMedia(item);
    if (media.awardTitle && media.awardTitle.trim()) {
      return media.awardTitle.trim();
    }
    return "第 " + (idx + 1) + " 景品で賞";
  }

  // --- Showcase State ---
  var state = {
    open: false,
    view: "intro", // "intro" | "presenting" | "editor" | "summary"
    returnViewFromEditor: "intro",
    orderMode: "grand_last",
    curtainMode: "grand_and_first", // "grand_and_first" | "every_prize" | "first_only"
    stepReveal: true,
    rawPrizes: [],
    items: [],
    currentIndex: 0,
    scene: "closed", // "closed" | "opening" | "title" | "spotlight" | "reveal"
    sceneTime: 0,
    globalTime: 0,
    lastRaf: null,
    rafId: null,
    nobilAnim: null,
    nobilX: 590,
    titleSoundFired: false,
    confetti: [],
    stars: createStars(72),
    editingTargetTitle: null,
    config: {}
  };

  var els = {};
  var initialized = false;
  var maskCanvas = document.createElement("canvas");
  maskCanvas.width = W;
  maskCanvas.height = H;
  var maskCtx = maskCanvas.getContext("2d");

  function cacheElements() {
    els.overlay = document.getElementById("showcase-overlay");
    els.shell = els.overlay ? els.overlay.querySelector(".showcase-shell") : null;
    els.progress = document.getElementById("showcase-progress");
    els.btnOpenEditorTop = document.getElementById("btn-showcase-open-editor");
    els.btnFullscreen = document.getElementById("btn-showcase-fullscreen");
    els.btnClose = document.getElementById("btn-showcase-close");

    // Intro view
    els.viewIntro = document.getElementById("showcase-view-intro");
    els.introCounts = document.getElementById("showcase-intro-counts");
    els.selectOrder = document.getElementById("showcase-order");
    els.selectCurtainMode = document.getElementById("showcase-curtain-mode");
    els.checkStepReveal = document.getElementById("showcase-step-reveal");
    els.btnIntroEditor = document.getElementById("btn-showcase-intro-editor");
    els.btnStart = document.getElementById("btn-showcase-start");

    // Presenting view
    els.viewPresenting = document.getElementById("showcase-view-presenting");
    els.canvasBox = document.getElementById("showcase-canvas-box");
    els.canvas = document.getElementById("showcase-canvas");
    els.ctx = els.canvas ? els.canvas.getContext("2d") : null;
    els.chipStrip = document.getElementById("showcase-chip-strip");

    els.btnPrev = document.getElementById("btn-showcase-prev");
    els.btnNext = document.getElementById("btn-showcase-next");
    els.btnReplay = document.getElementById("btn-showcase-replay");
    els.btnRevealAll = document.getElementById("btn-showcase-reveal-all");
    els.btnRestart = document.getElementById("btn-showcase-restart");

    // Fullscreen floating HUD
    els.fsHud = document.getElementById("showcase-fs-hud");
    els.fsProgress = document.getElementById("showcase-fs-progress");
    els.btnFsPrev = document.getElementById("btn-showcase-fs-prev");
    els.btnFsNext = document.getElementById("btn-showcase-fs-next");
    els.btnFsReplay = document.getElementById("btn-showcase-fs-replay");
    els.btnFsExit = document.getElementById("btn-showcase-fs-exit");

    // Editor view
    els.viewEditor = document.getElementById("showcase-view-editor");
    els.btnBulkImages = document.getElementById("btn-showcase-bulk-images");
    els.inputBulkImages = document.getElementById("input-showcase-bulk-images");
    els.inputSingleImage = document.getElementById("input-showcase-single-image");
    els.editorRows = document.getElementById("showcase-editor-rows");
    els.btnEditorDone = document.getElementById("btn-showcase-editor-done");

    // Summary view
    els.viewSummary = document.getElementById("showcase-view-summary");
    els.summaryGrid = document.getElementById("showcase-summary-grid");
    els.btnBackIntro = document.getElementById("btn-showcase-back-to-intro");
    els.btnDone = document.getElementById("btn-showcase-done");
  }

  function unlockSound() {
    var snd = state.config && state.config.sound;
    if (!snd || typeof snd.unlock !== "function") return;
    snd.unlock().then(function () {
      if (typeof state.config.onSoundStateChange === "function") {
        state.config.onSoundStateChange();
      }
    });
  }

  function stopDrumroll() {
    var snd = state.config && state.config.sound;
    if (snd && typeof snd.stopShowcaseDrumroll === "function") {
      snd.stopShowcaseDrumroll();
    }
  }

  function shouldCloseCurtainForIndex(idx) {
    if (!state.stepReveal) return false;
    if (state.curtainMode === "every_prize") return true;
    if (state.curtainMode === "first_only") return idx === 0;
    // "grand_and_first"
    var item = state.items[idx];
    return idx === 0 || !!(item && item.isGrand);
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

  function getNobilGripOffsetX() {
    if (window.NobilkunAnim && typeof window.NobilkunAnim.getRightGripOffsetX === "function") {
      return window.NobilkunAnim.getRightGripOffsetX(NOBIL_SHOWCASE_SIZE);
    }
    return 52;
  }

  function enterScene(sceneName) {
    stopDrumroll();
    state.scene = sceneName;
    state.sceneTime = 0;
    state.titleSoundFired = false;

    var snd = state.config && state.config.sound;
    var item = state.items[state.currentIndex];
    var closedGripX = getCurtainMetrics(0).rightX - getNobilGripOffsetX();
    var openNobilX = 1085;

    if (sceneName === "closed") {
      state.nobilX = closedGripX;
      if (window.NobilkunAnim && state.nobilAnim) {
        window.NobilkunAnim.updateAnimState(state.nobilAnim, 0, "curtain_ready", false, 0, 1, true);
      }
    } else if (sceneName === "opening") {
      state.nobilX = closedGripX;
      unlockSound();
      if (snd && typeof snd.playShowcaseCurtainOpen === "function") {
        snd.playShowcaseCurtainOpen();
      }
    } else if (sceneName === "title") {
      state.nobilX = openNobilX;
      unlockSound();
      if (snd && typeof snd.playShowcaseTitlePop === "function") {
        snd.playShowcaseTitlePop();
      }
    } else if (sceneName === "spotlight") {
      state.nobilX = openNobilX;
      unlockSound();
      if (snd && typeof snd.startShowcaseDrumroll === "function") {
        snd.startShowcaseDrumroll();
      }
    } else if (sceneName === "reveal") {
      state.nobilX = openNobilX;
      if (item) {
        item.revealed = true;
      }
      state.confetti = createConfetti((Date.now() & 0xffff) + state.currentIndex * 43, item && item.isGrand ? 175 : 130);
      unlockSound();
      if (snd && typeof snd.playShowcaseReveal === "function") {
        snd.playShowcaseReveal(!!(item && item.isGrand));
      }
      if (typeof state.config.onReveal === "function" && item) {
        state.config.onReveal(item, state.currentIndex);
      }
    }

    render();
  }

  function enterItemAt(idx, forceReveal) {
    if (idx < 0 || idx >= state.items.length) return;
    state.currentIndex = idx;
    var item = state.items[idx];
    if (forceReveal || !state.stepReveal || item.revealed) {
      enterScene("reveal");
      return;
    }
    if (shouldCloseCurtainForIndex(idx)) {
      enterScene("closed");
    } else {
      enterScene("title");
    }
  }

  // --- Canvas Theater Renderer (R_SCAN0107.pdf + Canva EAGqZX81ZCY) ---
  function drawStar4(ctx, cx, cy, rOuter, rInner) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = -Math.PI / 2 + (i * Math.PI) / 4;
      var r = i % 2 === 0 ? rOuter : rInner;
      var sx = cx + Math.cos(a) * r;
      var sy = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawStageBackdrop(ctx, t) {
    // Deep navy night-sky backdrop matching Canva EAGqZX81ZCY
    var sky = ctx.createLinearGradient(0, 0, 0, 590);
    sky.addColorStop(0, "#0b1530");
    sky.addColorStop(0.55, "#070d1f");
    sky.addColorStop(1, "#02040a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 592);

    // Subtle dark vertical backdrop drapes
    ctx.save();
    for (var d = 0; d < 7; d++) {
      var dx = 220 + d * 135;
      var dg = ctx.createLinearGradient(dx, 90, dx + 110, 90);
      dg.addColorStop(0, "rgba(18, 32, 68, 0)");
      dg.addColorStop(0.5, "rgba(24, 42, 86, 0.22)");
      dg.addColorStop(1, "rgba(18, 32, 68, 0)");
      ctx.fillStyle = dg;
      ctx.fillRect(dx, 90, 110, 495);
    }

    // Subtle sparkling stars / light motes
    for (var s = 0; s < state.stars.length; s++) {
      var st = state.stars[s];
      var tw = 0.28 + 0.52 * (0.5 + 0.5 * Math.sin(t * st.speed + st.phase));
      ctx.fillStyle = "rgba(175, 215, 255, " + tw.toFixed(2) + ")";
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cool-blue diagonal stage spotlight beams from top behind valance
    var beams = [
      { sx: 310, sy: 80, bx1: 420, bx2: 670, alpha: 0.16 },
      { sx: 970, sy: 80, bx1: 610, bx2: 860, alpha: 0.16 },
      { sx: 460, sy: 70, bx1: 520, bx2: 760, alpha: 0.09 },
      { sx: 820, sy: 70, bx1: 520, bx2: 760, alpha: 0.09 }
    ];
    for (var b = 0; b < beams.length; b++) {
      var bm = beams[b];
      var sway = Math.sin(t * 0.9 + b) * 18;
      var bGrad = ctx.createLinearGradient(bm.sx, bm.sy, (bm.bx1 + bm.bx2) / 2 + sway, 588);
      bGrad.addColorStop(0, "rgba(195, 228, 255, " + bm.alpha + ")");
      bGrad.addColorStop(0.7, "rgba(130, 190, 255, " + (bm.alpha * 0.4) + ")");
      bGrad.addColorStop(1, "rgba(130, 190, 255, 0)");
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(bm.sx - 24, bm.sy);
      ctx.lineTo(bm.sx + 24, bm.sy);
      ctx.lineTo(bm.bx2 + sway, 592);
      ctx.lineTo(bm.bx1 + sway, 592);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Wooden plank floor (Canva EAGqZX81ZCY style)
    var floorY = 588;
    var floorH = H - floorY;
    var wood = ctx.createLinearGradient(0, floorY, 0, H);
    wood.addColorStop(0, "#4a2208");
    wood.addColorStop(0.28, "#7e3c11");
    wood.addColorStop(0.72, "#9a4b16");
    wood.addColorStop(1, "#4f2307");
    ctx.fillStyle = wood;
    ctx.fillRect(0, floorY, W, floorH);

    // Plank perspective lines & subtle wood grain
    ctx.save();
    ctx.strokeStyle = "rgba(42, 16, 4, 0.55)";
    ctx.lineWidth = 2;
    for (var p = -8; p <= 8; p++) {
      var topX = W / 2 + p * 82;
      var botX = W / 2 + p * 112;
      ctx.beginPath();
      ctx.moveTo(topX, floorY);
      ctx.lineTo(botX, H);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(42, 16, 4, 0.32)";
    ctx.lineWidth = 1.5;
    for (var hy = floorY + 34; hy < H; hy += 38) {
      ctx.beginPath();
      ctx.moveTo(0, hy);
      ctx.lineTo(W, hy);
      ctx.stroke();
    }

    // Warm orange footlight highlights on the wood floor
    var footXs = [290, 520, 760, 990];
    for (var fx = 0; fx < footXs.length; fx++) {
      var fg = ctx.createRadialGradient(footXs[fx], floorY + 78, 6, footXs[fx], floorY + 78, 125);
      fg.addColorStop(0, "rgba(255, 195, 85, 0.42)");
      fg.addColorStop(0.5, "rgba(245, 130, 35, 0.16)");
      fg.addColorStop(1, "rgba(245, 130, 35, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(footXs[fx] - 130, floorY, 260, floorH);
    }

    // Back-edge floor shadow
    var rim = ctx.createLinearGradient(0, floorY, 0, floorY + 20);
    rim.addColorStop(0, "rgba(0, 0, 0, 0.65)");
    rim.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, floorY, W, 20);
    ctx.restore();
  }

  function drawStageLights(ctx) {
    var xs = [296, 984];
    for (var i = 0; i < xs.length; i++) {
      var lx = xs[i];
      ctx.save();
      ctx.translate(lx, 82);
      ctx.rotate(i === 0 ? -0.32 : 0.32);
      ctx.fillStyle = "#1f2937";
      ctx.strokeStyle = "#9ca3af";
      ctx.lineWidth = 2;
      roundRectPath(ctx, -14, -10, 28, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.ellipse(0, 14, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function getCurtainMetrics(openProgress) {
    var p = clamp01(openProgress);
    var closedHalf = W / 2 + 4;
    var restWidth = 140;
    var slideDist = closedHalf - restWidth;
    var leftOffset = -slideDist * p;
    var rightX = W / 2 - 4 + slideDist * p;
    return {
      closedHalf: closedHalf,
      restWidth: restWidth,
      slideDist: slideDist,
      leftOffset: leftOffset,
      rightX: rightX
    };
  }

  function drawPleatedCurtainPanel(ctx, x, y, w, h, pleatCount, flipShadow, pullBend) {
    if (w <= 1) return;
    ctx.save();
    ctx.beginPath();
    if (flipShadow && pullBend > 0.5) {
      // Curve the lower inner edge toward Nobilkun's grabbing hand height
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.quadraticCurveTo(x - pullBend, y + h - 22, x, y + h - 135);
      ctx.closePath();
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.clip();

    var pw = w / pleatCount;
    for (var i = 0; i < pleatCount; i++) {
      var px = x + i * pw;
      var g = ctx.createLinearGradient(px, y, px + pw, y);
      g.addColorStop(0, "#680910");
      g.addColorStop(0.28, "#c81e1e");
      g.addColorStop(0.55, "#e02b2b");
      g.addColorStop(0.82, "#991b1b");
      g.addColorStop(1, "#5c070c");
      ctx.fillStyle = g;
      ctx.fillRect(px - 20, y, pw + 22, h);
    }

    // Bottom hem shadow & golden trim
    var hem = ctx.createLinearGradient(0, y + h - 42, 0, y + h);
    hem.addColorStop(0, "rgba(0, 0, 0, 0)");
    hem.addColorStop(1, "rgba(25, 2, 4, 0.55)");
    ctx.fillStyle = hem;
    ctx.fillRect(x - 20, y + h - 42, w + 20, 42);

    ctx.fillStyle = "#e6a825";
    ctx.fillRect(x - 20, y + h - 6, w + 20, 4);

    // Inner edge highlight/shadow
    var edgeX = flipShadow ? x : (x + w - 12);
    var eg = ctx.createLinearGradient(edgeX, y, edgeX + 12, y);
    if (flipShadow) {
      eg.addColorStop(0, "rgba(0, 0, 0, 0.45)");
      eg.addColorStop(1, "rgba(0, 0, 0, 0)");
    } else {
      eg.addColorStop(0, "rgba(0, 0, 0, 0)");
      eg.addColorStop(1, "rgba(0, 0, 0, 0.45)");
    }
    ctx.fillStyle = eg;
    ctx.fillRect(edgeX, y, 12, h);

    ctx.restore();
  }

  function drawSideCurtains(ctx, openProgress, isPulling) {
    var cm = getCurtainMetrics(openProgress);
    var pullBend = isPulling ? Math.sin(clamp01(openProgress) * Math.PI) * 16 : 0;

    // Extend top to y=14 (behind top valance & gold trim) so there is zero gap above curtains
    drawPleatedCurtainPanel(ctx, cm.leftOffset, 14, cm.closedHalf, 584, 9, false, 0);
    drawPleatedCurtainPanel(ctx, cm.rightX, 14, cm.closedHalf, 584, 9, true, pullBend);
  }

  function drawGoldTassel(ctx, x, y, sway) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sway);
    ctx.scale(0.8, 0.8);

    // Cord
    ctx.strokeStyle = "#f5b942";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 0);
    ctx.stroke();

    // Knot bead
    ctx.fillStyle = "#fbbf24";
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 4, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Fringed skirt
    var tg = ctx.createLinearGradient(-12, 10, 12, 54);
    tg.addColorStop(0, "#fde047");
    tg.addColorStop(0.5, "#f59e0b");
    tg.addColorStop(1, "#b45309");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(-4, 10);
    ctx.lineTo(4, 10);
    ctx.lineTo(13, 52);
    ctx.quadraticCurveTo(0, 57, -13, 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(146, 64, 14, 0.45)";
    ctx.lineWidth = 1.2;
    for (var f = -6; f <= 6; f += 4) {
      ctx.beginPath();
      ctx.moveTo(f * 0.4, 16);
      ctx.lineTo(f * 1.4, 51);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTopValanceAndTassels(ctx, t) {
    // Solid crimson backing strip across the very top so no sky shows between swag curves
    var topBack = ctx.createLinearGradient(0, 0, 0, 26);
    topBack.addColorStop(0, "#4a060a");
    topBack.addColorStop(1, "#7c0d14");
    ctx.fillStyle = topBack;
    ctx.fillRect(0, 0, W, 26);

    // 3-swag top valance (matches Canva EAGqZX81ZCY front fixed red drapes)
    var swags = [
      { x1: -20, x2: 420, depth: 92 },
      { x1: 860, x2: 1300, depth: 92 },
      { x1: 270, x2: 1010, depth: 102 }
    ];

    for (var i = 0; i < swags.length; i++) {
      var sw = swags[i];
      var midX = (sw.x1 + sw.x2) / 2;
      var vg = ctx.createLinearGradient(midX, 0, midX, sw.depth);
      vg.addColorStop(0, "#6d0a10");
      vg.addColorStop(0.55, "#b91c1c");
      vg.addColorStop(0.88, "#dc2626");
      vg.addColorStop(1, "#7c0d14");

      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.moveTo(sw.x1, 0);
      ctx.lineTo(sw.x2, 0);
      ctx.quadraticCurveTo(midX, sw.depth * 1.45, sw.x1, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Curved drape fold lines
      ctx.save();
      ctx.strokeStyle = "rgba(70, 6, 10, 0.5)";
      ctx.lineWidth = 2.5;
      for (var k = 0.25; k <= 0.78; k += 0.22) {
        ctx.beginPath();
        ctx.moveTo(sw.x1 + (sw.x2 - sw.x1) * 0.08, 0);
        ctx.quadraticCurveTo(midX, sw.depth * k * 1.35, sw.x2 - (sw.x2 - sw.x1) * 0.08, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Gold top trim bar
    ctx.fillStyle = "#450a0a";
    ctx.fillRect(0, 0, W, 14);
    ctx.fillStyle = "#e6a825";
    ctx.fillRect(0, 12, W, 4);

    // Two symmetric gold tassels
    var sway = Math.sin(t * 1.8) * 0.04;
    drawGoldTassel(ctx, 368, 76, sway);
    drawGoldTassel(ctx, 912, 76, -sway);
  }

  function drawProceduralPrizeArt(ctx, x, y, w, h, item, idx) {
    ctx.save();
    var cardBg = ctx.createLinearGradient(x, y, x, y + h);
    if (item && item.isGrand) {
      cardBg.addColorStop(0, "#fffbeb");
      cardBg.addColorStop(1, "#fde68a");
    } else {
      cardBg.addColorStop(0, "#fffdf7");
      cardBg.addColorStop(1, "#f5e4c3");
    }
    ctx.fillStyle = cardBg;
    roundRectPath(ctx, x, y, w, h, 24);
    ctx.fill();

    ctx.strokeStyle = item && item.isGrand ? "#d97706" : "#d92b2b";
    ctx.lineWidth = 6;
    roundRectPath(ctx, x + 8, y + 8, w - 16, h - 16, 18);
    ctx.stroke();

    // Draw gift box / grand trophy illustration in center
    var cx = x + w / 2;
    var cy = y + h / 2 + 10;

    // Gift box body
    ctx.fillStyle = item && item.isGrand ? "#f59e0b" : "#d92b2b";
    roundRectPath(ctx, cx - 84, cy - 42, 168, 118, 14);
    ctx.fill();

    // Lid
    ctx.fillStyle = item && item.isGrand ? "#fbbf24" : "#ef4444";
    roundRectPath(ctx, cx - 94, cy - 66, 188, 34, 10);
    ctx.fill();

    // Ribbon vertical + horizontal
    ctx.fillStyle = item && item.isGrand ? "#b91c1c" : "#fde047";
    ctx.fillRect(cx - 14, cy - 66, 28, 142);
    ctx.fillRect(cx - 84, cy + 4, 168, 24);

    // Ribbon bow loops
    ctx.strokeStyle = item && item.isGrand ? "#b91c1c" : "#f59e0b";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(cx - 26, cy - 80, 24, 14, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx + 26, cy - 80, 24, 14, 0.35, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = (item && item.isGrand) ? "#b45309" : "#7a1414";
    ctx.font = "900 22px " + FONT_FAMILY;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("第 " + (idx + 1) + " 景品", cx, y + 46);

    ctx.restore();
  }

  function drawPrizeVisualFrame(ctx, x, y, w, h, item, idx, showBorder) {
    var media = getItemMedia(item);
    var img = media.imageDataUrl ? imageCache[media.imageDataUrl] : null;
    var hasLoadedImg = img && img.complete && (img.naturalWidth || img.width) > 0;

    ctx.save();
    if (showBorder) {
      ctx.shadowColor = item && item.isGrand ? "rgba(253, 224, 71, 0.85)" : "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = item && item.isGrand ? 34 : 24;
      ctx.fillStyle = "#fffdf8";
      roundRectPath(ctx, x - 12, y - 12, w + 24, h + 24, 24);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = item && item.isGrand ? "#f59e0b" : "#e3b458";
      ctx.lineWidth = 5;
      roundRectPath(ctx, x - 12, y - 12, w + 24, h + 24, 24);
      ctx.stroke();
    }

    if (hasLoadedImg) {
      ctx.fillStyle = "#fffdf8";
      roundRectPath(ctx, x, y, w, h, 16);
      ctx.fill();

      ctx.beginPath();
      roundRectPath(ctx, x, y, w, h, 16);
      ctx.clip();

      var iw = img.naturalWidth || img.width;
      var ih = img.naturalHeight || img.height;
      var scale = Math.min(w / iw, h / ih);
      var dw = iw * scale;
      var dh = ih * scale;
      var dx = x + (w - dw) / 2;
      var dy = y + (h - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
    } else {
      drawProceduralPrizeArt(ctx, x, y, w, h, item, idx);
    }
    ctx.restore();
  }

  function drawPopTitleScene(ctx, item, idx, sceneTime) {
    var titleText = getAwardDisplayTitle(item, idx);
    var chars = Array.from(titleText);
    var count = chars.length;

    ctx.save();
    // Sub meta pill above title
    var metaAlpha = clamp01(sceneTime / 0.3);
    ctx.globalAlpha = metaAlpha;
    ctx.fillStyle = "rgba(185, 28, 28, 0.9)";
    roundRectPath(ctx, W / 2 - 140, 178, 280, 42, 21);
    ctx.fill();
    ctx.strokeStyle = "#f5b942";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#fffbeb";
    ctx.font = "900 20px " + FONT_FAMILY;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("第 " + (idx + 1) + " 景品", W / 2, 199);
    ctx.restore();

    // Measure characters to center the whole line cleanly (Canva EAGqZX81ZCY pop-in style)
    var fontPx = count > 14 ? 50 : count > 10 ? 60 : 72;
    ctx.font = "900 " + fontPx + "px " + FONT_FAMILY;
    var charWidths = [];
    var totalW = 0;
    for (var i = 0; i < count; i++) {
      var cw = ctx.measureText(chars[i]).width + 3;
      charWidths.push(cw);
      totalW += cw;
    }
    var maxW = 920;
    var scaleX = totalW > maxW ? (maxW / totalW) : 1;
    var startX = W / 2 - (totalW * scaleX) / 2;
    var baseY = 338;

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 " + fontPx + "px " + FONT_FAMILY;

    var curX = startX;
    for (var c = 0; c < count; c++) {
      var cwScaled = charWidths[c] * scaleX;
      var cx = curX + cwScaled / 2;
      var delay = c * 0.042;
      var p = clamp01((sceneTime - delay) / 0.24);
      if (p > 0) {
        var sc = easeOutBack(p);
        ctx.save();
        ctx.translate(cx, baseY);
        ctx.scale(sc * scaleX, sc);
        ctx.lineWidth = 10;
        ctx.lineJoin = "round";
        ctx.strokeStyle = item && item.isGrand ? "#78350f" : "#1e1b4b";
        ctx.strokeText(chars[c], 0, 0);
        ctx.fillStyle = item && item.isGrand ? "#fde047" : "#ffffff";
        ctx.fillText(chars[c], 0, 0);
        ctx.restore();
      }
      curX += cwScaled;
    }
    ctx.restore();

    // Sparkle 4-point stars + curved accents after text finishes popping
    var allDoneTime = count * 0.042 + 0.14;
    if (sceneTime > allDoneTime) {
      var sp = clamp01((sceneTime - allDoneTime) / 0.35);
      var spScale = easeOutBack(sp);
      var leftStarX = Math.max(175, startX - 52);
      var rightStarX = Math.min(W - 175, startX + totalW * scaleX + 52);

      var stars = [
        { x: leftStarX, y: baseY - 34, r: 22 },
        { x: rightStarX, y: baseY + 26, r: 20 },
        { x: leftStarX + 34, y: baseY + 42, r: 12 },
        { x: rightStarX - 30, y: baseY - 40, r: 13 }
      ];
      for (var st = 0; st < stars.length; st++) {
        ctx.save();
        ctx.translate(stars[st].x, stars[st].y);
        ctx.scale(spScale, spScale);
        ctx.fillStyle = st % 2 === 0 ? "#ffffff" : "#fde047";
        drawStar4(ctx, 0, 0, stars[st].r, stars[st].r * 0.34);
        ctx.restore();
      }

      // Canva-like delicate radiating arc ticks around the upper-left sparkle
      ctx.save();
      ctx.translate(leftStarX, baseY - 34);
      ctx.strokeStyle = "rgba(255, 255, 255, " + (0.85 * sp) + ")";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      for (var a = 0; a < 4; a++) {
        var ang = -Math.PI * 0.85 + a * 0.48;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 28, Math.sin(ang) * 28);
        ctx.lineTo(Math.cos(ang) * (36 + sp * 8), Math.sin(ang) * (36 + sp * 8));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Prompt hint below title
    if (sceneTime > allDoneTime + 0.15) {
      var hintPulse = 0.72 + 0.28 * Math.sin(state.globalTime * 4.5);
      ctx.save();
      ctx.globalAlpha = hintPulse;
      ctx.fillStyle = "#fde68a";
      ctx.font = "800 22px " + FONT_FAMILY;
      ctx.textAlign = "center";
      ctx.fillText("▼ クリック / Space でスポットライト演出へ！", W / 2, 468);
      ctx.restore();
    }
  }

  function drawSpotlightScene(ctx, item, idx, sceneTime) {
    var boxX = 355;
    var boxY = 148;
    var boxW = 570;
    var boxH = 365;

    // Spoiler-free dark fade timeline:
    // 0.00-0.60s: previous title dissolves while theater fades to pitch dark (no prize drawn yet!)
    // 0.62s+:     once pitch dark, place prize behind the 0.96 dark veil
    // 0.72-1.18s: 2 spotlights, light cones, and bottom banner fade on smoothly
    var darkP = easeInOutCubic(clamp01(sceneTime / 0.60));
    var prizeReady = sceneTime >= 0.62;
    var spotAlpha = easeInOutCubic(clamp01((sceneTime - 0.72) / 0.46));

    // Gently fade out previous title text during initial 0.35s
    if (sceneTime < 0.35) {
      ctx.save();
      ctx.globalAlpha = 1 - clamp01(sceneTime / 0.35);
      drawPopTitleScene(ctx, item, idx, 9.9);
      ctx.restore();
    }

    // 1. Only draw the prize once the stage has faded to full darkness (zero early spoiler!)
    if (prizeReady) {
      drawPrizeVisualFrame(ctx, boxX, boxY, boxW, boxH, item, idx, true);
    }

    // 2. Two spotlights moving in distinct Lissajous paths across the prize
    var s1x = 640 + Math.sin(sceneTime * 2.15) * 215 + Math.cos(sceneTime * 0.9) * 40;
    var s1y = 330 + Math.cos(sceneTime * 1.65) * 125;
    var s2x = 640 + Math.cos(sceneTime * 1.85 + 1.4) * 220;
    var s2y = 330 + Math.sin(sceneTime * 2.45 + 0.7) * 130;

    // 3. Smoothly darkening veil with 2 circular cutouts fading in after full darkness
    maskCtx.clearRect(0, 0, W, H);
    maskCtx.save();
    maskCtx.fillStyle = "rgba(1, 2, 8, " + (0.96 * darkP).toFixed(3) + ")";
    maskCtx.fillRect(0, 0, W, H);

    if (prizeReady && spotAlpha > 0.01) {
      maskCtx.globalCompositeOperation = "destination-out";
      var spots = [{ x: s1x, y: s1y }, { x: s2x, y: s2y }];
      for (var i = 0; i < spots.length; i++) {
        var sp = spots[i];
        var grad = maskCtx.createRadialGradient(sp.x, sp.y, 56, sp.x, sp.y, 104);
        grad.addColorStop(0, "rgba(0, 0, 0, " + spotAlpha.toFixed(3) + ")");
        grad.addColorStop(0.55, "rgba(0, 0, 0, " + (0.9 * spotAlpha).toFixed(3) + ")");
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        maskCtx.fillStyle = grad;
        maskCtx.beginPath();
        maskCtx.arc(sp.x, sp.y, 104, 0, Math.PI * 2);
        maskCtx.fill();
      }
    }
    maskCtx.restore();

    ctx.drawImage(maskCanvas, 0, 0);

    // 4. Subtle light cones from the two top fixtures to the two spotlights
    if (prizeReady && spotAlpha > 0.01) {
      var fixtures = [{ x: 296, y: 92 }, { x: 984, y: 92 }];
      var spotsArr = [{ x: s1x, y: s1y }, { x: s2x, y: s2y }];
      for (var f = 0; f < 2; f++) {
        var fx = fixtures[f];
        var tx = spotsArr[f].x;
        var ty = spotsArr[f].y;
        ctx.save();
        var cone = ctx.createLinearGradient(fx.x, fx.y, tx, ty);
        cone.addColorStop(0, "rgba(255, 248, 205, " + (0.16 * spotAlpha).toFixed(3) + ")");
        cone.addColorStop(1, "rgba(255, 248, 205, " + (0.02 * spotAlpha).toFixed(3) + ")");
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(fx.x - 6, fx.y);
        ctx.lineTo(fx.x + 6, fx.y);
        ctx.lineTo(tx + 52, ty);
        ctx.lineTo(tx - 52, ty);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 5. Award title banner below the frame (fades in with spotlights)
    if (prizeReady && spotAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = spotAlpha;
      ctx.fillStyle = "rgba(17, 24, 39, 0.84)";
      roundRectPath(ctx, W / 2 - 230, 526, 460, 44, 22);
      ctx.fill();
      ctx.strokeStyle = "rgba(245, 185, 66, 0.75)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.font = "900 21px " + FONT_FAMILY;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🥁 " + getAwardDisplayTitle(item, idx) + " — 何かな？", W / 2, 548, 430);
      ctx.restore();
    }
  }

  function drawRevealScene(ctx, item, idx, sceneTime) {
    // 1. Rotating golden/white sunburst rays behind the revealed prize
    ctx.save();
    ctx.translate(W / 2, 305);
    ctx.rotate(state.globalTime * 0.35);
    var rayCount = item && item.isGrand ? 18 : 14;
    for (var r = 0; r < rayCount; r++) {
      ctx.rotate((Math.PI * 2) / rayCount);
      ctx.fillStyle = item && item.isGrand
        ? "rgba(253, 224, 71, 0.16)"
        : "rgba(255, 255, 255, 0.11)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-34, -680);
      ctx.lineTo(34, -680);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 2. Award header pill above image (clear of top valance)
    var popP = easeOutBack(clamp01(sceneTime / 0.42));
    ctx.save();
    ctx.translate(W / 2, 114);
    ctx.scale(popP, popP);
    ctx.fillStyle = item && item.isGrand ? "#f59e0b" : "#d92b2b";
    roundRectPath(ctx, -200, -20, 400, 40, 20);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = item && item.isGrand ? "#261b12" : "#ffffff";
    ctx.font = "900 20px " + FONT_FAMILY;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(getAwardDisplayTitle(item, idx), 0, 0, 370);
    ctx.restore();

    // 3. Center prize visual frame popping in
    var boxW = 520;
    var boxH = 310;
    ctx.save();
    ctx.translate(W / 2, 314);
    ctx.scale(popP, popP);
    drawPrizeVisualFrame(ctx, -boxW / 2, -boxH / 2, boxW, boxH, item, idx, true);
    ctx.restore();

    // 4. Large prize name + optional description directly underneath (R_SCAN0107.pdf ⑤)
    var textAlpha = clamp01((sceneTime - 0.12) / 0.25);
    ctx.save();
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    var label = item ? item.title : "";
    var nameFontPx = label.length > 14 ? 40 : 50;
    ctx.font = "900 " + nameFontPx + "px " + FONT_FAMILY;
    ctx.lineWidth = 9;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#261b12";
    ctx.strokeText(label, W / 2, 522, 740);
    ctx.fillStyle = item && item.isGrand ? "#fde047" : "#ffffff";
    ctx.fillText(label, W / 2, 522, 740);

    if (item && item.description) {
      ctx.fillStyle = "rgba(38, 27, 18, 0.84)";
      roundRectPath(ctx, W / 2 - 280, 550, 560, 36, 18);
      ctx.fill();
      ctx.strokeStyle = "#f5b942";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fffbeb";
      ctx.font = "800 19px " + FONT_FAMILY;
      ctx.fillText(item.description, W / 2, 568, 520);
    }
    ctx.restore();

    // 5. Confetti burst
    if (state.confetti && state.confetti.length > 0 && sceneTime < 5.5) {
      var confColors = item && item.isGrand
        ? ["#ffd447", "#ef4444", "#ffffff", "#fb923c", "#fde047"]
        : ["#ef4444", "#ffffff", "#f5b942", "#60a5fa", "#fde047"];
      for (var c = 0; c < state.confetti.length; c++) {
        var p = state.confetti[c];
        var px = p.ox + p.vx * sceneTime + Math.sin(sceneTime * p.freq + p.phase) * 18;
        var py = p.oy + p.vy * sceneTime + 0.5 * 360 * sceneTime * sceneTime;
        if (py > H + 40) continue;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot + sceneTime * p.vRot);
        ctx.scale(Math.cos(sceneTime * 5 + p.phase), 1);
        ctx.fillStyle = confColors[c % confColors.length];
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }

    // 6. Initial bright white-gold flash fading out
    if (sceneTime < 0.42) {
      var flashAlpha = (1 - sceneTime / 0.42) * 0.78;
      ctx.fillStyle = "rgba(255, 251, 235, " + flashAlpha.toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function renderStageCanvas() {
    var ctx = els.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    var item = state.items[state.currentIndex];
    var openProgress = 1;
    if (state.scene === "closed") {
      openProgress = 0;
    } else if (state.scene === "opening") {
      openProgress = state.sceneTime <= OPENING_GRAB_DELAY
        ? 0
        : easeInOutCubic((state.sceneTime - OPENING_GRAB_DELAY) / (OPENING_DURATION - OPENING_GRAB_DELAY));
    }

    // 1. Stage backdrop (dark blue starry theater + beams + wood floor)
    drawStageBackdrop(ctx, state.globalTime);

    // 2. Stage lights at top
    drawStageLights(ctx);

    // 3. Center stage content (when curtains are open or opening)
    if (openProgress > 0 && item) {
      if (state.scene === "title") {
        drawPopTitleScene(ctx, item, state.currentIndex, state.sceneTime);
      } else if (state.scene === "spotlight") {
        drawSpotlightScene(ctx, item, state.currentIndex, state.sceneTime);
      } else if (state.scene === "reveal") {
        drawRevealScene(ctx, item, state.currentIndex, state.sceneTime);
      }
    }

    // 4. Movable pleated red side curtains (behind valance, in front of stage content)
    drawSideCurtains(ctx, openProgress, state.scene === "opening");

    // 5. Scene ① soft circular spotlight on closed curtain + Nobilkun
    if (state.scene === "closed") {
      ctx.save();
      var spotCone = ctx.createRadialGradient(state.nobilX, 560, 40, state.nobilX, 540, 210);
      spotCone.addColorStop(0, "rgba(255, 245, 200, 0.34)");
      spotCone.addColorStop(0.65, "rgba(255, 230, 150, 0.12)");
      spotCone.addColorStop(1, "rgba(255, 230, 150, 0)");
      ctx.fillStyle = spotCone;
      ctx.beginPath();
      ctx.arc(state.nobilX, 540, 210, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Top 3-swag valance drapes & gold tassels (front fixed frame)
    drawTopValanceAndTassels(ctx, state.globalTime);

    // 6.5 Theater-wide dim fade on curtains & valance during Scene ④ spotlight
    if (state.scene === "spotlight") {
      var theaterDim = easeInOutCubic(clamp01(state.sceneTime / 0.60));
      if (theaterDim > 0.01) {
        ctx.fillStyle = "rgba(1, 2, 8, " + (0.72 * theaterDim).toFixed(3) + ")";
        ctx.fillRect(0, 0, W, H);
      }
    }

    // 7. Nobilkun mascot (driven natively by nobilkun.js skeletal poses)
    if (window.NobilkunAnim && state.nobilAnim) {
      var nobilY = 592;
      var nobilSize = NOBIL_SHOWCASE_SIZE;
      if (state.scene === "reveal") {
        var revealJump = Math.max(0, Math.sin(state.globalTime * 6.8));
        nobilY = 592 - revealJump * 26;
        nobilSize = 108;
      }

      window.NobilkunAnim.draw(ctx, state.nobilX, nobilY, {
        size: nobilSize,
        pattern: state.nobilAnim.activePattern,
        prevPattern: state.nobilAnim.prevPattern,
        patternBlend: window.NobilkunAnim.getBlendedFactor(state.nobilAnim.patternBlend),
        time: state.globalTime,
        dirX: state.nobilAnim.smoothDirX,
        dirY: state.nobilAnim.smoothDirY,
        glowColor: state.scene === "reveal"
          ? "rgba(255, 215, 90, 0.65)"
          : state.scene === "closed"
          ? "rgba(255, 235, 160, 0.42)"
          : "rgba(255, 215, 120, 0.18)"
      });
    }
  }

  // --- Animation Loop ---
  function getNobilPoseForScene() {
    if (state.scene === "closed") return { phase: "curtain_ready", onSlide: false, dirX: 0 };
    if (state.scene === "opening") {
      if (state.sceneTime < OPENING_GRAB_DELAY) {
        return { phase: "curtain_grab", onSlide: false, dirX: 1 };
      }
      return { phase: "curtain_pull", onSlide: false, dirX: 1 };
    }
    if (state.scene === "title") return { phase: "present", onSlide: false, dirX: -1 };
    if (state.scene === "spotlight") return { phase: "slowmo", onSlide: false, dirX: 0 };
    if (state.scene === "reveal") return { phase: "goal", onSlide: false, dirX: 0 };
    return { phase: "intro", onSlide: false, dirX: 0 };
  }

  function tick(ts) {
    if (!state.open || state.view !== "presenting") {
      state.rafId = null;
      return;
    }
    if (state.lastRaf == null) state.lastRaf = ts;
    var dt = Math.min(0.05, (ts - state.lastRaf) / 1000);
    state.lastRaf = ts;
    state.globalTime += dt;
    state.sceneTime += dt;

    if (state.scene === "opening") {
      var openP = state.sceneTime <= OPENING_GRAB_DELAY
        ? 0
        : easeInOutCubic((state.sceneTime - OPENING_GRAB_DELAY) / (OPENING_DURATION - OPENING_GRAB_DELAY));
      var cm = getCurtainMetrics(openP);
      state.nobilX = cm.rightX - getNobilGripOffsetX();
      if (state.sceneTime >= OPENING_DURATION) {
        enterScene("title");
      }
    }

    if (window.NobilkunAnim && state.nobilAnim) {
      var pose = getNobilPoseForScene();
      window.NobilkunAnim.updateAnimState(state.nobilAnim, dt, pose.phase, pose.onSlide, pose.dirX, 1, false);
    }

    renderStageCanvas();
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

  // --- Editor View (Prize Name, Images & Award Titles) ---
  function formatRawPrize(isGrand, title, description) {
    var cleanTitle = String(title || "").trim() || "景品";
    var desc = String(description || "").trim();
    return (isGrand ? "★" : "") + cleanTitle + (desc ? (" | " + desc) : "");
  }

  function isTitleUsedElsewhere(title, exceptItem) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i] !== exceptItem && state.items[i].title === title) return true;
    }
    return false;
  }

  function syncPrizeItemChange(item, oldTitle) {
    if (oldTitle && oldTitle !== item.title && mediaMap[oldTitle]) {
      if (!mediaMap[item.title]) {
        var moved = Object.assign({}, mediaMap[oldTitle]);
        saveMediaEntry(item.title, moved);
      }
      if (!isTitleUsedElsewhere(oldTitle, item)) {
        saveMediaEntry(oldTitle, { awardTitle: "", imageDataUrl: "" });
      }
    }
    item.raw = formatRawPrize(item.isGrand, item.title, item.description);
    if (item.laneIndex >= 0 && item.laneIndex < state.rawPrizes.length) {
      state.rawPrizes[item.laneIndex] = item.raw;
    }
    if (typeof state.config.onPrizesChange === "function") {
      state.config.onPrizesChange(state.rawPrizes.slice());
    }
  }

  function renderEditorView() {
    if (!els.editorRows) return;
    els.editorRows.innerHTML = "";

    for (var i = 0; i < state.items.length; i++) {
      (function (idx) {
        var item = state.items[idx];
        var media = getItemMedia(item);

        var row = document.createElement("div");
        row.className = "showcase-editor-row";
        if (item.isGrand) row.classList.add("is-grand");

        var thumb = document.createElement("div");
        thumb.className = "showcase-editor-thumb";
        if (media.imageDataUrl) {
          var img = document.createElement("img");
          img.src = media.imageDataUrl;
          img.alt = item.title;
          thumb.appendChild(img);
        } else {
          thumb.textContent = "🎁";
        }

        var info = document.createElement("div");
        info.className = "showcase-editor-info";

        var topRow = document.createElement("div");
        topRow.className = "showcase-editor-row-top";

        var numLabel = document.createElement("span");
        numLabel.className = "showcase-editor-num";
        numLabel.textContent = (idx + 1) + ".";

        var prizeInput = document.createElement("input");
        prizeInput.type = "text";
        prizeInput.className = "showcase-editor-prize-input";
        prizeInput.placeholder = "景品名（例: チョコレート）";
        prizeInput.value = item.title || "";
        prizeInput.addEventListener("input", function () {
          var oldTitle = item.title;
          item.title = prizeInput.value.trim() || "景品";
          syncPrizeItemChange(item, oldTitle);
        });

        var grandBtn = document.createElement("button");
        grandBtn.type = "button";
        grandBtn.className = "showcase-grand-toggle" + (item.isGrand ? " is-grand" : "");
        grandBtn.textContent = item.isGrand ? "★ 特賞" : "☆ 通常";
        grandBtn.addEventListener("click", function () {
          item.isGrand = !item.isGrand;
          grandBtn.className = "showcase-grand-toggle" + (item.isGrand ? " is-grand" : "");
          grandBtn.textContent = item.isGrand ? "★ 特賞" : "☆ 通常";
          row.classList.toggle("is-grand", item.isGrand);
          syncPrizeItemChange(item, item.title);
        });

        topRow.appendChild(numLabel);
        topRow.appendChild(prizeInput);
        topRow.appendChild(grandBtn);

        var awardInput = document.createElement("input");
        awardInput.type = "text";
        awardInput.className = "showcase-editor-award-input";
        awardInput.placeholder = "賞タイトル（例: 甘いごほうびで賞 / 空欄で自動）";
        awardInput.value = media.awardTitle || "";
        awardInput.addEventListener("input", function () {
          saveMediaEntry(item.title, { awardTitle: awardInput.value });
        });

        info.appendChild(topRow);
        info.appendChild(awardInput);

        var actions = document.createElement("div");
        actions.className = "showcase-editor-actions";

        var btnPick = document.createElement("button");
        btnPick.type = "button";
        btnPick.className = "btn btn-sm";
        btnPick.textContent = media.imageDataUrl ? "🖼 画像変更" : "📷 画像選択";
        btnPick.addEventListener("click", function () {
          state.editingTargetTitle = item.title;
          if (els.inputSingleImage) {
            els.inputSingleImage.value = "";
            els.inputSingleImage.click();
          }
        });

        actions.appendChild(btnPick);

        if (media.imageDataUrl) {
          var btnClear = document.createElement("button");
          btnClear.type = "button";
          btnClear.className = "btn btn-sm btn-danger";
          btnClear.textContent = "✕ 削除";
          btnClear.addEventListener("click", function () {
            saveMediaEntry(item.title, { imageDataUrl: "" }).then(renderEditorView);
          });
          actions.appendChild(btnClear);
        }

        row.appendChild(thumb);
        row.appendChild(info);
        row.appendChild(actions);
        els.editorRows.appendChild(row);
      })(i);
    }
  }

  // --- DOM Render ---
  function getNextButtonLabel() {
    var total = state.items.length;
    if (state.scene === "closed") return "🎬 幕を開ける (Space)";
    if (state.scene === "opening") return "⏭ タイトルへ (Space)";
    if (state.scene === "title") return "🔦 スポットライト！ (Space)";
    if (state.scene === "spotlight") return "🎉 正解発表バーン!! (Space)";
    if (state.currentIndex < total - 1) return "▶ 次の景品へ (Space)";
    return "📋 全景品一覧へ (Space)";
  }

  function render() {
    if (!els.overlay) return;
    els.overlay.classList.toggle("hidden", !state.open);
    if (!state.open) {
      stopLoop();
      return;
    }

    if (els.shell) {
      els.shell.classList.toggle("is-presenting-mode", state.view === "presenting");
    }

    els.viewIntro.classList.toggle("hidden", state.view !== "intro");
    els.viewPresenting.classList.toggle("hidden", state.view !== "presenting");
    if (els.viewEditor) els.viewEditor.classList.toggle("hidden", state.view !== "editor");
    els.viewSummary.classList.toggle("hidden", state.view !== "summary");

    if (state.view === "presenting") {
      startLoop();
    } else {
      stopLoop();
    }

    var total = state.items.length;
    var grandCount = 0;
    for (var g = 0; g < total; g++) {
      if (state.items[g].isGrand) grandCount++;
    }

    if (els.btnOpenEditorTop) {
      els.btnOpenEditorTop.classList.toggle("hidden", state.view === "editor");
    }

    if (state.view === "intro") {
      els.progress.textContent = "発表待機中";
      els.introCounts.textContent = (grandCount > 0 && grandCount < total)
        ? ("全 " + total + " 個の景品（うち ★特賞 " + grandCount + " 個）")
        : ("全 " + total + " 個の景品");
      if (els.selectOrder) els.selectOrder.value = state.orderMode;
      if (els.selectCurtainMode) els.selectCurtainMode.value = state.curtainMode;
      if (els.checkStepReveal) els.checkStepReveal.checked = state.stepReveal;
      return;
    }

    if (state.view === "editor") {
      els.progress.textContent = "画像・賞名設定";
      renderEditorView();
      return;
    }

    if (state.view === "presenting") {
      var idx = Math.max(0, Math.min(state.currentIndex, total - 1));
      els.progress.textContent = (idx + 1) + " / " + total;
      if (els.btnPrev) {
        els.btnPrev.disabled = idx === 0 && state.scene === "closed";
      }
      if (els.btnNext) {
        els.btnNext.textContent = getNextButtonLabel();
      }
      if (els.fsProgress) {
        els.fsProgress.textContent = (idx + 1) + " / " + total;
      }
      if (els.btnFsPrev) {
        els.btnFsPrev.disabled = idx === 0 && state.scene === "closed";
      }
      if (els.btnFsNext) {
        els.btnFsNext.textContent = getNextButtonLabel().replace(" (Space)", "");
      }
      if (els.fsHud) {
        els.fsHud.classList.toggle("is-spotlight-dim", state.scene === "spotlight");
      }
      if (window.AppFullscreen) {
        window.AppFullscreen.syncUI();
      }

      if (els.chipStrip) {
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
      }
      renderStageCanvas();
      return;
    }

    // Summary view
    els.progress.textContent = "全 " + total + " 個一覧";
    els.summaryGrid.innerHTML = "";
    for (var s = 0; s < total; s++) {
      var sItem = state.items[s];
      var sMedia = getItemMedia(sItem);
      var card = document.createElement("button");
      card.type = "button";
      card.className = "showcase-summary-item";
      if (sItem.isGrand) card.classList.add("is-grand");
      card.setAttribute("data-index", String(s));

      if (sMedia.imageDataUrl) {
        var thumbWrap = document.createElement("div");
        thumbWrap.className = "summary-thumb";
        var sImg = document.createElement("img");
        sImg.src = sMedia.imageDataUrl;
        sImg.alt = sItem.title;
        thumbWrap.appendChild(sImg);
        card.appendChild(thumbWrap);
      }

      var numEl = document.createElement("span");
      numEl.className = "summary-num";
      numEl.textContent = getAwardDisplayTitle(sItem, s);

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

  // --- Navigation Actions ---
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
    enterItemAt(0, !state.stepReveal);
  }

  function revealCurrent() {
    if (state.view !== "presenting") return false;
    enterScene("reveal");
    return true;
  }

  function advance() {
    if (!state.open) return;
    if (state.view === "intro") {
      startPresentation();
      return;
    }
    if (state.view === "presenting") {
      if (state.scene === "closed") {
        enterScene("opening");
        return;
      }
      if (state.scene === "opening") {
        enterScene("title");
        return;
      }
      if (state.scene === "title") {
        enterScene("spotlight");
        return;
      }
      if (state.scene === "spotlight") {
        enterScene("reveal");
        return;
      }
      // state.scene === "reveal"
      if (state.currentIndex < state.items.length - 1) {
        enterItemAt(state.currentIndex + 1, !state.stepReveal);
      } else {
        stopDrumroll();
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
    stopDrumroll();
    if (state.scene === "reveal") {
      enterScene("spotlight");
      return;
    }
    if (state.scene === "spotlight") {
      enterScene("title");
      return;
    }
    if (state.scene === "title" || state.scene === "opening") {
      if (shouldCloseCurtainForIndex(state.currentIndex)) {
        enterScene("closed");
        return;
      }
    }
    if (state.currentIndex > 0) {
      enterItemAt(state.currentIndex - 1, false);
    }
  }

  function jumpTo(index, forceReveal) {
    if (index < 0 || index >= state.items.length) return;
    state.view = "presenting";
    enterItemAt(index, forceReveal);
  }

  function revealAllAndShowSummary() {
    stopDrumroll();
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

  function openEditor(fromView) {
    stopDrumroll();
    state.returnViewFromEditor = fromView || (state.view === "editor" ? "intro" : state.view);
    state.view = "editor";
    render();
  }

  function open(prizes) {
    state.rawPrizes = Array.isArray(prizes) ? prizes.slice() : [];
    state.view = "intro";
    state.open = true;
    preloadBuiltInMedia();
    rebuildItems();
    loadAllMedia().then(function () {
      if (state.open) render();
    });
    render();
  }

  function close() {
    if (!state.open) return;
    stopDrumroll();
    stopLoop();
    state.open = false;
    render();
    if (typeof state.config.onClose === "function") {
      state.config.onClose();
    }
  }

  function isOpen() {
    return state.open;
  }

  function blurIfButton(el) {
    if (el && typeof el.blur === "function") el.blur();
  }

  function handleKeyDown(ev) {
    if (!state.open) return;
    var tag = ev.target && ev.target.tagName;
    if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") {
      if (ev.key === "Escape" && state.view === "editor") {
        ev.preventDefault();
        state.view = state.returnViewFromEditor || "intro";
        render();
      }
      return;
    }

    if (ev.key === "Escape") {
      ev.preventDefault();
      if (state.view === "editor") {
        state.view = state.returnViewFromEditor || "intro";
        render();
      } else if (window.AppFullscreen && window.AppFullscreen.isActive()) {
        window.AppFullscreen.exit();
      } else {
        close();
      }
    } else if (ev.key === "f" || ev.key === "F") {
      ev.preventDefault();
      if (window.AppFullscreen) window.AppFullscreen.toggle();
    } else if (ev.key === " " || ev.key === "Enter" || ev.key === "ArrowRight") {
      if (state.view === "editor") return;
      ev.preventDefault();
      advance();
    } else if (ev.key === "ArrowLeft") {
      if (state.view === "editor") return;
      ev.preventDefault();
      prev();
    } else if (ev.key === "r" || ev.key === "R") {
      if (state.view === "presenting") {
        ev.preventDefault();
        state.items[state.currentIndex].revealed = false;
        enterItemAt(state.currentIndex, false);
      }
    } else if (ev.key === "g" || ev.key === "G") {
      if (state.view === "editor") return;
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

    if (els.btnClose) {
      els.btnClose.addEventListener("click", function () {
        blurIfButton(els.btnClose);
        close();
      });
    }
    if (els.btnFullscreen) {
      els.btnFullscreen.addEventListener("click", function () {
        blurIfButton(els.btnFullscreen);
        if (window.AppFullscreen) window.AppFullscreen.toggle();
      });
    }
    if (els.btnOpenEditorTop) {
      els.btnOpenEditorTop.addEventListener("click", function () {
        blurIfButton(els.btnOpenEditorTop);
        openEditor();
      });
    }
    if (els.btnIntroEditor) {
      els.btnIntroEditor.addEventListener("click", function () {
        blurIfButton(els.btnIntroEditor);
        openEditor("intro");
      });
    }
    if (els.btnEditorDone) {
      els.btnEditorDone.addEventListener("click", function () {
        blurIfButton(els.btnEditorDone);
        state.view = state.returnViewFromEditor || "intro";
        render();
      });
    }
    if (els.btnStart) {
      els.btnStart.addEventListener("click", function () {
        blurIfButton(els.btnStart);
        startPresentation();
      });
    }
    if (els.canvas) {
      els.canvas.addEventListener("click", function () {
        if (state.view === "presenting") advance();
      });
    }
    if (els.btnNext) {
      els.btnNext.addEventListener("click", function () {
        blurIfButton(els.btnNext);
        advance();
      });
    }
    if (els.btnPrev) {
      els.btnPrev.addEventListener("click", function () {
        blurIfButton(els.btnPrev);
        prev();
      });
    }
    if (els.btnReplay) {
      els.btnReplay.addEventListener("click", function () {
        blurIfButton(els.btnReplay);
        if (state.view === "presenting" && state.items[state.currentIndex]) {
          state.items[state.currentIndex].revealed = false;
          enterItemAt(state.currentIndex, false);
        }
      });
    }
    if (els.btnRevealAll) {
      els.btnRevealAll.addEventListener("click", function () {
        blurIfButton(els.btnRevealAll);
        revealAllAndShowSummary();
      });
    }
    if (els.btnRestart) {
      els.btnRestart.addEventListener("click", function () {
        blurIfButton(els.btnRestart);
        stopDrumroll();
        state.view = "intro";
        rebuildItems();
        render();
      });
    }
    if (els.btnFsPrev) {
      els.btnFsPrev.addEventListener("click", function () {
        blurIfButton(els.btnFsPrev);
        prev();
      });
    }
    if (els.btnFsNext) {
      els.btnFsNext.addEventListener("click", function () {
        blurIfButton(els.btnFsNext);
        advance();
      });
    }
    if (els.btnFsReplay) {
      els.btnFsReplay.addEventListener("click", function () {
        blurIfButton(els.btnFsReplay);
        if (state.view === "presenting" && state.items[state.currentIndex]) {
          state.items[state.currentIndex].revealed = false;
          enterItemAt(state.currentIndex, false);
        }
      });
    }
    if (els.btnFsExit) {
      els.btnFsExit.addEventListener("click", function () {
        blurIfButton(els.btnFsExit);
        if (window.AppFullscreen) window.AppFullscreen.exit();
      });
    }
    if (els.btnBackIntro) {
      els.btnBackIntro.addEventListener("click", function () {
        blurIfButton(els.btnBackIntro);
        stopDrumroll();
        state.view = "intro";
        rebuildItems();
        render();
      });
    }
    if (els.btnDone) {
      els.btnDone.addEventListener("click", function () {
        blurIfButton(els.btnDone);
        close();
      });
    }

    if (els.selectOrder) {
      els.selectOrder.addEventListener("change", function () {
        setOrderMode(els.selectOrder.value);
      });
    }
    if (els.selectCurtainMode) {
      els.selectCurtainMode.addEventListener("change", function () {
        state.curtainMode = els.selectCurtainMode.value || "grand_and_first";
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
        btn.blur();
        var idx = parseInt(btn.getAttribute("data-index"), 10);
        if (!isNaN(idx)) jumpTo(idx, false);
      });
    }

    if (els.summaryGrid) {
      els.summaryGrid.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("[data-index]") : null;
        if (!btn) return;
        btn.blur();
        var idx = parseInt(btn.getAttribute("data-index"), 10);
        if (!isNaN(idx)) jumpTo(idx, true);
      });
    }

    if (els.inputSingleImage) {
      els.inputSingleImage.addEventListener("change", function () {
        var file = els.inputSingleImage.files && els.inputSingleImage.files[0];
        var targetKey = state.editingTargetTitle;
        els.inputSingleImage.value = "";
        if (!file || !targetKey) return;
        resizeImageFile(file).then(function (dataUrl) {
          return saveMediaEntry(targetKey, { imageDataUrl: dataUrl });
        }).then(function () {
          renderEditorView();
        }).catch(function (err) {
          alert(err && err.message ? err.message : "画像の読み込みに失敗しました。");
        });
      });
    }

    if (els.btnBulkImages && els.inputBulkImages) {
      els.btnBulkImages.addEventListener("click", function () {
        els.inputBulkImages.value = "";
        els.inputBulkImages.click();
      });
      els.inputBulkImages.addEventListener("change", function () {
        var files = els.inputBulkImages.files ? Array.prototype.slice.call(els.inputBulkImages.files) : [];
        els.inputBulkImages.value = "";
        if (!files.length) return;

        var usedItemIdx = {};
        var assignments = [];
        var unmatchedFiles = [];

        // Match filenames containing prize title first
        for (var f = 0; f < files.length; f++) {
          var baseName = files[f].name.replace(/\.[^.]+$/, "").toLowerCase();
          var matchedIdx = -1;
          for (var i = 0; i < state.items.length; i++) {
            if (usedItemIdx[i]) continue;
            var tLower = state.items[i].title.toLowerCase();
            if (tLower && baseName.indexOf(tLower) >= 0) {
              matchedIdx = i;
              break;
            }
          }
          if (matchedIdx >= 0) {
            usedItemIdx[matchedIdx] = true;
            assignments.push({ title: state.items[matchedIdx].title, file: files[f] });
          } else {
            unmatchedFiles.push(files[f]);
          }
        }

        // Fill remaining items in order
        var nextItemIdx = 0;
        for (var u = 0; u < unmatchedFiles.length; u++) {
          while (nextItemIdx < state.items.length && usedItemIdx[nextItemIdx]) {
            nextItemIdx++;
          }
          if (nextItemIdx >= state.items.length) break;
          usedItemIdx[nextItemIdx] = true;
          assignments.push({ title: state.items[nextItemIdx].title, file: unmatchedFiles[u] });
        }

        Promise.all(assignments.map(function (a) {
          return resizeImageFile(a.file).then(function (dataUrl) {
            return saveMediaEntry(a.title, { imageDataUrl: dataUrl });
          });
        })).then(function () {
          renderEditorView();
        }).catch(function (err) {
          alert(err && err.message ? err.message : "画像の一括読み込みに失敗しました。");
        });
      });
    }

    if (els.overlay) {
      els.overlay.addEventListener("click", function (ev) {
        if (ev.target === els.overlay) {
          if (window.AppFullscreen && window.AppFullscreen.isActive()) return;
          close();
        }
      });
    }

    document.addEventListener("keydown", handleKeyDown);
  }

  function init(config) {
    state.config = config || {};
    cacheElements();
    if (window.NobilkunAnim) {
      state.nobilAnim = window.NobilkunAnim.createAnimState();
      window.NobilkunAnim.updateAnimState(state.nobilAnim, 0, "intro", false, 0, 1, true);
    }
    bindEvents();
    preloadBuiltInMedia();
    loadAllMedia();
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
