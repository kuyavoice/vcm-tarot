/* 『言ノ葉のアルカナ』の Tailwind 設定（以前は index.html 内の tailwind.config に書いていたものと同じ内容）。
   ビルド: bash scripts/tailwind/build.sh  → プロジェクト直下の tailwind.css を作り直す */
module.exports = {
  // クラス名は、HTML と JS の文字列（テンプレートや classList.add("…")）から拾う
  content: ["./index.html", "./app.js", "./tarot-data.js"],
  theme: {
    extend: {
      colors: {
        night:    '#060913',
        midnight: '#0B1026',
        deepblue: '#111A3A',
        accent:   '#87CEEB',
        gold:     '#D4AF6A',   // 占い用の差し色
      },
      fontFamily: {
        en:     ['Oswald', 'sans-serif'],
        jp:     ['"Noto Sans JP"', 'sans-serif'],
        tarot:  ['Cinzel', 'Oswald', 'serif'],
      },
    },
  },
};
