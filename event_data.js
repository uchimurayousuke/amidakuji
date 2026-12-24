(function () {
  "use strict";

  // Site-embedded production event data (loaded before app.js / prize_showcase.js).
  // Bump `dataVersion` whenever you update default names or prizes so existing browsers refresh automatically.
  window.EVENT_DATA = {
    dataVersion: "20261224-prizes-12",

    amidakuji: {
      names: [
        "参加者1", "参加者2", "参加者3", "参加者4", "参加者5", "参加者6",
        "参加者7", "参加者8", "参加者9", "参加者10", "参加者11", "参加者12"
      ],
      // Exact 12 prizes from イベント景品一覧.xlsx (all marked ★ as grand prizes; unit prices excluded).
      prizes: [
        "★お菓子詰め合わせ",
        "★お年玉",
        "★ステックコーヒーセット",
        "★お餅セット|餅・餅醤油・のり",
        "★Amazonギフト",
        "★カップ麺セット",
        "★スープ系セット",
        "★お菓子詰め合わせ",
        "★おつまみセット",
        "★お年玉",
        "★みかん",
        "★Amazonギフト"
      ]
    },

    // Optional built-in prize showcase media keyed by prize title (without leading "★").
    // Example: "お年玉": { awardTitle: "お年玉で賞", imageDataUrl: "images/otoshidama.jpg" }
    showcaseMedia: {},

    // Ready for embedded 〇× quiz data when provided.
    quiz: null
  };
})();
