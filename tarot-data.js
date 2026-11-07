/* =====================================================================
   『言ノ葉のアルカナ 〜空夜のタロット占い〜』 札データ
   ---------------------------------------------------------------------
   - 文章（text / kuyaLine）・ボイス（voice / charVoice）は後から差し替える前提。
     空欄（"" / null）のままでも画面は崩れない。
   - CV表記は公式サイト（voice-connect-memorial）の characterData を正とする。
     「？？？」「―」もそのまま表示する。
   - keywords は一般的なタロットの意味から起こした【ドラフト】。監修後に差し替える。
   - ブラウザ（<script>）と Node（共有ページ・OGP生成スクリプト）の両方から読める。
   ===================================================================== */

const SITE = {
  title: "言ノ葉のアルカナ",        // 正式名（2026-11-08 決定）
  subtitle: "〜空夜のタロット占い〜",
  titleEn: "KOTONOHA ARCANA",
  url: "https://kuyavoice.github.io/vcm-tarot/",
  portalUrl: "https://kuyavoice.github.io/voice-connect-memorial/",
  xUrl: "https://x.com/ku_yavoice",
  youtubeUrl: "https://www.youtube.com/@VoiceConnectMemorial",
  hashtags: ["#言ノ葉アルカナ", "#ボイスコネクトメモリアル"],
  // 入口の挨拶文【ドラフト・未監修】。オープニングの台詞にも使う
  greeting: "……ようこそ。ここは学園に届いた、ちょっと変わった依頼の片隅。\n今日の一枚、引いていきませんか。",
  // オープニング（初回訪問時に1セッション1回。?intro で強制再生）の一枚絵と字幕【ドラフト】
  // image が無い間は仮の夜空。16:9 の WebP を置けば差し替わる。最後の一枚は KV_IMAGE＋挨拶文
  intro: [
    { en: "PROLOGUE",  ja: "星の降る夜、学園の片隅に。",   image: "intro_01.webp" },
    { en: "A REQUEST", ja: "ひとつの依頼が、届いていた。", image: "intro_02.webp" },
  ],
};

/* 抽選の設定 */
const REVERSED_RATE = 0.3;      // 逆位置の確率（仮・調整可）
const NAVIGATOR_RATE = 0.03;    // 代理案内役が出る確率（navigators が空なら無効）

/* 音（docs/素材リスト.md の C 項と同じファイル名。置くだけで鳴る。無いものは無音） */
const AUDIO = {
  bgmVolume: 0.5,
  seVolume: 0.8,
  bgm: {
    main:    "audio/bgm/main.mp3",     // 入口・引く・図鑑
    result:  "audio/bgm/result.mp3",   // 結果画面（無ければ main を続ける）
    opening: "audio/bgm/opening.mp3",  // オープニング（無ければ main）
  },
  se: {
    shuffle:   "audio/se/shuffle.mp3",
    spread:    "audio/se/spread.mp3",
    pick:      "audio/se/pick.mp3",
    flip:      "audio/se/flip.mp3",
    reveal:    "audio/se/reveal.mp3",
    reversed:  "audio/se/reversed.mp3",
    ui:        "audio/se/ui.mp3",
    register:  "audio/se/register.mp3",
    celebrate: "audio/se/celebrate.mp3",
    extra:     "audio/se/extra.mp3",
  },
};

/* 拡張枠（§10）。設定するだけで有効になる差し込み口 */
const KV_IMAGE = "kv.webp";     // 入口キービジュアル（16:9）
const KV_VIDEO = "kv_loop.mp4"; // あれば動画、なければ静止画

/* 誕生日演出: "MM-DD" → { card: 札番号, line: 特別な一言 } */
const birthdays = {
  // "12-24": { card: 17, line: "" },
};

/* 代理案内役: 空夜の代わりに占う日がある（確率 NAVIGATOR_RATE） */
const navigators = [
  // { name: "狐森 雪人", greeting: "", linePrefix: "雪人の一言" },
];

const tarotData = [
  {
    id: "00", numeral: "0", nameEn: "THE FOOL", nameJa: "愚者",
    characters: [{ name: "宵月 空夜", cv: "言峰 空也" }],
    gem: "アクアマリン",
    gemColors: ["#7FD8E8"],
    image: "cards/00_fool.webp", ogImage: "ogp/00.jpg",
    upright:  { keywords: ["始まり", "自由", "可能性"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["無計画", "軽率", "迷走"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "01", numeral: "I", nameEn: "THE MAGICIAN", nameJa: "魔術師",
    characters: [{ name: "片桐 玄人", cv: "片桐" }],
    gem: "アメジスト",
    gemColors: ["#9966CC"],
    image: "cards/01_magician.webp", ogImage: "ogp/01.jpg",
    upright:  { keywords: ["創造", "才能", "始動"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["空回り", "迷い", "手段の不足"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "02", numeral: "II", nameEn: "THE HIGH PRIESTESS", nameJa: "女教皇",
    characters: [{ name: "呱々崎 璦萌", cv: "女狐 リラ" }],
    gem: "シトリン",
    gemColors: ["#E4C25A"],
    image: "cards/02_high_priestess.webp", ogImage: "ogp/02.jpg",
    upright:  { keywords: ["直感", "静けさ", "洞察"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["気まぐれ", "秘密", "見落とし"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "03", numeral: "III", nameEn: "THE EMPRESS", nameJa: "女帝",
    characters: [{ name: "蜂城 美麗", cv: "HONEY" }],
    gem: "琥珀",
    gemColors: ["#E09A3C"],
    image: "cards/03_empress.webp", ogImage: "ogp/03.jpg",
    upright:  { keywords: ["豊かさ", "愛情", "実り"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["浪費", "過保護", "停滞"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "04", numeral: "IV", nameEn: "THE EMPEROR", nameJa: "皇帝",
    characters: [{ name: "若宮 征士郎", cv: "？？？" }],
    gem: "ヘマタイト",
    gemColors: ["#5B5F6B"],
    image: "cards/04_emperor.webp", ogImage: "ogp/04.jpg",
    upright:  { keywords: ["責任", "統率", "安定"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["頑固", "独断", "支配"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "05", numeral: "V", nameEn: "THE HIEROPHANT", nameJa: "教皇",
    characters: [{ name: "鈴鳴 拳士郎", cv: "ベルナックル" }],
    gem: "ペリドット",            // 2026-11-08 確定（札の差し替えで宝石が赤→緑に。仕様書v1のカーネリアンから変更）
    gemColors: ["#A6D64B"],
    image: "cards/05_hierophant.webp", ogImage: "ogp/05.jpg",
    upright:  { keywords: ["信頼", "導き", "伝統"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["形式主義", "反発", "独りよがり"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "06", numeral: "VI", nameEn: "THE LOVERS", nameJa: "恋人",
    characters: [{ name: "月怜 瑞穂", cv: "瑞浪 蓮" }, { name: "寿 律花", cv: "雛桜 律" }],
    gem: "白蝶貝＋緋色の宝石",
    gemColors: ["#F2E8DC", "#D7263D"],
    image: "cards/06_lovers.webp", ogImage: "ogp/06.jpg",
    upright:  { keywords: ["選択", "共鳴", "結びつき"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["すれ違い", "迷い", "誘惑"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "07", numeral: "VII", nameEn: "THE CHARIOT", nameJa: "戦車",
    characters: [{ name: "瀬田 奏真", cv: "せいた" }],
    gem: "タイガーアイ",
    gemColors: ["#B5752A"],
    image: "cards/07_chariot.webp", ogImage: "ogp/07.jpg",
    upright:  { keywords: ["前進", "勝利", "推進力"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["暴走", "焦り", "停滞"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "08", numeral: "VIII", nameEn: "STRENGTH", nameJa: "力",
    characters: [{ name: "護乃 豪", cv: "森野 ベアー" }],
    gem: "レッドジャスパー",
    gemColors: ["#A3362A"],
    image: "cards/08_strength.webp", ogImage: "ogp/08.jpg",
    upright:  { keywords: ["勇気", "忍耐", "内なる力"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["弱気", "無理", "自信の揺らぎ"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "09", numeral: "IX", nameEn: "THE HERMIT", nameJa: "隠者",
    characters: [{ name: "月景 遼", cv: "スナイパー" }, { name: "一色 紗理", cv: "？？？" }],
    gem: "エメラルド＋インペリアルトパーズ",
    gemColors: ["#2EA36B", "#E79A44"],
    image: "cards/09_hermit.webp", ogImage: "ogp/09.jpg",
    upright:  { keywords: ["探求", "内省", "静かな時間"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["孤立", "閉ざす心", "頑なさ"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "10", numeral: "X", nameEn: "WHEEL OF FORTUNE", nameJa: "運命の輪",
    characters: [{ name: "弼辺 徹", cv: "今仁 いたる" }],
    gem: "ラピスラズリ",
    gemColors: ["#2756A6"],
    image: "cards/10_wheel_of_fortune.webp", ogImage: "ogp/10.jpg",
    upright:  { keywords: ["転機", "好機", "巡り合わせ"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["空回り", "予期せぬ変化", "タイミングのずれ"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "11", numeral: "XI", nameEn: "JUSTICE", nameJa: "正義",
    characters: [{ name: "嘉地 杏子", cv: "an-nzu" }],
    gem: "ルビー",
    gemColors: ["#C21E3A"],
    image: "cards/11_justice.webp", ogImage: "ogp/11.jpg",
    upright:  { keywords: ["公正", "均衡", "決断"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["偏り", "不公平", "優柔不断"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "12", numeral: "XII", nameEn: "THE HANGED MAN", nameJa: "吊された男",
    characters: [{ name: "音染 悠理", cv: "大里 悠" }],
    gem: "タンザナイト",
    gemColors: ["#5A4FCF"],
    image: "cards/12_hanged_man.webp", ogImage: "ogp/12.jpg",
    upright:  { keywords: ["忍耐", "視点の転換", "試練"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["徒労", "あきらめ", "身動きの取れなさ"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "13", numeral: "XIII", nameEn: "DEATH", nameJa: "死神",
    characters: [{ name: "天宮 澪", cv: "猫宮 レイン" }],
    gem: "キャッツアイ",
    gemColors: ["#B8B06A"],
    image: "cards/13_death.webp", ogImage: "ogp/13.jpg",
    upright:  { keywords: ["終わりと再生", "区切り", "変化"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["未練", "停滞", "変化への抵抗"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "14", numeral: "XIV", nameEn: "TEMPERANCE", nameJa: "節制",
    characters: [{ name: "振須 響", cv: "シャカ助（フリスク）" }],
    gem: "ミントガーネット",
    gemColors: ["#7FD3A1"],
    image: "cards/14_temperance.webp", ogImage: "ogp/14.jpg",
    upright:  { keywords: ["調和", "節度", "バランス"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["不均衡", "浪費", "無理のしすぎ"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "15", numeral: "XV", nameEn: "THE DEVIL", nameJa: "悪魔",
    characters: [{ name: "狐森 雪人", cv: "雪狐" }],
    gem: "ブラックオパール",
    gemColors: ["#2B3350"],
    image: "cards/15_devil.webp", ogImage: "ogp/15.jpg",
    upright:  { keywords: ["執着", "誘惑", "迷い"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["解放", "決別", "目覚め"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "16", numeral: "XVI", nameEn: "THE TOWER", nameJa: "塔",
    characters: [{ name: "晴山 樹", cv: "晴樹" }],
    gem: "ルチルクォーツ",
    gemColors: ["#D9B36A"],
    image: "cards/16_tower.webp", ogImage: "ogp/16.jpg",
    upright:  { keywords: ["転換", "衝撃", "突破"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["回避", "崩れかけ", "先延ばし"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "17", numeral: "XVII", nameEn: "THE STAR", nameJa: "星",
    characters: [{ name: "黒崎 詩音", cv: "―" }],
    gem: "スターサファイア",
    gemColors: ["#2B4C9A"],
    image: "cards/17_star.webp", ogImage: "ogp/17.jpg",
    upright:  { keywords: ["希望", "ひらめき", "癒し"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["失望", "自信のゆらぎ", "理想とのずれ"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "18", numeral: "XVIII", nameEn: "THE MOON", nameJa: "月",
    characters: [{ name: "月惺 あめ", cv: "惺月" }],
    gem: "ムーンストーン",
    gemColors: ["#DCE3F0"],
    image: "cards/18_moon.webp", ogImage: "ogp/18.jpg",
    upright:  { keywords: ["不安", "幻想", "揺らぎ"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["霧が晴れる", "真実", "落ち着き"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "19", numeral: "XIX", nameEn: "THE SUN", nameJa: "太陽",
    characters: [{ name: "孤ヶ爪 ミヤコ", cv: "テトミヤ" }],
    gem: "サンストーン",
    gemColors: ["#F0893C"],
    image: "cards/19_sun.webp", ogImage: "ogp/19.jpg",
    upright:  { keywords: ["成功", "活力", "祝福"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["過信", "不調", "一時の曇り"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "20", numeral: "XX", nameEn: "JUDGEMENT", nameJa: "審判",
    characters: [{ name: "久遠 戒", cv: "？？？" }],
    gem: "アレキサンドライト",
    gemColors: ["#4C8E7A", "#9A4F7A"],
    image: "cards/20_judgement.webp", ogImage: "ogp/20.jpg",
    upright:  { keywords: ["復活", "決意", "覚醒"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["後悔", "ためらい", "聞き逃した声"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
  {
    id: "21", numeral: "XXI", nameEn: "THE WORLD", nameJa: "世界",
    characters: [
      { name: "宵月 空夜", cv: "言峰 空也" },
      { name: "狐森 雪人", cv: "雪狐" },
      { name: "黒崎 詩音", cv: "―" },
    ],
    group: "トライスター",
    gem: "三石（アクアマリン・ブラックオパール・スターサファイア）",
    gemColors: ["#7FD8E8", "#2B3350", "#2B4C9A"],
    image: "cards/21_world.webp", ogImage: "ogp/21.jpg",
    upright:  { keywords: ["完成", "達成", "一体感"], text: "", kuyaLine: "", voice: null },
    reversed: { keywords: ["未完", "あと一歩", "停滞"], text: "", kuyaLine: "", voice: null },
    charVoice: null,
  },
];

/* 称号（図鑑の登録数で決まる）【ドラフト】。min 以上で到達 */
const ranks = [
  { min: 0,  ja: "星見習い", en: "APPRENTICE" },
  { min: 11, ja: "星読み",   en: "STAR READER" },
  { min: 22, ja: "星詠み",   en: "STAR SINGER" },
  { min: 33, ja: "星導き",   en: "STAR GUIDE" },
  { min: 44, ja: "星繋ぎ",   en: "STAR CONNECTOR" },
];

/* 祝福演出（図鑑を開いたとき一度だけ）【文言はドラフト】 */
const celebrations = {
  // 称号到達: ranks の index をキーに
  rank: {
    1: "11枚の札が、あなたの星図に灯りました。",
    2: "22枚。半分の星が、あなたの手の中に。",
    3: "33枚。夜空の輪郭が、もう見えてきました。",
    4: "すべての星が繋がりました。札の裏で見守っていた人が、こちらを向きます。",
  },
  // 連続日数の節目
  streak: {
    7:   { en: "ONE WEEK OF STARS",   msg: "一週間、毎日ここに来てくれました。空夜も、ちょっと嬉しそうです。" },
    30:  { en: "ONE MONTH OF STARS",  msg: "ひと月ぶんの星。あなたの夜は、もう星図になっています。" },
    100: { en: "100 DAYS OF STARS",   msg: "百日。ここまで通ってくれた人に、空夜は言葉を探しています。" },
    365: { en: "ONE YEAR OF STARS",   msg: "一年。空夜と、ルナと、あなたの星が一周しました。" },
  },
};

/* 公式ポータルのキャラ番号と立ち絵（「今日の相棒」の導線。characterData の並びと同じ） */
const portalCharacters = {
  "宵月 空夜": { id: "01", img: "kuya_normal.webp" },     "狐森 雪人": { id: "02", img: "yukihito_normal.webp" },
  "黒崎 詩音": { id: "03", img: "shion_normal.webp" },    "月怜 瑞穂": { id: "04", img: "mizuho_normal.webp" },
  "寿 律花":   { id: "05", img: "ritsuka_normal.webp" },  "晴山 樹":   { id: "06", img: "itsuki_normal.webp" },
  "護乃 豪":   { id: "07", img: "gou_normal.webp" },      "嘉地 杏子": { id: "08", img: "kyoko_normal.webp" },
  "弼辺 徹":   { id: "09", img: "itaru_normal.webp" },    "鈴鳴 拳士郎": { id: "10", img: "kenshirou_normal.webp" },
  "振須 響":   { id: "11", img: "hibiki_normal.webp" },   "瀬田 奏真": { id: "12", img: "soma_normal.webp" },
  "蜂城 美麗": { id: "13", img: "mirei_normal.webp" },    "天宮 澪":   { id: "14", img: "rei_normal.webp" },
  "孤ヶ爪 ミヤコ": { id: "15", img: "miyako_normal.webp" }, "片桐 玄人": { id: "16", img: "kurodo_normal.webp" },
  "音染 悠理": { id: "17", img: "yuri_normal.webp" },     "呱々崎 璦萌": { id: "18", img: "tamamo_normal.webp" },
  "月惺 あめ": { id: "19", img: "ame_normal.webp" },      "若宮 征士郎": { id: "20", img: "seishirou_normal.webp" },
  "一色 紗理": { id: "21", img: "sari_normal.webp" },     "月景 遼":   { id: "22", img: "ryo_normal.webp" },
  "久遠 戒":   { id: "23", img: "kai_normal.webp" },
};

/* 図鑑コンプリートで開放されるエクストラカード */
const extraCard = {
  id: "EX", nameEn: "LUNA", nameJa: "ルナ",
  image: "cards/ex_luna.webp",
  message: "", // ルナからの短いメッセージ【未定】
};

const CARD_BACK = "cards/back.webp";

if (typeof module !== "undefined") {
  module.exports = { SITE, REVERSED_RATE, tarotData, extraCard, CARD_BACK };
}
