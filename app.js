/* =====================================================================
   『空夜の占い』 app.js
   画面: entry（入口）/ draw（引く）/ result（結果）/ dex（図鑑）
   保存: localStorage（vcm-tarot:seed / draws / dex / extra）
   ===================================================================== */
(() => {
  "use strict";

  /* ---------- 定数・ユーティリティ ---------- */
  const LS = {
    seed:  "vcm-tarot:seed",
    draws: "vcm-tarot:draws",
    dex:   "vcm-tarot:dex",
    extra: "vcm-tarot:extra",   // EXTRA開放演出を見たか
    bgm:   "vcm-tarot:bgm",     // ミュート状態
  };
  const CARD_COUNT = tarotData.length;      // 22
  const DEX_TOTAL  = CARD_COUNT * 2;        // 44
  const DEBUG = new URLSearchParams(location.search).get("debug") === "1";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? Math.min(ms, 120) : ms));

  const load = (key, fallback) => {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  };
  const save = (key, val) => { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* private mode etc. */ } };

  /* ---------- 日本時間の日付キー ---------- */
  const JST_MS = 9 * 60 * 60 * 1000;
  let debugDate = sessionStorage.getItem("vcm-tarot:debug-date") || null;
  function jstDateKey(ms = Date.now()) {
    return new Date(ms + JST_MS).toISOString().slice(0, 10);
  }
  function todayKey() { return (DEBUG && debugDate) || jstDateKey(); }
  function shiftKey(key, days) {
    const d = new Date(key + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
  // 次の JST 0:00 までのミリ秒
  function msToNextMidnightJST() {
    const now = Date.now();
    const jst = new Date(now + JST_MS);
    const next = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() + 1) - JST_MS;
    return Math.max(0, next - now);
  }

  /* ---------- 個人シードと疑似乱数 ---------- */
  function getSeed() {
    let seed = load(LS.seed, null);
    if (!seed) {
      const buf = new Uint32Array(4);
      crypto.getRandomValues(buf);
      seed = Array.from(buf, (n) => n.toString(16).padStart(8, "0")).join("");
      save(LS.seed, seed);
    }
    return seed;
  }
  // cyrb53: 文字列 → 53bit ハッシュ
  function hash53(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  // mulberry32
  function rng(str) {
    let a = hash53(str) >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 抽選ロジック（§4） ---------- */
  function rawCardFor(seed, key) {
    const r = rng(seed + "|" + key);
    return Math.floor(r() * CARD_COUNT);
  }
  // その日の札を決める（記録があれば記録を優先）
  function drawFor(key) {
    const draws = load(LS.draws, {});
    if (draws[key]) return { ...draws[key], recorded: true };

    const seed = getSeed();
    const r = rng(seed + "|" + key);
    let card = Math.floor(r() * CARD_COUNT);
    let reversed = r() < REVERSED_RATE;

    // 誕生日演出: 該当日はその札を必ず出す
    const mmdd = key.slice(5);
    const bday = birthdays[mmdd];
    if (bday && Number.isInteger(bday.card)) {
      return { card: bday.card, reversed: false, special: bday.line || "", recorded: false };
    }

    // 前日と同じ札は避ける（乱数を一段進めて引き直す）
    const yKey = shiftKey(key, -1);
    const yCard = draws[yKey] ? draws[yKey].card : rawCardFor(seed, yKey);
    let guard = 0;
    while (card === yCard && guard++ < 8) {
      card = Math.floor(r() * CARD_COUNT);
      reversed = r() < REVERSED_RATE;
    }

    // 代理案内役（navigators が空なら無効）
    let navigator = null;
    if (navigators.length && r() < NAVIGATOR_RATE) {
      navigator = navigators[Math.floor(r() * navigators.length)];
    }
    return { card, reversed, navigator, recorded: false };
  }
  function recordDraw(key, draw) {
    const draws = load(LS.draws, {});
    draws[key] = { card: draw.card, reversed: draw.reversed, navigator: draw.navigator?.name || null, special: draw.special || null };
    save(LS.draws, draws);
    const dex = load(LS.dex, {});
    const dexKey = tarotData[draw.card].id + (draw.reversed ? "-r" : "-u");
    if (!dex[dexKey]) { dex[dexKey] = key; save(LS.dex, dex); }
  }
  const hasDrawnToday = () => Boolean(load(LS.draws, {})[todayKey()]);

  /* ---------- 札の DOM 生成 ---------- */
  function cardMarkup(card, { faceUp = false, extraClass = "" } = {}) {
    const frontPh = card
      ? `<div class="ph">
           <span class="num">${esc(card.numeral)}</span>
           <span class="en">${esc(card.nameEn)}</span>
           <span class="ja">${esc(card.nameJa)}</span>
           <span class="chr">${esc(card.characters ? card.characters.map((c) => c.name).join("／") : "")}</span>
         </div>
         <img src="${esc(card.image)}" alt="${esc(card.nameEn)} ${esc(card.nameJa)}" decoding="async" onerror="this.style.opacity=0">`
      : "";
    return `
      <div class="tcard ${faceUp ? "flipped" : ""} ${extraClass}">
        <div class="tcard-inner">
          <div class="face back">
            <div class="ph"><span class="lbl">LUNA</span></div>
            <img src="${esc(CARD_BACK)}" alt="" decoding="async" onerror="this.style.opacity=0">
          </div>
          <div class="face front">${frontPh}</div>
        </div>
      </div>`;
  }

  /* ---------- 結果の描き込み（結果画面・図鑑モーダル共用） ---------- */
  function renderCardDetail(container, cardIdx, reversed, opts = {}) {
    const card = tarotData[cardIdx];
    const side = reversed ? card.reversed : card.upright;
    const posLabel = reversed ? "逆位置" : "正位置";
    const posEn = reversed ? "REVERSED" : "UPRIGHT";
    const chars = card.characters.map((c) => `<span class="whitespace-nowrap">${esc(c.name)}<span class="text-white/45 text-xs ml-1">CV. ${esc(c.cv)}</span></span>`).join("<span class='text-white/30 mx-2'>／</span>");
    const kws = (side.keywords || []).map((k) => `<span class="kw">${esc(k)}</span>`).join("");
    const navigatorName = opts.navigatorName || "空夜";
    const lineLabel = opts.navigatorName ? `${esc(opts.navigatorName)}の一言` : "空夜の一言";
    const voiceBtn = side.voice
      ? `<button class="voice-play clip-tag inline-flex items-center gap-2 font-en tracking-widest text-xs px-4 py-2 border border-gold text-gold hover:bg-gold hover:text-night transition-colors" data-src="${esc(side.voice)}" data-next="${esc(card.charVoice || "")}">▶ VOICE</button>`
      : "";

    container.innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-5 gap-7 md:gap-10 items-start">
        <div class="md:col-span-2 flex justify-center">
          <div class="card-view ${reversed ? "is-reversed" : ""} relative w-[62vw] max-w-[260px] md:max-w-none md:w-full cursor-zoom-in" title="タップで拡大">
            <div class="glow"></div>
            ${cardMarkup(card, { faceUp: true })}
          </div>
        </div>
        <div class="md:col-span-3 flex flex-col gap-5">
          <div>
            <p class="font-tarot text-gold text-sm tracking-[.3em]">${esc(card.numeral)}</p>
            <h3 class="font-tarot font-bold text-3xl sm:text-4xl tracking-[.08em] leading-tight mt-1">${esc(card.nameEn)}</h3>
            <p class="font-jp font-bold text-lg text-white/85 tracking-wider">${esc(card.nameJa)}</p>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <span class="pos-badge ${reversed ? "bg-deepblue text-accent border border-accent/50" : "bg-gold text-night"} font-jp font-bold text-xs px-3 py-1 tracking-wider">${posLabel}<span class="font-en ml-2 opacity-70">${posEn}</span></span>
            ${card.group ? `<span class="font-jp text-xs text-white/50">${esc(card.group)}</span>` : ""}
          </div>
          <p class="font-jp text-sm leading-relaxed">${chars}</p>
          ${kws ? `<div class="flex flex-wrap gap-2">${kws}</div>` : ""}
          ${side.text ? `<p class="font-jp text-sm leading-[1.9] text-white/80 whitespace-pre-line">${esc(side.text)}</p>` : ""}
          ${(opts.special || side.kuyaLine) ? `
            <div class="kuya-line">
              <p class="font-en text-[10px] tracking-[.3em] text-gold mb-1">${lineLabel}</p>
              <p class="font-jp text-sm sm:text-base leading-relaxed whitespace-pre-line">${esc(opts.special || side.kuyaLine)}</p>
            </div>` : ""}
          ${voiceBtn ? `<div>${voiceBtn}</div>` : ""}
          <p class="font-jp text-[11px] text-white/40 tracking-wider">美麗の鑑定 ── 要石：<span class="text-gold/80">${esc(card.gem)}</span></p>
        </div>
      </div>`;

    // 拡大
    const view = $(".card-view", container);
    view.addEventListener("click", () => openZoom(card, reversed));
    // 音声（差し込み口）
    $(".voice-play", container)?.addEventListener("click", (e) => playVoice(e.currentTarget.dataset.src, e.currentTarget.dataset.next));
  }

  /* ---------- 全画面拡大 ---------- */
  const zoom = $("#zoom"), zoomBody = $("#zoom-body");
  function openZoom(card, reversed) {
    zoomBody.innerHTML = `<div class="card-view ${reversed ? "is-reversed" : ""} relative">${cardMarkup(card, { faceUp: true })}</div>`;
    zoom.classList.remove("hidden");
  }
  function closeZoom() { zoom.classList.add("hidden"); zoomBody.innerHTML = ""; }
  $("#zoom-close").addEventListener("click", closeZoom);
  zoom.addEventListener("click", (e) => { if (e.target === zoom) closeZoom(); });

  /* ---------- 音声の差し込み口（§10） ---------- */
  let voiceAudio = null;
  function playVoice(src, next) {
    if (!src) return;
    voiceAudio?.pause();
    voiceAudio = new Audio(src);
    voiceAudio.play().catch(() => {});
    if (next) voiceAudio.addEventListener("ended", () => { voiceAudio = new Audio(next); voiceAudio.play().catch(() => {}); }, { once: true });
  }
  // AI音声の表記はボイスが1本でも設定されていれば表示
  if (tarotData.some((c) => c.upright.voice || c.reversed.voice || c.charVoice)) $("#ai-voice-note").classList.remove("hidden");

  /* ---------- BGM の差し込み口（§10） ---------- */
  if (BGM_URL) {
    const btn = $("#bgm-btn");
    const bgm = new Audio(BGM_URL); bgm.loop = true; bgm.volume = .35;
    let muted = load(LS.bgm, true);
    const sync = () => { btn.textContent = muted ? "♪" : "♪ ON"; btn.classList.toggle("bg-gold", !muted); btn.classList.toggle("text-night", !muted); };
    btn.classList.remove("hidden"); sync();
    btn.addEventListener("click", () => { muted = !muted; save(LS.bgm, muted); muted ? bgm.pause() : bgm.play().catch(() => {}); sync(); });
  }

  /* ---------- 入口のキービジュアル（動画があれば動画） ---------- */
  (function mountKv() {
    const box = $("#kv-media");
    const img = document.createElement("img");
    img.src = KV_IMAGE; img.alt = "占い師の空夜"; img.className = "absolute inset-0 w-full h-full object-cover object-top";
    img.decoding = "async"; img.onerror = () => { img.style.opacity = 0; };
    box.appendChild(img);
    if (KV_VIDEO) {
      const v = document.createElement("video");
      v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
      v.className = "absolute inset-0 w-full h-full object-cover object-top";
      v.addEventListener("error", () => v.remove(), { once: true });
      v.addEventListener("canplay", () => box.appendChild(v), { once: true });
      v.src = KV_VIDEO;
    }
  })();

  /* ---------- 画面切替（hash ルーティング） ---------- */
  const screens = ["entry", "draw", "result", "dex"];
  let countdownTimer = null;
  function show(name) {
    screens.forEach((s) => $(`#screen-${s}`).classList.toggle("hidden", s !== name));
    $('[data-nav="dex"]').classList.toggle("text-gold", name === "dex");
    window.scrollTo({ top: 0, behavior: "instant" });
    clearInterval(countdownTimer);
    if (name === "entry") renderEntry();
    if (name === "draw") renderFan();
    if (name === "result") renderResult();
    if (name === "dex") renderDex();
  }
  function route() {
    const h = (location.hash || "#entry").slice(1);
    if (h === "draw" && hasDrawnToday()) { location.replace("#result"); return; }
    if (h === "result" && !hasDrawnToday()) { location.replace("#draw"); return; }
    show(screens.includes(h) ? h : "entry");
  }
  window.addEventListener("hashchange", route);

  /* ---------- ENTRY ---------- */
  function renderEntry() {
    $("#site-title").textContent = SITE.title;
    $("#site-title-en").textContent = SITE.titleEn;
    const todays = hasDrawnToday() ? drawFor(todayKey()) : null;
    const navName = todays?.navigator;
    const nav = navName ? navigators.find((n) => n.name === navName) : null;
    $("#greeting").textContent = nav?.greeting || SITE.greeting;
    $("#navigator-tag").textContent = nav?.name || "宵月 空夜";
    $("#btn-draw").textContent = todays ? "今日の一枚を見る" : "今日の一枚を引く";
    $("#btn-draw").setAttribute("href", todays ? "#result" : "#draw");
  }

  /* ---------- DRAW（扇状の裏面 → めくり） ---------- */
  function renderFan() {
    const fan = $("#fan");
    fan.classList.remove("picking");
    const n = window.innerWidth < 640 ? 7 : 9;
    const spread = window.innerWidth < 640 ? 9 : 7; // 1枚あたりの角度
    const radius = window.innerWidth < 640 ? 320 : 460;
    fan.innerHTML = Array.from({ length: n }, (_, i) => cardMarkup(null)).join("");
    [...fan.children].forEach((el, i) => {
      const a = (i - (n - 1) / 2) * spread;
      const rad = a * Math.PI / 180;
      el.style.setProperty("--rot", a + "deg");
      el.style.setProperty("--x", (Math.sin(rad) * radius).toFixed(1) + "px");
      el.style.setProperty("--y", ((1 - Math.cos(rad)) * radius + 20).toFixed(1) + "px");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", `${i + 1}枚目の札を選ぶ`);
      el.tabIndex = 0;
      const pick = () => pickCard(el);
      el.addEventListener("click", pick, { once: true });
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }, { once: true });
    });
  }
  async function pickCard(el) {
    const fan = $("#fan");
    if (fan.classList.contains("picking")) return;
    fan.classList.add("picking");
    el.classList.add("picked");
    $("#draw-lead").textContent = "……来た。";

    const key = todayKey();
    const draw = drawFor(key);
    const card = tarotData[draw.card];
    // 選んだ札の表面に本日の札を描き込む
    $(".face.front", el).innerHTML = `
      <div class="ph">
        <span class="num">${esc(card.numeral)}</span><span class="en">${esc(card.nameEn)}</span><span class="ja">${esc(card.nameJa)}</span>
      </div>
      <img src="${esc(card.image)}" alt="" decoding="async" onerror="this.style.opacity=0">`;

    await wait(600);            // 中央へ移動
    el.classList.add("flipped"); // 0.6s で裏返る
    await wait(reduceMotion ? 200 : 700);
    if (draw.reversed) { el.classList.add("rev"); await wait(reduceMotion ? 200 : 750); }
    await wait(350);
    recordDraw(key, draw);
    location.hash = "#result";
  }

  /* ---------- RESULT ---------- */
  function renderResult() {
    const key = todayKey();
    const draw = drawFor(key);
    const card = tarotData[draw.card];
    const nav = draw.navigator ? navigators.find((n) => n.name === draw.navigator) || { name: draw.navigator } : null;
    $("#result-date").textContent = key.replace(/-/g, ".") + (DEBUG && debugDate ? " (DEBUG)" : "");
    renderCardDetail($("#result-body"), draw.card, draw.reversed, { navigatorName: nav?.name, special: draw.special });

    // Xシェア（§6）
    const shareUrl = `${SITE.url}share/${card.id}.html`;
    const side = draw.reversed ? card.reversed : card.upright;
    const text = [
      `${nav ? nav.name : "空夜"}が引いてくれた、今日の私の一枚は…`,
      `${card.numeral} ${card.nameEn}（${card.nameJa}）── ${card.group || card.characters.map((c) => c.name).join("・")}【${draw.reversed ? "逆位置" : "正位置"}】`,
      side.keywords?.length ? `「${side.keywords.join("・")}」` : "",
      SITE.hashtags.join(" "),
    ].filter(Boolean).join("\n");
    $("#btn-share").href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;

    // カウントダウン
    const tick = () => {
      const ms = msToNextMidnightJST();
      const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
      $("#countdown").textContent = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      if (ms < 1000 && !(DEBUG && debugDate)) route(); // 日付が変わったら引き直しへ
    };
    tick();
    countdownTimer = setInterval(tick, 15000);
  }

  /* ---------- DEX（図鑑・§5） ---------- */
  function renderDex() {
    const dex = load(LS.dex, {});
    const count = Object.keys(dex).filter((k) => /^\d\d-[ur]$/.test(k)).length;
    $("#dex-count").textContent = count;
    $("#dex-bar").style.width = (count / DEX_TOTAL * 100) + "%";

    const grid = $("#dex-grid");
    grid.innerHTML = tarotData.map((card) => {
      const u = dex[card.id + "-u"], r = dex[card.id + "-r"];
      const known = Boolean(u || r);
      return `
        <button class="dex-cell ${known ? "" : "locked"} text-left group" data-id="${card.id}" ${known ? "" : "disabled"} aria-label="${known ? card.nameJa : "未登録"}">
          <div class="relative">${cardMarkup(card, { faceUp: known })}</div>
          <div class="mt-2 flex items-center justify-between gap-1">
            <div class="min-w-0">
              <p class="font-tarot text-[10px] text-gold/80 tracking-widest leading-none">${esc(card.numeral)}</p>
              <p class="font-jp text-xs font-bold truncate ${known ? "" : "text-white/40"}">${known ? esc(card.nameJa) : "？？？"}</p>
            </div>
            <div class="flex gap-1 shrink-0">
              <span class="mark ${u ? "" : "off"}" title="正位置">正</span>
              <span class="mark ${r ? "" : "off"}" title="逆位置">逆</span>
            </div>
          </div>
        </button>`;
    }).join("");
    grid.querySelectorAll(".dex-cell:not(.locked)").forEach((btn) => btn.addEventListener("click", () => openDexModal(btn.dataset.id)));

    renderExtra(count >= DEX_TOTAL);
  }
  function renderExtra(complete) {
    const box = $("#dex-extra");
    if (!complete) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    box.classList.remove("hidden");
    const seen = load(LS.extra, false);
    box.innerHTML = `
      <div class="border border-gold/40 bg-midnight/60 p-5 sm:p-8">
        <p class="font-tarot text-[11px] tracking-[.45em] text-gold">EXTRA · COMPLETE</p>
        <div class="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-6 items-center">
          <div class="sm:col-span-2 flex justify-center">
            <div class="card-view relative w-[52vw] max-w-[220px] extra-reveal cursor-zoom-in">
              <div class="glow"></div>
              ${cardMarkup({ numeral: "EX", nameEn: extraCard.nameEn, nameJa: extraCard.nameJa, image: extraCard.image, characters: [] }, { faceUp: seen, extraClass: "extra-card" })}
            </div>
          </div>
          <div class="sm:col-span-3 flex flex-col gap-3">
            <h3 class="font-tarot font-bold text-3xl tracking-[.1em]">${esc(extraCard.nameEn)}</h3>
            <p class="font-jp font-bold text-white/85">${esc(extraCard.nameJa)}</p>
            <p class="font-jp text-sm text-white/70 leading-relaxed">44枠すべてを登録したあなたへ。札の裏で、ずっと見守っていた人から。</p>
            ${extraCard.message ? `<div class="kuya-line"><p class="font-en text-[10px] tracking-[.3em] text-gold mb-1">ルナから</p><p class="font-jp text-sm leading-relaxed whitespace-pre-line">${esc(extraCard.message)}</p></div>` : ""}
          </div>
        </div>
      </div>`;
    const view = $(".card-view", box);
    view.addEventListener("click", () => openZoom({ image: extraCard.image, nameEn: extraCard.nameEn, nameJa: extraCard.nameJa }, false));
    if (!seen) {
      // 初回だけ「裏面のルナが表を向く」演出
      setTimeout(() => { $(".tcard", box).classList.add("flipped"); save(LS.extra, true); }, 600);
    }
  }
  const dexModal = $("#dex-modal");
  function openDexModal(id) {
    const idx = tarotData.findIndex((c) => c.id === id);
    const dex = load(LS.dex, {});
    const hasU = Boolean(dex[id + "-u"]), hasR = Boolean(dex[id + "-r"]);
    let reversed = !hasU;
    const body = $("#dex-modal-body");
    const paint = () => {
      body.innerHTML = `
        <div class="flex items-center justify-between gap-3 mb-5">
          <p class="font-tarot text-[11px] tracking-[.4em] text-gold">COLLECTION · ${esc(id)}</p>
          <div class="flex gap-1 font-jp text-xs">
            <button class="dex-side clip-tag px-3 py-1 ${!reversed ? "bg-gold text-night" : "border border-white/20 text-white/50"} ${hasU ? "" : "opacity-30 cursor-not-allowed"}" data-side="u" ${hasU ? "" : "disabled"}>正位置</button>
            <button class="dex-side clip-tag px-3 py-1 ${reversed ? "bg-gold text-night" : "border border-white/20 text-white/50"} ${hasR ? "" : "opacity-30 cursor-not-allowed"}" data-side="r" ${hasR ? "" : "disabled"}>逆位置</button>
          </div>
        </div>
        <div class="dex-detail"></div>
        <p class="mt-5 font-en text-[10px] tracking-widest text-white/35">FIRST DRAWN: ${esc(dex[id + (reversed ? "-r" : "-u")] || "-")}</p>`;
      renderCardDetail($(".dex-detail", body), idx, reversed);
      body.querySelectorAll(".dex-side").forEach((b) => b.addEventListener("click", () => { reversed = b.dataset.side === "r"; paint(); }));
    };
    paint();
    dexModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }
  function closeDexModal() { dexModal.classList.add("hidden"); document.body.style.overflow = ""; }
  $("#dex-modal-close").addEventListener("click", closeDexModal);
  dexModal.addEventListener("click", (e) => { if (e.target === dexModal || e.target === dexModal.firstElementChild) closeDexModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!zoom.classList.contains("hidden")) closeZoom();
    else if (!dexModal.classList.contains("hidden")) closeDexModal();
  });

  /* ---------- 星空（ポータルと同じ生成） ---------- */
  document.querySelectorAll(".starfield").forEach((field) => {
    for (let i = 0; i < 90; i++) {
      const s = document.createElement("span");
      s.className = "star";
      const size = Math.random() * 2 + 0.5;
      s.style.width = s.style.height = size + "px";
      s.style.left = Math.random() * 100 + "%";
      s.style.top = Math.random() * 100 + "%";
      s.style.setProperty("--tw-dur", (Math.random() * 4 + 2) + "s");
      s.style.setProperty("--tw-delay", (Math.random() * 4) + "s");
      field.appendChild(s);
    }
  });

  /* ---------- デバッグ（?debug=1） ---------- */
  if (DEBUG) {
    const panel = $("#debug");
    panel.classList.remove("hidden");
    $("#dbg-toggle").addEventListener("click", () => {
      const p = $("#dbg-panel"); p.classList.toggle("hidden");
      $("#dbg-toggle").textContent = p.classList.contains("hidden") ? "DEBUG ▸" : "DEBUG ▾";
    });
    const dateInput = $("#dbg-date");
    const info = () => {
      const d = drawFor(todayKey());
      $("#dbg-info").textContent = `key=${todayKey()} card=${tarotData[d.card].id} ${d.reversed ? "R" : "U"} ${d.recorded ? "(recorded)" : ""} seed=${getSeed().slice(0, 8)}…`;
    };
    dateInput.value = todayKey();
    dateInput.addEventListener("change", () => {
      debugDate = dateInput.value || null;
      debugDate ? sessionStorage.setItem("vcm-tarot:debug-date", debugDate) : sessionStorage.removeItem("vcm-tarot:debug-date");
      location.hash = "#entry"; route(); info();
    });
    $("#dbg-today").addEventListener("click", () => { debugDate = null; sessionStorage.removeItem("vcm-tarot:debug-date"); dateInput.value = todayKey(); location.hash = "#entry"; route(); info(); });
    $("#dbg-redraw").addEventListener("click", () => { const d = load(LS.draws, {}); delete d[todayKey()]; save(LS.draws, d); location.hash = "#entry"; route(); info(); });
    $("#dbg-fill").addEventListener("click", () => {
      const dex = load(LS.dex, {});
      tarotData.forEach((c) => { dex[c.id + "-u"] ??= todayKey(); dex[c.id + "-r"] ??= todayKey(); });
      save(LS.dex, dex); save(LS.extra, false);
      location.hash = "#dex"; route(); info();
    });
    $("#dbg-reset").addEventListener("click", () => {
      if (!confirm("シード・記録・図鑑をすべて消します。よろしいですか？")) return;
      Object.values(LS).forEach((k) => localStorage.removeItem(k));
      location.hash = "#entry"; route(); info();
    });
    window.addEventListener("hashchange", info);
    info();
  }

  /* ---------- 起動 ---------- */
  route();
  console.log("%c KUYA'S TAROT %c 今日の一枚は、あなたのためだけに。", "background:#D4AF6A;color:#060913;font-weight:bold;padding:2px 6px", "color:#87CEEB");
})();
