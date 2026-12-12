// 読み上げ台本（docs/13_読み上げ文_ElevenLabs用タグ付き.md）から、表示用の文章と音声ファイル名を tarot-data.js に入れる。
//   node scripts/import-readings.mjs            書き込む
//   node scripts/import-readings.mjs --dry      結果を表示するだけ
// 台本の [タグ] を外し、読み間違い対策でかなにした語を元の表記へ戻す（台本の「読み方をかなにした語」の表と同じ）。
// 文章は kuyaLine（空夜の語り）に入れる。台本を直したら、もう一度実行すれば上書きされる。
import fs from "node:fs";

const dry = process.argv.includes("--dry");
const root = new URL("../", import.meta.url);
const mdName = fs.readdirSync(new URL("docs/", root)).find((n) => /読み上げ文.*タグ付き\.md$/.test(n));
if (!mdName) throw new Error("docs/ に台本（…読み上げ文…タグ付き.md）がありません");
const md = fs.readFileSync(new URL("docs/" + mdName, root), "utf8").replace(/\r\n/g, "\n");

// かな → 元の表記（長いものから順に）。「れい」は死神（13）のときだけ澪に戻す
const BACK = [
  ["ふだのぬし", "札の主"], ["ふだ", "札"], ["わらわ", "妾"], ["いたるさん", "徹さん"], ["みれいさん", "美麗さん"],
  ["きょうこ先輩", "杏子先輩"], ["いつき", "樹"], ["ゆきひと", "雪人"], ["たまも", "璦萌"], ["つきかげ先生", "月景先生"],
  ["りっちゃん", "律ちゃん"], ["ゆうりさん", "悠理さん"], ["くおん神父", "久遠神父"], ["ごう先輩", "豪先輩"], ["けんしろう", "拳士郎"],
  ["しおん", "詩音"], ["せたさん", "瀬田さん"], ["かたぎりさん", "片桐さん"], ["ひびき", "響"], ["崖のふち", "崖の縁"], ["ひとピース", "一ピース"],
];
function clean(raw, cardNo) {
  let t = raw.replace(/\[clears throat\]\s*/g, "こほん。").replace(/\[[^\]]*\]\s*/g, "").replace(/[ \t]+/g, " ").trim();
  t = t.replace(/([。！？…』」])[ \t]+/g, "$1");   // タグを外した跡の半角空白だけ詰める（全角空白は残す）
  for (const [k, v] of BACK) t = t.split(k).join(v);
  if (cardNo === 13) t = t.replace(/れい(だったら|なら)/g, "澪$1");
  return t;
}
// 「### 見出し `ファイル名.mp3…`」の直後のコードブロックを拾う
const blocks = {};
for (const m of md.matchAll(/^###[^\n]*`([a-z0-9_]+\.mp3)[^`]*`[^\n]*\n+```\n([\s\S]*?)\n```/gm)) blocks[m[1]] = m[2].trim();
const luna = (md.match(/# EXTRA ルナ[\s\S]*?```\n([\s\S]*?)\n```/) || [])[1];

let js = fs.readFileSync(new URL("tarot-data.js", root), "utf8");
const q = (s) => JSON.stringify(s);
let count = 0;
for (let n = 0; n <= 21; n++) {
  const id = String(n).padStart(2, "0");
  for (const [side, key] of [["upright", "u"], ["reversed", "r"]]) {
    const file = `kuya_${id}_${key}.mp3`, raw = blocks[file];
    if (!raw) { console.warn("台本に無い:", file); continue; }
    const text = clean(raw, n), hasAudio = fs.existsSync(new URL("audio/voice/" + file, root));
    // id: "NN" の札の中の upright / reversed の行だけを書き換える
    const cardAt = js.indexOf(`id: "${id}"`);
    if (cardAt < 0) throw new Error("札が見つからない: " + id);
    const re = new RegExp(`(${side}:\\s*\\{ keywords: \\[[^\\]]*\\], text: )"(?:[^"\\\\]|\\\\.)*"(, kuyaLine: )"(?:[^"\\\\]|\\\\.)*"(, voice: )(?:null|"[^"]*")( \\})`);
    const tail = js.slice(cardAt), m = tail.match(re);
    if (!m) throw new Error(`行が見つからない: ${id} ${side}`);
    const line = `${m[1]}""${m[2]}${q(text)}${m[3]}${hasAudio ? q("audio/voice/" + file) : "null"}${m[4]}`;
    js = js.slice(0, cardAt) + tail.replace(re, () => line);
    count++;
    if (dry) console.log(`\n[${id} ${side}]${hasAudio ? "" : "（音声なし）"}\n${text}`);
  }
}
const greet = { greeting: "kuya_greeting.mp3", greetingReturn: "kuya_greeting_return.mp3", greetingDrawn: "kuya_greeting_drawn.mp3" };
const out = { count, greetings: Object.fromEntries(Object.entries(greet).map(([k, f]) => [k, blocks[f] ? clean(blocks[f], -1) : null])), luna: luna ? clean(luna, -1) : null };
if (dry) console.log("\n" + JSON.stringify(out, null, 1));
else { fs.writeFileSync(new URL("tarot-data.js", root), js); console.log(`札の文章 ${count} 本を書き込みました`); console.log(JSON.stringify(out.greetings, null, 1)); console.log(out.luna); }
