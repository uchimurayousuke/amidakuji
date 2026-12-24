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

    quiz: {
      dataVersion: "20261224-quiz-10",
      questions: [
        {
          answer: "×",
          category: "",
          question: "内村君の靴のサイズは26センチ以上である。",
          explanation: "24.5cmまたは25cm"
        },
        {
          answer: "×",
          category: "",
          question: "一二三ビル(このビル)の2階までの中央階段は30段以上である。",
          explanation: "正解は24段"
        },
        {
          answer: "×",
          category: "",
          question: "チョコレートの消費量が世界一の国はドイツである。",
          explanation: "正解はスイス。1人当たりの年間消費量が長年上位です。"
        },
        {
          answer: "〇",
          category: "",
          question: "間瀬はNOBILに勤めて5年以上経つ。",
          explanation: "2020年6月から勤めています。"
        },
        {
          answer: "〇",
          category: "",
          question: "ひだかさんの漢字は「日髙」と書く。",
          explanation: "日髙将城さんは、はしご高です"
        },
        {
          answer: "〇",
          category: "",
          question: "大谷翔平選手の身長は190㎝以上ある。",
          explanation: "大谷翔平選手、身長193㎝！中学3年時は約180cm、高校1年時は約183cm、高校3年時は約192cm"
        },
        {
          answer: "×",
          category: "",
          question: "メロンパンの「メロン」は、メロンの果汁が入っていたことから名付けられた。",
          explanation: "表面の網目模様がマスクメロンに似ていることから名付けられた"
        },
        {
          answer: "〇",
          category: "",
          question: "オーストラリアは、人間よりカンガルーの方が多い",
          explanation: "人間より約2倍も多い"
        },
        {
          answer: "×",
          category: "",
          question: "タコの心臓は２つある。",
          explanation: "体全体に血を送る心臓1つ＋左右のエラに送る心臓2つの3つある"
        },
        {
          answer: "×",
          category: "",
          question: "おせち料理の「黒豆」には、「お金持ちになれますように」という意味が込められている。",
          explanation: "黒豆は「まめ（健康・勤勉）に働けますように」という願いが込められています。金運は「栗きんとん」"
        }
      ]
    }
  };
})();
