// 札ごとの共有用ページを tarot-data.js から一括生成する。
// share/NN-u.html（正位置）・share/NN-r.html（逆位置）＝「Xでシェア」のリンク先。X のカードに、向きの合った絵が出る。
// share/NN.html（向きの表示なし）＝以前のリンク先。すでに投稿されたリンクのために残す。
// OGP画像の生成に使う ogp/_manifest.json も書き出す。
// 使い方: node scripts/build-share.mjs
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { SITE, tarotData } = require(resolve(root, "tarot-data.js"));

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => SITE.url + p.replace(/^\/+/, "");

const shareDir = resolve(root, "share");
mkdirSync(shareDir, { recursive: true });
mkdirSync(resolve(root, "ogp"), { recursive: true });

const variants = [["", "", ""], ["-u", "【正位置】", "-u"], ["-r", "【逆位置】", "-r"]];   // [ファイル名の末尾, 題の札, 画像の末尾]
for (const card of tarotData) for (const [suffix, posLabel, imgSuffix] of variants) {
  const who = card.group || card.characters.map((c) => c.name).join("・");
  const ogImage = card.ogImage.replace(/\.jpg$/, `${imgSuffix}.jpg`);
  const title = `${card.numeral} ${card.nameEn}（${card.nameJa}）${posLabel}── ${who}｜${SITE.title}${SITE.subtitle ? " " + SITE.subtitle : ""}`;
  const desc = `${SITE.title}：宵月空夜が引いてくれる今日の一枚。あなたの札は？ 22枚の札はすべて『ボイスコネクトメモリアル』のキャラクター。`;
  const pageUrl = abs(`share/${card.id}${suffix}.html`);
  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="robots" content="noindex">
  <meta name="description" content="${esc(desc)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${esc(abs(ogImage))}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:url" content="${esc(pageUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(SITE.title)}｜ボイスコネクトメモリアル">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${esc(abs(ogImage))}">
  <style>html,body{margin:0;background:#060913;color:#fff;font-family:sans-serif}p{padding:2rem;text-align:center;font-size:14px}a{color:#D4AF6A}</style>
</head>
<body>
  <p>${esc(SITE.title)}へ移動します…　<a href="../">移動しない場合はこちら</a></p>
  <script>location.replace("../");</script>
</body>
</html>
`;
  writeFileSync(resolve(shareDir, `${card.id}${suffix}.html`), html, "utf8");
}

// OGP生成スクリプト（scripts/build_ogp.py）向けのマニフェスト
const manifest = {
  site: { title: SITE.title, subtitle: SITE.subtitle || "", titleEn: SITE.titleEn, url: SITE.url },
  cards: tarotData.map((c) => ({
    id: c.id, numeral: c.numeral, nameEn: c.nameEn, nameJa: c.nameJa,
    who: c.group || c.characters.map((x) => x.name).join("・"),
    cv: c.characters.map((x) => x.cv).join("・"),
    image: c.image, ogImage: c.ogImage,
  })),
};
writeFileSync(resolve(root, "ogp", "_manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
console.log(`share/00.html 〜 share/${tarotData.at(-1).id}.html と、正位置（-u）・逆位置（-r）の版を生成（${tarotData.length}枚 × 3）。ogp/_manifest.json を更新。`);
