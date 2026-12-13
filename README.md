# 言ノ葉のアルカナ 〜空夜のタロット占い〜

『ボイスコネクトメモリアル』の宵月空夜が占い師として「今日の一枚」を引いてくれる、無料のタロット占い（本編とは別のIF・お祭り企画）。

- 公式ポータル: https://kuyavoice.github.io/voice-connect-memorial/
- 原作（カクヨム）: https://kakuyomu.jp/works/2912051602671195569

## 開発

静的サイト（HTML / CSS / JS）。任意の静的サーバーで `index.html` を開く。

```
npx serve .
```

Tailwind CSS はビルド済みの `tailwind.css` を読む。`index.html` / `app.js` / `tarot-data.js` のクラスを足した・変えたら作り直す。

```
bash scripts/tailwind/build.sh
```

札データは `tarot-data.js`。共有ページと OGP 画像はスクリプトで一括生成する。

```
node scripts/build-share.mjs
python scripts/build_ogp.py
```

`?debug=1` を付けると、日付の手動指定と図鑑の全開放・初期化ができる。`?intro` でオープニングを強制再生する。

## 表記

- この占いは娯楽としてお楽しみください。
- 本編とは別のIF・お祭り企画です。

© 2025-2026 言峰空也 / VOICE CONNECT MEMORIAL PROJECT
