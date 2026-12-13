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
  // 入口の挨拶（2026-12-13 確定。読み上げ台本 docs/13_… の文面どおり＝ボイスと同じ）。
  // greeting＝初めての人（オープニングの台詞にも使う）／greetingReturn＝2回目以降／greetingDrawn＝今日の札を引いたあと
  greeting: "やあ、いらっしゃい。今日はちょっと変わった任務でさ、占い師をやってるんだ。\n札は学園のみんなが描かれた、特製のタロット。一日一枚、君のための札を引こう。\n……当たるかどうか？　それは、君次第かな",
  greetingReturn: "お帰り。今日も来てくれたんだね。\nさぁ、君の今日の一枚を引こうか",
  greetingDrawn: "今日の札はもう引いたよ。もう一度、見ていく？\n次の一枚は、また明日ね",
  // 挨拶のボイス（あるものだけ ▶VOICE が出る。null で非表示）
  greetingVoice: { first: "audio/voice/kuya_greeting.mp3", return: "audio/voice/kuya_greeting_return.mp3", drawn: "audio/voice/kuya_greeting_drawn.mp3" },
  // オープニング（初回訪問時に1セッション1回。?intro で強制再生）の一枚絵と字幕【ドラフト】
  // image が無い間は仮の夜空。16:9 の WebP を置けば差し替わる。最後の一枚は KV_IMAGE＋挨拶文
  intro: [
    { en: "PROLOGUE",  ja: "星の降る夜、学園の片隅に。",   image: "intro_01.webp" },
    { en: "A REQUEST", ja: "ひとつの依頼が、届いていた。", image: "intro_02.webp" },
  ],
};

/* 抽選の設定 */
const REVERSED_RATE = 0.45;     // 逆位置の確率（2026-12-13 作者指定で 30% → 45%）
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
const KV_VIDEO = "";            // 動画を置いたら "kv_loop.mp4" と書く（空なら静止画）。ファイルが無いのに名前を書くと、開くたびに 404 になる

/* 誕生日演出: "MM-DD"（日本時間）→ { name, greeting, card, line }。どれも省略可
   name:     キャラ名（portalCharacters と同じ表記）。入口の挨拶の枠が誕生日仕様になり、顔アイコンが出る
   greeting: その日の入口の挨拶（省略時は「今日は、◯◯の誕生日です。…」の定型【ドラフト】）
   card:     札番号。その日は必ずこの札が出る（正位置）
   line:     結果画面に出す特別な一言 */
const birthdays = {
  // "12-24": { name: "黒崎 詩音", greeting: "", card: 17, line: "" },
};

/* 時間帯の挨拶（朝・昼・夜…のドラフト文）は 2026-12-13 に廃止。ボイスのある3本（SITE.greeting / greetingReturn / greetingDrawn）に一本化した */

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
    upright:  { keywords: ["始まり", "自由", "可能性"], text: "", kuyaLine: "今日の君の一枚は『愚者』の正位置。まだ地図のない道へ、一歩を踏み出す札だよ。うまくやれるかなんて、歩き出す前に分かる人はいない。だから今日は、少しだけ身軽になってみて。……この札の主は、俺自身なんだけどね。俺だったら『大丈夫、まずは一歩だ』って言うかな。さぁ、君の声を響かせよう", voice: "audio/voice/kuya_00_u.mp3" },
    reversed: { keywords: ["無計画", "軽率", "迷走"], text: "", kuyaLine: "今日の君の一枚は『愚者』の逆位置。踏み出す気持ちが空回りしたり、逆に怖くて足が止まったりしやすい日だよ。どっちも、君が真剣な証拠だ。……俺も、勢いだけで飛び出して怒られたことが何度もあるからさ。今日は崖の縁で一度深呼吸して、足元を確かめてから行こう。さぁ、君の声を響かせよう", voice: "audio/voice/kuya_00_r.mp3" },
    charVoice: null,
  },
  {
    id: "01", numeral: "I", nameEn: "THE MAGICIAN", nameJa: "魔術師",
    characters: [{ name: "片桐 玄人", cv: "片桐" }],
    gem: "アメジスト",
    gemColors: ["#9966CC"],
    image: "cards/01_magician.webp", ogImage: "ogp/01.jpg",
    upright:  { keywords: ["創造", "才能", "始動"], text: "", kuyaLine: "今日の君の一枚は『魔術師』の正位置。必要な道具は、もう全部君の手の中にある、って札だよ。あとは使うと決めるだけ。考えていたことを、今日は形にしてみよう。片桐さんだったら、ペンを掲げて『顕現せよ――我が物語』って言いそうだね。君の物語の続きを書けるのは、君だけだ", voice: "audio/voice/kuya_01_u.mp3" },
    reversed: { keywords: ["空回り", "迷い", "手段の不足"], text: "", kuyaLine: "今日の君の一枚は『魔術師』の逆位置。やる気はあるのに、うまく形にならない日かもしれない。それは才能がないんじゃなくて、まだ道具の並べ方を探している途中なだけだよ。片桐さんなら、きっと『下書きは、何度書き直してもいいんですよ』って静かに笑うんじゃないかな。焦らず、一行ずつ進もう", voice: "audio/voice/kuya_01_r.mp3" },
    charVoice: null,
  },
  {
    id: "02", numeral: "II", nameEn: "THE HIGH PRIESTESS", nameJa: "女教皇",
    characters: [{ name: "呱々崎 璦萌", cv: "女狐 リラ" }],
    gem: "シトリン",
    gemColors: ["#E4C25A"],
    image: "cards/02_high_priestess.webp", ogImage: "ogp/02.jpg",
    upright:  { keywords: ["直感", "静けさ", "洞察"], text: "", kuyaLine: "今日の君の一枚は『女教皇』の正位置。答えは外じゃなくて、君の内側にもうある、って札だよ。今日は情報を集めすぎず、静かな時間を作ってみて。ふと浮かんだ直感が、案外正解だったりするんだ。璦萌だったら『んふふ、妾にはぜーんぶお見通しだよ？』って得意げに言いそうだね。君の中の声を、信じてあげて", voice: "audio/voice/kuya_02_u.mp3" },
    reversed: { keywords: ["気まぐれ", "秘密", "見落とし"], text: "", kuyaLine: "今日の君の一枚は『女教皇』の逆位置。考えすぎて、心の扉を閉めてしまいやすい日だよ。一人で抱えた答えは、時々ちょっとだけ歪むんだ。璦萌なら『ほらほら、難しい顔してないで、妾に話してみなよ』って袖を引っ張ってきそうだ。誰か一人に、気持ちを話してみよう", voice: "audio/voice/kuya_02_r.mp3" },
    charVoice: null,
  },
  {
    id: "03", numeral: "III", nameEn: "THE EMPRESS", nameJa: "女帝",
    characters: [{ name: "蜂城 美麗", cv: "HONEY" }],
    gem: "琥珀",
    gemColors: ["#E09A3C"],
    image: "cards/03_empress.webp", ogImage: "ogp/03.jpg",
    upright:  { keywords: ["豊かさ", "愛情", "実り"], text: "", kuyaLine: "今日の君の一枚は『女帝』の正位置。実りと愛情の札だ。誰かを育てたり、何かを丁寧に磨いたりすると、ちゃんと応えてくれる日だよ。美麗さんだったら、きっと『宝石も、人も。磨けば、光るのよ』って微笑むんだろうな。今日は自分のことも、少し甘やかしてあげて", voice: "audio/voice/kuya_03_u.mp3" },
    reversed: { keywords: ["浪費", "過保護", "停滞"], text: "", kuyaLine: "今日の君の一枚は『女帝』の逆位置。人に尽くしすぎて、自分が空っぽになりやすい日だよ。優しさは素敵だけど、君自身の手入れも忘れないで。美麗さんなら『原石だって、休ませてあげないと曇ってしまうわ』って言いそうだね。今夜は温かいものでも飲んで、早めに休もう", voice: "audio/voice/kuya_03_r.mp3" },
    charVoice: null,
  },
  {
    id: "04", numeral: "IV", nameEn: "THE EMPEROR", nameJa: "皇帝",
    characters: [{ name: "若宮 征士郎", cv: "？？？" }],
    gem: "ヘマタイト",
    gemColors: ["#5B5F6B"],
    image: "cards/04_emperor.webp", ogImage: "ogp/04.jpg",
    upright:  { keywords: ["責任", "統率", "安定"], text: "", kuyaLine: "今日の君の一枚は『皇帝』の正位置。土台を固めて、責任を引き受ける札だよ。計画を立てたり、ルールを決めたりするのに向いてる日だ。教官だったら……こほん。『浮ついている暇があるなら足元を固めろ。規律こそが、仲間を守る盾だ』……って言うだろうね。厳しいけど、その奥はいつだって仲間思いなんだ", voice: "audio/voice/kuya_04_u.mp3" },
    reversed: { keywords: ["頑固", "独断", "支配"], text: "", kuyaLine: "今日の君の一枚は『皇帝』の逆位置。全部を自分で背負おうとして、肩に力が入りすぎる日かもしれない。教官なら……『一人で抱え込むな。それは強さではなく、ただの慢心だ』。……なんてね。でも本当に、頼っていいんだよ。君の周りには、手を貸したい人がちゃんといる", voice: "audio/voice/kuya_04_r.mp3" },
    charVoice: null,
  },
  {
    id: "05", numeral: "V", nameEn: "THE HIEROPHANT", nameJa: "教皇",
    characters: [{ name: "鈴鳴 拳士郎", cv: "ベルナックル" }],
    gem: "ペリドット",            // 2026-11-08 確定（札の差し替えで宝石が赤→緑に。仕様書v1のカーネリアンから変更）
    gemColors: ["#A6D64B"],
    image: "cards/05_hierophant.webp", ogImage: "ogp/05.jpg",
    upright:  { keywords: ["信頼", "導き", "伝統"], text: "", kuyaLine: "今日の君の一枚は『教皇』の正位置。誰かに教わったり、教えたりすることで、絆が深まる札だよ。困ったら、信頼できる人に素直に聞いてみて。拳士郎だったら『なんとかなるって。とりあえずご飯食べるかい？』って、湯気の立つ皿を出してくれそうだね。一緒にご飯を食べる時間って、どんな説教より効くんだ", voice: "audio/voice/kuya_05_u.mp3" },
    reversed: { keywords: ["形式主義", "反発", "独りよがり"], text: "", kuyaLine: "今日の君の一枚は『教皇』の逆位置。『こうあるべき』に縛られて、窮屈になりやすい日だよ。教科書通りじゃなくても大丈夫。拳士郎なら『レシピなんて目安っス。最後は、食べる人の顔見て決めるんスよ』って言いそうだね。今日は、自分の味付けを信じてみよう", voice: "audio/voice/kuya_05_r.mp3" },
    charVoice: null,
  },
  {
    id: "06", numeral: "VI", nameEn: "THE LOVERS", nameJa: "恋人",
    characters: [{ name: "月怜 瑞穂", cv: "瑞浪 蓮" }, { name: "寿 律花", cv: "雛桜 律" }],
    gem: "白蝶貝＋緋色の宝石",
    gemColors: ["#F2E8DC", "#D7263D"],
    image: "cards/06_lovers.webp", ogImage: "ogp/06.jpg",
    upright:  { keywords: ["選択", "共鳴", "結びつき"], text: "", kuyaLine: "今日の君の一枚は『恋人』の正位置。大切な誰かと心を通わせて、何かを一緒に選ぶ札だよ。恋に限らず、友情や仲間との約束にも力が宿る日だ。瑞穂だったら『私の声が、誰かの支えになれるのなら』って真っ直ぐ言いそうだし、律ちゃんは『それって、まるで魔法みたいだよね』って笑いそうだね。君が選んだ人を、大事にしてあげて", voice: "audio/voice/kuya_06_u.mp3" },
    reversed: { keywords: ["すれ違い", "迷い", "誘惑"], text: "", kuyaLine: "今日の君の一枚は『恋人』の逆位置。気持ちがすれ違ったり、どっちを選ぶか決めきれなかったりする日かもしれない。そんな時こそ、言葉にするのが一番の近道だよ。律ちゃんなら『声には、世界を変える力があるの』って背中を押してくれる。瑞穂なら……うん、黙って隣に座ってくれるだろうな。一言だけ、本音を伝えてみよう", voice: "audio/voice/kuya_06_r.mp3" },
    charVoice: null,
  },
  {
    id: "07", numeral: "VII", nameEn: "THE CHARIOT", nameJa: "戦車",
    characters: [{ name: "瀬田 奏真", cv: "せいた" }],
    gem: "タイガーアイ",
    gemColors: ["#B5752A"],
    image: "cards/07_chariot.webp", ogImage: "ogp/07.jpg",
    upright:  { keywords: ["前進", "勝利", "推進力"], text: "", kuyaLine: "今日の君の一枚は『戦車』の正位置。迷いを振り切って、まっすぐ突き進む札だよ。決めたことがあるなら、今日がアクセルを踏む日だ。瀬田さんだったら『理屈は後でいい。これはただの『勘』だ』って、ハンドルを切りそうだね。君の勘も、案外いいところを突いてるよ", voice: "audio/voice/kuya_07_u.mp3" },
    reversed: { keywords: ["暴走", "焦り", "停滞"], text: "", kuyaLine: "今日の君の一枚は『戦車』の逆位置。勢いはあるのに、行き先がぶれて空回りしやすい日だよ。スピードを落とすのは、負けじゃない。瀬田さんなら『地図も見ずに飛ばすのは、プロのやることじゃない』ってぼそっと言いそうだね。一度停まって、ルートを引き直そう", voice: "audio/voice/kuya_07_r.mp3" },
    charVoice: null,
  },
  {
    id: "08", numeral: "VIII", nameEn: "STRENGTH", nameJa: "力",
    characters: [{ name: "護乃 豪", cv: "森野 ベアー" }],
    gem: "レッドジャスパー",
    gemColors: ["#A3362A"],
    image: "cards/08_strength.webp", ogImage: "ogp/08.jpg",
    upright:  { keywords: ["勇気", "忍耐", "内なる力"], text: "", kuyaLine: "今日の君の一枚は『力』の正位置。腕力じゃなくて、心の強さで獅子をなだめる札だよ。感情に振り回されそうな時ほど、君の芯の強さが試される。豪先輩だったら、ニカッと笑って『本当の強さは、その“意志”だ』って言うだろうね。今日の君なら、ちゃんと乗りこなせる", voice: "audio/voice/kuya_08_u.mp3" },
    reversed: { keywords: ["弱気", "無理", "自信の揺らぎ"], text: "", kuyaLine: "今日の君の一枚は『力』の逆位置。自分を信じきれなかったり、気持ちが暴れて抑えられなかったりする日かもしれない。豪先輩なら『無理に押さえつけなくていい。まず深呼吸だ』って、大きな手で背中を叩いてくれそうだね。強さは、一日で失くなったりしないよ", voice: "audio/voice/kuya_08_r.mp3" },
    charVoice: null,
  },
  {
    id: "09", numeral: "IX", nameEn: "THE HERMIT", nameJa: "隠者",
    characters: [{ name: "月景 遼", cv: "スナイパー" }, { name: "一色 紗理", cv: "？？？" }],
    gem: "エメラルド＋インペリアルトパーズ",
    gemColors: ["#2EA36B", "#E79A44"],
    image: "cards/09_hermit.webp", ogImage: "ogp/09.jpg",
    upright:  { keywords: ["探求", "内省", "静かな時間"], text: "", kuyaLine: "今日の君の一枚は『隠者』の正位置。ランタンを掲げて、一人で静かに答えを探す札だよ。今日は少し立ち止まって、自分の心の声を聴いてみて。月景先生なら『ノイズを減らせば、聴きたい信号は必ず見つかる』って言いそうだし、一色先生は『あー、だるい。……でも、面白い答えね』って笑いそうだ。焦らなくていい、灯りは消えないから", voice: "audio/voice/kuya_09_u.mp3" },
    reversed: { keywords: ["孤立", "閉ざす心", "頑なさ"], text: "", kuyaLine: "今日の君の一枚は『隠者』の逆位置。一人で考え込みすぎて、出口が見えなくなりやすい日だよ。隠者の灯りは、誰かの道を照らすためのものでもあるんだ。一色先生なら『抱え込むのは身体に悪いわよ。さっさと医務室に来なさい』って言うだろうし、月景先生は黙ってお茶を出してくれそうだね。今日は誰かに相談してみよう", voice: "audio/voice/kuya_09_r.mp3" },
    charVoice: null,
  },
  {
    id: "10", numeral: "X", nameEn: "WHEEL OF FORTUNE", nameJa: "運命の輪",
    characters: [{ name: "弼辺 徹", cv: "今仁 いたる" }],
    gem: "ラピスラズリ",
    gemColors: ["#2756A6"],
    image: "cards/10_wheel_of_fortune.webp", ogImage: "ogp/10.jpg",
    upright:  { keywords: ["転機", "好機", "巡り合わせ"], text: "", kuyaLine: "今日の君の一枚は『運命の輪』の正位置。流れが変わって、思わぬ巡り合わせがやってくる札だよ。ふと声をかけた人や、偶然開いたページに、チャンスが隠れてるかもしれない。徹さんだったら、目を輝かせて『それはもう、運命のカップリングよぉ！』って叫びそうだね。今日の出会いを、大事にしてみて", voice: "audio/voice/kuya_10_u.mp3" },
    reversed: { keywords: ["空回り", "予期せぬ変化", "タイミングのずれ"], text: "", kuyaLine: "今日の君の一枚は『運命の輪』の逆位置。タイミングが少しずつずれて、思い通りに回らない日かもしれない。でも輪は、止まったように見えても必ずまた回り出すんだ。徹さんなら『締め切り前の修羅場だって、いつかは終わるのよ……』って遠い目で言いそうだね。今日は無理に動かず、次の波を待とう", voice: "audio/voice/kuya_10_r.mp3" },
    charVoice: null,
  },
  {
    id: "11", numeral: "XI", nameEn: "JUSTICE", nameJa: "正義",
    characters: [{ name: "嘉地 杏子", cv: "an-nzu" }],
    gem: "ルビー",
    gemColors: ["#C21E3A"],
    image: "cards/11_justice.webp", ogImage: "ogp/11.jpg",
    upright:  { keywords: ["公正", "均衡", "決断"], text: "", kuyaLine: "今日の君の一枚は『正義』の正位置。剣と天秤で、物事をまっすぐ見極める札だよ。感情に流されず、自分が正しいと思う選択ができる日だ。杏子先輩だったら『迷うなら、一度刃を納めて、よく見なさい』って静かに言いそうだね。君の判断は、きっと君を裏切らない", voice: "audio/voice/kuya_11_u.mp3" },
    reversed: { keywords: ["偏り", "不公平", "優柔不断"], text: "", kuyaLine: "今日の君の一枚は『正義』の逆位置。天秤が片方に傾いて、物事が不公平に見えやすい日だよ。誰かを責めたくなったら、まず自分の心の天秤を確かめてみて。杏子先輩なら『焦って抜いた刃は、自分を斬るわよ』って、少し厳しく、でも優しく言うと思う。答えは、明日でも遅くないよ", voice: "audio/voice/kuya_11_r.mp3" },
    charVoice: null,
  },
  {
    id: "12", numeral: "XII", nameEn: "THE HANGED MAN", nameJa: "吊された男",
    characters: [{ name: "音染 悠理", cv: "大里 悠" }],
    gem: "タンザナイト",
    gemColors: ["#5A4FCF"],
    image: "cards/12_hanged_man.webp", ogImage: "ogp/12.jpg",
    upright:  { keywords: ["忍耐", "視点の転換", "試練"], text: "", kuyaLine: "今日の君の一枚は『吊された男』の正位置。思うように動けない時こそ、世界を逆さまから眺めてみる札だよ。いつもと違う角度から見ると、見落としていた答えが見つかるかもしれない。悠理さんだったら、穏やかに『やあ、たまには静かに待つのも、落ち着くね』って言いそうだね。今日は急がなくていい日だ", voice: "audio/voice/kuya_12_u.mp3" },
    reversed: { keywords: ["徒労", "あきらめ", "身動きの取れなさ"], text: "", kuyaLine: "今日の君の一枚は『吊された男』の逆位置。我慢しすぎて、自分の声が聞こえなくなりやすい日だよ。誰かのために耐えるのは立派だけど、君がいなくなったら意味がない。悠理さんなら『君の声で、君の気持ちを話していいんだよ』って言ってくれそうだね。今日は、自分の本音を一つだけ口にしてみよう", voice: "audio/voice/kuya_12_r.mp3" },
    charVoice: null,
  },
  {
    id: "13", numeral: "XIII", nameEn: "DEATH", nameJa: "死神",
    characters: [{ name: "天宮 澪", cv: "猫宮 レイン" }],
    gem: "キャッツアイ",
    gemColors: ["#B8B06A"],
    image: "cards/13_death.webp", ogImage: "ogp/13.jpg",
    upright:  { keywords: ["終わりと再生", "区切り", "変化"], text: "", kuyaLine: "今日の君の一枚は『死神』の正位置。名前は怖いけど、本当は『一つの幕が下りて、次の幕が上がる』札なんだ。手放すことで、新しいものが入ってくる余白ができる日だよ。澪だったら、くるりと一回転して『幕が下りたら、次の舞台の準備をするだけだよ』って笑いそうだね。終わりは、始まりの合図だ", voice: "audio/voice/kuya_13_u.mp3" },
    reversed: { keywords: ["未練", "停滞", "変化への抵抗"], text: "", kuyaLine: "今日の君の一枚は『死神』の逆位置。終わらせるべきことを、ずるずる引き延ばしてしまいやすい日だよ。変わるのが怖いのは、それだけ大事にしてきた証拠だ。澪なら『アタシだって怖いよ。でも、踊り出したら止まらないでしょ？』って手を差し出してくれそうだね。小さな一歩でいいから、次へ進もう", voice: "audio/voice/kuya_13_r.mp3" },
    charVoice: null,
  },
  {
    id: "14", numeral: "XIV", nameEn: "TEMPERANCE", nameJa: "節制",
    characters: [{ name: "振須 響", cv: "シャカ助（フリスク）" }],
    gem: "ミントガーネット",
    gemColors: ["#7FD3A1"],
    image: "cards/14_temperance.webp", ogImage: "ogp/14.jpg",
    upright:  { keywords: ["調和", "節度", "バランス"], text: "", kuyaLine: "今日の君の一枚は『節制』の正位置。二つの杯の水を混ぜ合わせて、ちょうどいい加減を見つける札だよ。無理せず、偏らず、心と体のバランスを整えるのにいい日だ。響だったら『なんや、おもろそうやん！　とりあえずこれ食うて、頭すっきりさせよか』ってミントを差し出してきそうだね。一息ついて、リズムを取り戻そう", voice: "audio/voice/kuya_14_u.mp3" },
    reversed: { keywords: ["不均衡", "浪費", "無理のしすぎ"], text: "", kuyaLine: "今日の君の一枚は『節制』の逆位置。何かに偏りすぎたり、ペースが乱れたりしやすい日だよ。頑張りすぎも、怠けすぎも、どっちも少しだけ戻せば大丈夫。響なら『ちょい詰めすぎちゃう？　一粒で気分変えてこ』って肩を叩きそうだね。今日は意識して、ひと休みを挟もう", voice: "audio/voice/kuya_14_r.mp3" },
    charVoice: null,
  },
  {
    id: "15", numeral: "XV", nameEn: "THE DEVIL", nameJa: "悪魔",
    characters: [{ name: "狐森 雪人", cv: "雪狐" }],
    gem: "ブラックオパール",
    gemColors: ["#2B3350"],
    image: "cards/15_devil.webp", ogImage: "ogp/15.jpg",
    upright:  { keywords: ["執着", "誘惑", "迷い"], text: "", kuyaLine: "今日の君の一枚は『悪魔』の正位置。何かに縛られて、やめたいのにやめられない状態を表す札だよ。でもよく見ると、この札の鎖はゆるく掛かってるだけなんだ。外そうと思えば、自分で外せる。雪人だったら、真面目な顔で『僕が、道を斬り拓きます』って言いそうだね。君を縛るものを、一つだけ手放してみよう", voice: "audio/voice/kuya_15_u.mp3" },
    reversed: { keywords: ["解放", "決別", "目覚め"], text: "", kuyaLine: "今日の君の一枚は『悪魔』の逆位置。悪魔の札は、逆さになると『鎖がほどける』っていう、実はいい意味になるんだ。悪い習慣や重たい思い込みから、抜け出すチャンスの日だよ。雪人なら『やめると決めた今日が、一番早い日ですよ』って、眼鏡を直しながら言いそうだね。身軽になった君で、前を向こう", voice: "audio/voice/kuya_15_r.mp3" },
    charVoice: null,
  },
  {
    id: "16", numeral: "XVI", nameEn: "THE TOWER", nameJa: "塔",
    characters: [{ name: "晴山 樹", cv: "晴樹" }],
    gem: "ルチルクォーツ",
    gemColors: ["#D9B36A"],
    image: "cards/16_tower.webp", ogImage: "ogp/16.jpg",
    upright:  { keywords: ["転換", "衝撃", "突破"], text: "", kuyaLine: "今日の君の一枚は『塔』の正位置。予想外の出来事で、積み上げたものが揺れる札だよ。驚くかもしれないけど、崩れたのは古い思い込みの方かもしれない。樹だったら『面白いじゃん、受けて立とうじゃないの！』って、むしろワクワクしそうだね。想定外は、新しいルートが見つかる合図だよ", voice: "audio/voice/kuya_16_u.mp3" },
    reversed: { keywords: ["回避", "崩れかけ", "先延ばし"], text: "", kuyaLine: "今日の君の一枚は『塔』の逆位置。大きな崩れは避けられたけど、どこかにひびが入っている、という札だよ。小さな違和感は、今のうちに直しておこう。樹なら『バグは見つけた時が一番直しやすいんだよね』って言いそうだ。今日のうちに、気になっていたことを一つ片付けよう", voice: "audio/voice/kuya_16_r.mp3" },
    charVoice: null,
  },
  {
    id: "17", numeral: "XVII", nameEn: "THE STAR", nameJa: "星",
    characters: [{ name: "黒崎 詩音", cv: "―" }],
    gem: "スターサファイア",
    gemColors: ["#2B4C9A"],
    image: "cards/17_star.webp", ogImage: "ogp/17.jpg",
    upright:  { keywords: ["希望", "ひらめき", "癒し"], text: "", kuyaLine: "今日の君の一枚は『星』の正位置。嵐のあとの夜空に、希望の星が瞬く札だよ。疲れていた心が、少しずつ癒やされていく日だ。願いごとを言葉にしてみるのもいいね。詩音だったら、優しく笑って『みんなの物語は、私が護るわ』って言うだろうな。君の物語も、ちゃんと続いていくよ", voice: "audio/voice/kuya_17_u.mp3" },
    reversed: { keywords: ["失望", "自信のゆらぎ", "理想とのずれ"], text: "", kuyaLine: "今日の君の一枚は『星』の逆位置。希望が見えにくくて、自分の願いが分からなくなりやすい日だよ。でも星は、雲に隠れていても消えたわけじゃない。詩音なら『あら、そんな顔して。ほら、上を向いて』って、からかうみたいに背中を押してくれそうだね。小さな楽しみを一つ、見つけてみよう", voice: "audio/voice/kuya_17_r.mp3" },
    charVoice: null,
  },
  {
    id: "18", numeral: "XVIII", nameEn: "THE MOON", nameJa: "月",
    characters: [{ name: "月惺 あめ", cv: "惺月" }],
    gem: "ムーンストーン",
    gemColors: ["#DCE3F0"],
    image: "cards/18_moon.webp", ogImage: "ogp/18.jpg",
    upright:  { keywords: ["不安", "幻想", "揺らぎ"], text: "", kuyaLine: "今日の君の一枚は『月』の正位置。月明かりの夜みたいに、先がはっきり見えなくて不安になりやすい札だよ。でも夜は、夢や直感が冴える時間でもあるんだ。あめさんだったら、そっとお菓子を差し出して『……どうぞ。あなたに、必要な味です』って言いそうだね。焦らず、甘いものでも食べて、夜明けを待とう", voice: "audio/voice/kuya_18_u.mp3" },
    reversed: { keywords: ["霧が晴れる", "真実", "落ち着き"], text: "", kuyaLine: "今日の君の一枚は『月』の逆位置。もやもやしていたことの霧が晴れて、本当のことが見えてくる札だよ。不安の正体が分かれば、怖さはずっと小さくなる。あめさんなら『今夜は、優しい夢が見られますように』って、静かに微笑むんじゃないかな。今日はぐっすり眠れそうだね", voice: "audio/voice/kuya_18_r.mp3" },
    charVoice: null,
  },
  {
    id: "19", numeral: "XIX", nameEn: "THE SUN", nameJa: "太陽",
    characters: [{ name: "孤ヶ爪 ミヤコ", cv: "テトミヤ" }],
    gem: "サンストーン",
    gemColors: ["#F0893C"],
    image: "cards/19_sun.webp", ogImage: "ogp/19.jpg",
    upright:  { keywords: ["成功", "活力", "祝福"], text: "", kuyaLine: "今日の君の一枚は『太陽』の正位置。全部の札の中でも、とびきり明るい札だよ。やることが上手くいって、自然と笑顔が増える日だ。ミヤコさんだったら『そういう事なら、みゃーこに任せてね！』って一番乗りで駆け出しそうだね。今日は思いきり、君らしく輝いておいで", voice: "audio/voice/kuya_19_u.mp3" },
    reversed: { keywords: ["過信", "不調", "一時の曇り"], text: "", kuyaLine: "今日の君の一枚は『太陽』の逆位置。太陽が雲に隠れて、元気が少しだけ足りない日だよ。でも、曇りの日も太陽はちゃんとそこにある。ミヤコさんなら『今日はおひさまもお昼寝中だね。みゃーこも一緒に休憩！』って笑いそうだ。無理に明るく振る舞わなくていいからね", voice: "audio/voice/kuya_19_r.mp3" },
    charVoice: null,
  },
  {
    id: "20", numeral: "XX", nameEn: "JUDGEMENT", nameJa: "審判",
    characters: [{ name: "久遠 戒", cv: "？？？" }],
    gem: "アレキサンドライト",
    gemColors: ["#4C8E7A", "#9A4F7A"],
    image: "cards/20_judgement.webp", ogImage: "ogp/20.jpg",
    upright:  { keywords: ["復活", "決意", "覚醒"], text: "", kuyaLine: "今日の君の一枚は『審判』の正位置。ラッパの音に呼ばれて、眠っていたものが目を覚ます札だよ。諦めかけていたことに、もう一度挑むチャンスが来るかもしれない。久遠神父だったら、穏やかに『迷える子羊かね。……さあ、呼ばれているよ』って言いそうだね。その呼び声に、応えてみよう", voice: "audio/voice/kuya_20_u.mp3" },
    reversed: { keywords: ["後悔", "ためらい", "聞き逃した声"], text: "", kuyaLine: "今日の君の一枚は『審判』の逆位置。過去のことが気になって、一歩が出にくい日かもしれない。でも、昔の自分を裁き続けなくていいんだ。久遠神父なら『過ちを数えるより、今日の祈りを数えなさい』なんて、意味深に笑いそうだね。……あの人の言葉、時々ドキッとするんだよな。今日は自分を許してあげよう", voice: "audio/voice/kuya_20_r.mp3" },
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
    upright:  { keywords: ["完成", "達成", "一体感"], text: "", kuyaLine: "今日の君の一枚は『世界』の正位置。長い旅がひとつ完成して、全部がひとつの輪で繋がる札だよ。ここまで頑張ってきた君を、ちゃんと褒めてあげて。この札は、俺と雪人と詩音、三人の札なんだ。雪人なら『ここまで来ましたね』って微笑むだろうし、詩音は『まだまだ、物語は続くわよ』って言うだろうな。さぁ、君の声を響かせよう", voice: "audio/voice/kuya_21_u.mp3" },
    reversed: { keywords: ["未完", "あと一歩", "停滞"], text: "", kuyaLine: "今日の君の一枚は『世界』の逆位置。ゴールはすぐそこなのに、最後の一ピースが見つからない日だよ。でも、未完成ってことは、まだ楽しめる続きがあるってことだ。俺たち三人も、何度も遠回りしてきたからさ。雪人は『焦らず、最後まで丁寧に』、詩音は『結末は、急がなくていいの』って言いそうだね。さぁ、君の声を響かせよう", voice: "audio/voice/kuya_21_r.mp3" },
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
  // ルナからのメッセージ（2026-12-13。読み上げ台本の文面どおり）と、その声
  message: "……よくぞ、すべての札を巡ったのう。\n妾はずっと札の裏側から、そなたを見守っておったよ。\nそなたが引いた一枚一枚が、そなたの物語の一頁じゃ。\nこれからも、己の声を信じて進むがよい",
  voice: "audio/voice/luna.mp3",
};

/* キャラソン（結果画面「TODAY'S SONG」。2026-11-11）
   ポータル index.html の musics と同じ曲。**新曲が出たらポータルとここの両方に追加する**。
   キーは tarotData の characters[].name と同じ表記。曲の無いキャラ（詩音・久遠）は書かない＝枠ごと非表示 */
const characterSongs = {
  "宵月 空夜":   [{ title: "Shattered Skies 【Side: Sky】", url: "https://youtu.be/E3VK3FY9aRU" }],
  "狐森 雪人":   [{ title: "白銀の残響 【Side: Snow】", url: "https://youtu.be/qPkyC4R_FMs" }],
  "天宮 澪":     [{ title: "レイニーキャット・グルーヴ", url: "https://youtu.be/1OvzyPwushI" }],
  "晴山 樹":     [{ title: "最強コンテニュー！", url: "https://youtu.be/FXrCbpcx0g8" }],
  "鈴鳴 拳士郎": [{ title: "この食卓が約束の場所", url: "https://youtu.be/Y1jGzbyolMs" }],
  "嘉地 杏子":   [{ title: "籠中独白", url: "https://youtu.be/bV-LxqzRRZs" }],
  "月景 遼":     [{ title: "Sound Sniper", url: "https://youtu.be/tQ4GdGBXKUM" }],
  "月惺 あめ":   [{ title: "月光のレシピ", url: "https://youtu.be/_iO-fhgY44s" }],
  "寿 律花":     [{ title: "マカロン・マジック！", url: "https://youtu.be/oZbCrHeESig" }],
  "音染 悠理":   [{ title: "静寂のレゾナンス", url: "https://youtu.be/9IZTCrU6Uus" }],
  "片桐 玄人":   [{ title: "顕現せよ我が物語", url: "https://youtu.be/KQ4A00VgxrA" }],
  "月怜 瑞穂":   [{ title: "蒼のメロディー", url: "https://youtu.be/TRTXt_4OmiQ" }, { title: "怜水閃 Clear Sky", url: "https://youtu.be/T9weX02q6-E" }],
  "護乃 豪":     [{ title: "SUPER WILD", url: "https://youtu.be/6nxCNDYN8-Q" }],
  "振須 響":     [{ title: "SHARPENS YOU UP!", url: "https://youtu.be/VEQmF3HMCEU" }],
  "蜂城 美麗":   [{ title: "JUDGMENT EYE", url: "https://youtu.be/4nN5tEK5MPU" }],
  "瀬田 奏真":   [{ title: "Route Finder", url: "https://youtu.be/drL7-AWHtDc" }],
  "孤ヶ爪 ミヤコ": [{ title: "First Runner's Beat", url: "https://youtu.be/JRTWOZhgYco" }],
  "弼辺 徹":     [{ title: "世界は一冊の薄い本", url: "https://youtu.be/3ISm376x6pw" }],
  "呱々崎 璦萌": [{ title: "神様！ぜんりょくエール！", url: "https://youtu.be/WcspzHUGQmk" }],
  "若宮 征士郎": [{ title: "伴奏者 ―ACCOMPANIST―", url: "https://youtu.be/JulwBF77Jmw" }],
  "一色 紗理":   [{ title: "午前三時の処方箋", url: "https://youtu.be/JhSJAtN4W_U" }],
};

/* 要石のカット（結果画面の宝石。2026-11-11・割り当てはドラフト）。キーは札の id、並びは gemColors と同じ順。
   kind: "round"=ブリリアント / "step"=角型（エメラルドカット） / "cab"=丸い磨き石（カボション）
   fx:   "band"=光の帯 / "star"=六条の星 / "sheen"=青白い光 / "flecks"=遊色・粒（fc に色） / "metal"=金属光沢 / "needles"=金の針 / "shift"=2色が入れ替わる（1石で gemColors の2色を使う）
   書いていない札は round 1石になる */
const OPAL_FLECKS = ["#38E1C6", "#5C7CFF", "#FF5FA2", "#F6D34A", "#52E06A"];
const gemCuts = {
  "00": [{ kind: "step" }],                       // アクアマリン
  "01": [{ kind: "round" }],                      // アメジスト
  "02": [{ kind: "round" }],                      // シトリン
  "03": [{ kind: "cab" }],                        // 琥珀
  "04": [{ kind: "cab", fx: "metal" }],           // ヘマタイト
  "05": [{ kind: "round" }],                      // ペリドット
  "06": [{ kind: "cab", fx: "sheen" }, { kind: "round" }],   // 白蝶貝＋緋色の宝石
  "07": [{ kind: "cab", fx: "band" }],            // タイガーアイ
  "08": [{ kind: "cab" }],                        // レッドジャスパー
  "09": [{ kind: "step" }, { kind: "round" }],    // エメラルド＋インペリアルトパーズ
  "10": [{ kind: "cab", fx: "flecks", fc: ["#E8C873", "#F4E3A8"] }],   // ラピスラズリ（金の粒）
  "11": [{ kind: "round" }],                      // ルビー
  "12": [{ kind: "step" }],                       // タンザナイト
  "13": [{ kind: "cab", fx: "band" }],            // キャッツアイ
  "14": [{ kind: "round" }],                      // ミントガーネット
  "15": [{ kind: "cab", fx: "flecks", fc: OPAL_FLECKS }],    // ブラックオパール（遊色）
  "16": [{ kind: "round", fx: "needles" }],       // ルチルクォーツ
  "17": [{ kind: "cab", fx: "star" }],            // スターサファイア
  "18": [{ kind: "cab", fx: "sheen" }],           // ムーンストーン
  "19": [{ kind: "cab", fx: "flecks", fc: ["#FFE0A3", "#FFF3D6", "#FFB45C"] }],   // サンストーン
  "20": [{ kind: "round", fx: "shift" }],         // アレキサンドライト（色変わり）
  "21": [{ kind: "step" }, { kind: "cab", fx: "flecks", fc: OPAL_FLECKS }, { kind: "cab", fx: "star" }],   // 三石
};

const CARD_BACK = "cards/back.webp";

if (typeof module !== "undefined") {
  module.exports = { SITE, REVERSED_RATE, tarotData, extraCard, CARD_BACK, characterSongs, gemCuts };
}
