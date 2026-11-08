/* =====================================================================
   『言ノ葉のアルカナ』 app.js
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
    if (!dex[dexKey]) { dex[dexKey] = key; save(LS.dex, dex); newlyRegistered = true; }
  }
  let newlyRegistered = false; // 結果画面に入った直後に register の音を鳴らす
  const hasDrawnToday = () => Boolean(load(LS.draws, {})[todayKey()]);

  /* ---------- 札の DOM 生成 ---------- */
  // 図鑑・扇用の軽量サムネ（cards/thumb/）。scripts/build_thumbs.py で生成
  const thumbOf = (path) => path.replace(/^cards\//, "cards/thumb/");
  function cardMarkup(card, { faceUp = false, extraClass = "", thumb = false } = {}) {
    const src = (p) => esc(thumb ? thumbOf(p) : p);
    const lazy = thumb ? ' loading="lazy"' : "";
    const frontPh = card
      ? `<div class="ph">
           <span class="num">${esc(card.numeral)}</span>
           <span class="en">${esc(card.nameEn)}</span>
           <span class="ja">${esc(card.nameJa)}</span>
           <span class="chr">${esc(card.characters ? card.characters.map((c) => c.name).join("／") : "")}</span>
         </div>
         <img src="${src(card.image)}" alt="${esc(card.nameEn)} ${esc(card.nameJa)}" decoding="async"${lazy} onerror="this.style.opacity=0">`
      : "";
    return `
      <div class="tcard ${faceUp ? "flipped" : ""} ${extraClass}">
        <div class="tilt"><div class="tcard-inner">
          <div class="face back">
            <div class="ph"><span class="lbl">LUNA</span></div>
            <img src="${src(CARD_BACK)}" alt="" decoding="async"${lazy} onerror="this.style.opacity=0">
          </div>
          <div class="face front">${frontPh}${card ? '<div class="holo"></div>' : ""}</div>
        </div></div>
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
            <button class="pos-help" type="button" aria-label="正位置・逆位置とは" aria-expanded="false">?</button>
            ${card.group ? `<span class="font-jp text-xs text-white/50">${esc(card.group)}</span>` : ""}
          </div>
          <p class="pos-help-text hidden font-jp text-[12px] leading-relaxed text-white/60 border-l-2 border-white/15 pl-3">
            札が上向きに出れば<span class="text-gold">正位置</span>＝札の意味がそのまま届きます。上下さかさまに出れば<span class="text-accent">逆位置</span>＝意味が弱まったり、裏返ったり、内側に向くと読みます。どちらが良い・悪いではなく、今日の自分を映す向きです。
          </p>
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

    // 正逆のヘルプ
    const help = $(".pos-help", container), helpText = $(".pos-help-text", container);
    help.addEventListener("click", () => { const open = helpText.classList.toggle("hidden"); help.setAttribute("aria-expanded", String(!open)); });
    // 拡大
    const view = $(".card-view", container);
    view.addEventListener("click", () => openZoom(card, reversed));
    if (opts.tilt) enableTilt($(".tcard", view));
    // 音声（差し込み口）
    $(".voice-play", container)?.addEventListener("click", (e) => playVoice(e.currentTarget.dataset.src, e.currentTarget.dataset.next));
  }

  /* ---------- 全画面拡大 ---------- */
  const zoom = $("#zoom"), zoomBody = $("#zoom-body");
  const zs = { scale: 1, x: 0, y: 0, pointers: new Map(), start: null, moved: false };
  function applyZoom() {
    zoomBody.style.transform = `translate(${zs.x}px, ${zs.y}px) scale(${zs.scale})`;
    zoom.classList.toggle("zoomed", zs.scale > 1.01);
  }
  function resetZoom() { zs.scale = 1; zs.x = 0; zs.y = 0; zs.pointers.clear(); zs.start = null; applyZoom(); }
  function zoomAt(factor, cx, cy) {
    const next = Math.min(4, Math.max(1, zs.scale * factor));
    const k = next / zs.scale;
    // 指先（カーソル）の位置を中心に拡大
    const ox = cx - innerWidth / 2, oy = cy - innerHeight / 2;
    zs.x = ox - (ox - zs.x) * k; zs.y = oy - (oy - zs.y) * k; zs.scale = next;
    if (zs.scale === 1) { zs.x = 0; zs.y = 0; }
    applyZoom();
  }
  function openZoom(card, reversed) {
    zoomBody.innerHTML = `<div class="card-view ${reversed ? "is-reversed" : ""} relative">${cardMarkup(card, { faceUp: true })}</div>`;
    resetZoom();
    zoom.classList.remove("hidden");
    modalOpened(zoom, "#zoom-close");
  }
  function closeZoom() { zoom.classList.add("hidden"); zoomBody.innerHTML = ""; resetZoom(); modalClosed(); }
  $("#zoom-close").addEventListener("click", closeZoom);
  zoom.addEventListener("click", (e) => { if (e.target === zoom && !zs.moved) closeZoom(); });
  zoom.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  zoom.addEventListener("dblclick", (e) => { if (zs.scale > 1) resetZoom(); else zoomAt(2.5, e.clientX, e.clientY); });
  zoom.addEventListener("pointerdown", (e) => {
    zs.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    zs.moved = false;
    if (zs.pointers.size === 1) zs.start = { x: e.clientX, y: e.clientY, tx: zs.x, ty: zs.y };
    if (zs.pointers.size === 2) {
      const [a, b] = [...zs.pointers.values()];
      zs.start = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: zs.scale, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, tx: zs.x, ty: zs.y };
    }
    zoom.setPointerCapture?.(e.pointerId);
  });
  zoom.addEventListener("pointermove", (e) => {
    if (!zs.pointers.has(e.pointerId)) return;
    zs.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (zs.pointers.size === 2 && zs.start?.dist) {
      const [a, b] = [...zs.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const next = Math.min(4, Math.max(1, zs.start.scale * dist / zs.start.dist));
      const k = next / zs.start.scale, ox = zs.start.cx - innerWidth / 2, oy = zs.start.cy - innerHeight / 2;
      zs.x = ox - (ox - zs.start.tx) * k; zs.y = oy - (oy - zs.start.ty) * k; zs.scale = next;
      zs.moved = true; applyZoom();
    } else if (zs.pointers.size === 1 && zs.start && zs.scale > 1) {
      zs.x = zs.start.tx + (e.clientX - zs.start.x); zs.y = zs.start.ty + (e.clientY - zs.start.y);
      if (Math.abs(e.clientX - zs.start.x) + Math.abs(e.clientY - zs.start.y) > 4) zs.moved = true;
      applyZoom();
    }
  });
  const endPointer = (e) => { zs.pointers.delete(e.pointerId); if (zs.pointers.size === 0) { zs.start = null; if (zs.scale === 1) { zs.x = 0; zs.y = 0; applyZoom(); } } else if (zs.pointers.size === 1) { const [p] = [...zs.pointers.values()]; zs.start = { x: p.x, y: p.y, tx: zs.x, ty: zs.y }; } };
  zoom.addEventListener("pointerup", endPointer); zoom.addEventListener("pointercancel", endPointer);

  /* ---------- 音（BGM・SE・ボイス）。AUDIO のファイル名で置くだけで鳴る ---------- */
  const snd = {
    exists: {},        // url → true/false（HEAD で確認）
    unlocked: false,   // 最初のタップ後に true（ブラウザの自動再生制限）
    muted: load(LS.bgm, false),
    bgm: null, bgmKey: null, bgmUrl: null,
    se: {},            // key → Audio（プリロード）
    ducked: false,
  };
  async function probe(url) {
    if (url in snd.exists) return snd.exists[url];
    try { const r = await fetch(url, { method: "HEAD", cache: "no-store" }); snd.exists[url] = r.ok; }
    catch { snd.exists[url] = false; }
    return snd.exists[url];
  }
  // 画面ごとの曲（無ければ main）。切り替えは短いクロスフェード
  function bgmFor(screen) {
    const want = screen === "result" ? "result" : screen === "opening" ? "opening" : "main";
    const url = AUDIO.bgm[want];
    return snd.exists[url] ? { key: want, url } : (snd.exists[AUDIO.bgm.main] ? { key: "main", url: AUDIO.bgm.main } : null);
  }
  function fadeTo(audio, target, ms, done) {
    const from = audio.volume, start = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - start) / ms);
      audio.volume = from + (target - from) * k;
      if (k < 1) requestAnimationFrame(step); else done?.();
    };
    requestAnimationFrame(step);
  }
  function setBgm(screen) {
    const next = bgmFor(screen);
    if (!next) return;
    if (snd.bgm && snd.bgmKey === next.key) return;
    const old = snd.bgm;
    if (old) fadeTo(old, 0, 600, () => { old.pause(); old.src = ""; });
    const a = new Audio(next.url); a.loop = next.key !== "opening"; a.volume = 0;
    a.addEventListener("ended", () => { if (snd.bgm === a) { snd.bgm = null; snd.bgmKey = null; setBgm(currentScreen); } }); // opening が終わったら main へ
    snd.bgm = a; snd.bgmKey = next.key; snd.bgmUrl = next.url;
    if (snd.unlocked && !snd.muted) { a.play().catch(() => {}); fadeTo(a, snd.ducked ? AUDIO.bgmVolume * .3 : AUDIO.bgmVolume, 800); }
  }
  function syncBgmButton() {
    const btn = $("#bgm-btn");
    const hasBgm = Object.values(AUDIO.bgm).some((u) => snd.exists[u]);
    btn.classList.toggle("hidden", !hasBgm);
    btn.textContent = snd.muted ? "♪" : "♪ ON";
    btn.classList.toggle("bg-gold", !snd.muted); btn.classList.toggle("text-night", !snd.muted);
    btn.setAttribute("aria-pressed", String(!snd.muted));
  }
  $("#bgm-btn").addEventListener("click", () => {
    snd.muted = !snd.muted; save(LS.bgm, snd.muted); syncBgmButton();
    if (snd.muted) { if (snd.bgm) fadeTo(snd.bgm, 0, 300, () => snd.bgm?.pause()); }
    else if (snd.bgm) { snd.bgm.play().catch(() => {}); fadeTo(snd.bgm, AUDIO.bgmVolume, 500); }
  });
  function playSe(key) {
    const url = AUDIO.se[key]; if (!url || !snd.exists[url] || snd.muted || !snd.unlocked) return;
    const base = snd.se[key] || (snd.se[key] = new Audio(url));
    const a = base.cloneNode(); a.volume = AUDIO.seVolume; a.play().catch(() => {});
  }
  // 最初のタップ／キーで解錠（iOS・Chrome の自動再生制限）
  function unlockAudio() {
    if (snd.unlocked) return;
    snd.unlocked = true;
    if (snd.bgm && !snd.muted) { snd.bgm.play().catch(() => {}); fadeTo(snd.bgm, AUDIO.bgmVolume, 800); }
    Object.keys(AUDIO.se).forEach((k) => { const u = AUDIO.se[k]; if (snd.exists[u] && !snd.se[k]) { snd.se[k] = new Audio(u); snd.se[k].preload = "auto"; } });
  }
  addEventListener("pointerdown", unlockAudio, { once: true, capture: true });
  addEventListener("keydown", unlockAudio, { once: true, capture: true });
  // タブが隠れたら止め、戻ったら再開
  document.addEventListener("visibilitychange", () => {
    if (!snd.bgm || snd.muted) return;
    if (document.hidden) snd.bgm.pause(); else snd.bgm.play().catch(() => {});
  });
  // 起動時に存在確認（HEAD）。あるものだけ使う
  let currentScreen = "entry";
  (async () => {
    await Promise.all([...Object.values(AUDIO.bgm), ...Object.values(AUDIO.se)].map(probe));
    syncBgmButton();
    setBgm(currentScreen);
  })();

  /* ---------- ボイス（§10）。再生中は BGM を下げる ---------- */
  let voiceAudio = null;
  function duck(on) {
    snd.ducked = on;
    if (snd.bgm && !snd.muted) fadeTo(snd.bgm, on ? AUDIO.bgmVolume * .3 : AUDIO.bgmVolume, 400);
  }
  function playVoice(src, next) {
    if (!src) return;
    voiceAudio?.pause();
    voiceAudio = new Audio(src);
    duck(true);
    voiceAudio.play().catch(() => duck(false));
    voiceAudio.addEventListener("ended", () => {
      if (next) { voiceAudio = new Audio(next); voiceAudio.play().catch(() => duck(false)); voiceAudio.addEventListener("ended", () => duck(false), { once: true }); }
      else duck(false);
    }, { once: true });
  }
  // AI音声の表記はボイスが1本でも設定されていれば表示
  if (tarotData.some((c) => c.upright.voice || c.reversed.voice || c.charVoice)) $("#ai-voice-note").classList.remove("hidden");

  /* ---------- 入口のキービジュアル（動画があれば動画） ---------- */
  const KV_SRCSET = KV_IMAGE === "kv.webp" ? "kv_960.webp 960w, kv_1280.webp 1280w, kv.webp 1600w" : "";
  (function mountKv() {
    const box = $("#kv-media");
    const img = document.createElement("img");
    img.src = KV_IMAGE; img.alt = "占い師の空夜"; img.className = "absolute inset-0 w-full h-full object-cover object-top";
    // 画面幅に合わせて 960 / 1280 / 1600px 版を出し分け（index.html の preload と同じ組）
    if (KV_SRCSET) { img.srcset = KV_SRCSET; img.sizes = "100vw"; }
    img.fetchPriority = "high";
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
    $("#bg-art").classList.toggle("hidden", name !== "result");
    if (currentScreen !== name) playSe("ui");
    currentScreen = name; setBgm(name);
    // 画面が切り替わったら開いているモーダルは閉じる
    dexModal.classList.add("hidden"); $("#share-modal").classList.add("hidden"); zoom.classList.add("hidden"); $("#cele").classList.add("hidden");
    document.body.style.overflow = "";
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
    $("#site-subtitle").textContent = SITE.subtitle || "";
    const todays = hasDrawnToday() ? drawFor(todayKey()) : null;
    const navName = todays?.navigator;
    const nav = navName ? navigators.find((n) => n.name === navName) : null;
    $("#greeting").textContent = nav?.greeting || SITE.greeting;
    $("#navigator-tag").textContent = nav?.name || "宵月 空夜";
    $("#btn-draw").textContent = todays ? "今日の一枚を見る" : "今日の一枚を引く";
    $("#btn-draw").setAttribute("href", todays ? "#result" : "#draw");
    // 今日の札のミニ表示（引いた済みの日だけ）
    const mini = $("#today-mini");
    if (todays) {
      const card = tarotData[todays.card], side = todays.reversed ? card.reversed : card.upright;
      $(".mini", mini).classList.toggle("rev", todays.reversed);
      $(".mini img", mini).src = thumbOf(card.image);
      $(".mini-date", mini).textContent = todayKey().replace(/-/g, ".");
      $(".mini-num", mini).textContent = card.numeral;
      $(".mini-name", mini).textContent = `${card.nameEn}　${card.nameJa}`;
      const pos = $(".mini-pos", mini);
      pos.textContent = todays.reversed ? "逆位置" : "正位置";
      pos.className = `mini-pos font-jp text-[10px] ml-2 px-1.5 py-0.5 ${todays.reversed ? "bg-deepblue text-accent border border-accent/50" : "bg-gold text-night"}`;
      $(".mini-kw", mini).textContent = (side.keywords || []).join("・");
    }
    mini.classList.toggle("hidden", !todays);
    renderA2hs();
  }

  /* ---------- ホーム画面に追加（PWA） ---------- */
  let installPrompt = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; renderA2hs(); });
  function renderA2hs() {
    const box = $("#a2hs"); if (!box) return;
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.MSStream;
    const dismissed = load("vcm-tarot:a2hs", false);
    const showBtn = Boolean(installPrompt) && !standalone;
    const showIos = isIos && !standalone && !dismissed;
    $("#a2hs-btn").classList.toggle("hidden", !showBtn);
    $("#a2hs-ios").classList.toggle("hidden", !showIos);
    box.classList.toggle("hidden", !(showBtn || showIos));
  }
  $("#a2hs-btn").addEventListener("click", async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch {}
    installPrompt = null; renderA2hs();
  });
  addEventListener("appinstalled", () => { installPrompt = null; renderA2hs(); });

  /* ---------- DRAW（扇状の裏面 → めくり） ---------- */
  let fanToken = 0;
  async function renderFan() {
    const fan = $("#fan");
    const token = ++fanToken;
    fan.classList.remove("picking", "ready", "shuffling", "spread");
    fan.classList.add("stack");
    $("#draw-lead").textContent = "気になる一枚に、指を伸ばして。";
    const n = window.innerWidth < 640 ? 7 : 9;
    const spread = window.innerWidth < 640 ? 9 : 7; // 1枚あたりの角度
    const radius = window.innerWidth < 640 ? 320 : 460;
    const sx = window.innerWidth < 640 ? 70 : 110;   // シャッフルで抜く幅
    fan.innerHTML = Array.from({ length: n }, (_, i) => cardMarkup(null, { thumb: true })).join("");
    // めくった瞬間に絵が出るよう、今日の札を裏で読み込んでおく
    const pre = new Image(); pre.decoding = "async"; pre.src = tarotData[drawFor(todayKey()).card].image;
    [...fan.children].forEach((el, i) => {
      const a = (i - (n - 1) / 2) * spread;
      const rad = a * Math.PI / 180;
      el.style.setProperty("--rot", a + "deg");
      el.style.setProperty("--x", (Math.sin(rad) * radius).toFixed(1) + "px");
      el.style.setProperty("--y", ((1 - Math.cos(rad)) * radius + 20).toFixed(1) + "px");
      el.style.setProperty("--d", (i * 0.07) + "s");
      el.style.setProperty("--sx", (i % 2 ? 1 : -1) * sx + "px");
      el.style.setProperty("--sr", (i % 2 ? 1 : -1) * 10 + "deg");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", `${i + 1}枚目の札を選ぶ`);
      el.tabIndex = 0;
      const pick = () => pickCard(el);
      el.addEventListener("click", pick, { once: true });
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }, { once: true });
    });
    // 山札 → シャッフル → 扇に広がる（この間のタップは無視）
    await wait(250);
    if (token !== fanToken) return;
    fan.classList.add("shuffling"); playSe("shuffle");
    await wait(reduceMotion ? 100 : 1500);
    if (token !== fanToken) return;
    fan.classList.remove("shuffling", "stack");
    fan.classList.add("spread"); playSe("spread");
    await wait(900);
    if (token !== fanToken) return;
    fan.classList.remove("spread");
    fan.classList.add("ready");
  }
  async function pickCard(el) {
    const fan = $("#fan");
    if (!fan.classList.contains("ready") || fan.classList.contains("picking")) return;
    fan.classList.add("picking");
    el.classList.add("picked"); playSe("pick");
    $("#draw-lead").textContent = "……来た。";

    const key = todayKey();
    const draw = drawFor(key);
    const card = tarotData[draw.card];
    // 選んだ札の表面に本日の札を描き込む
    $(".face.front", el).innerHTML = `
      <div class="ph">
        <span class="num">${esc(card.numeral)}</span><span class="en">${esc(card.nameEn)}</span><span class="ja">${esc(card.nameJa)}</span>
      </div>
      <img src="${esc(card.image)}" alt="" decoding="async" onerror="this.style.opacity=0"><div class="holo"></div>`;

    await wait(600);            // 中央へ移動
    el.classList.add("flipped"); playSe("flip"); // 0.6s で裏返る
    await wait(reduceMotion ? 200 : 380);
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2); playSe("reveal");   // めくれた瞬間に粒子
    await wait(reduceMotion ? 0 : 320);
    if (draw.reversed) {
      el.classList.add("rev"); playSe("reversed");
      const dim = $("#dim"); dim.classList.remove("flash"); void dim.offsetWidth; dim.classList.add("flash"); // 画面が一瞬沈む
      await wait(reduceMotion ? 200 : 750);
    }
    enableTilt(el);              // 光を見せてから結果へ
    await wait(900);
    recordDraw(key, draw);
    location.hash = "#result";
  }

  /* ---------- めくりの粒子（canvas） ---------- */
  const fx = $("#fx"), fxCtx = fx.getContext("2d");
  let particles = [], fxRaf = 0;
  function resizeFx() { fx.width = innerWidth * devicePixelRatio; fx.height = innerHeight * devicePixelRatio; }
  resizeFx(); addEventListener("resize", resizeFx);
  function burst(x, y, n = 70, power = 1) {
    if (reduceMotion) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (1 + Math.random() * 4) * power;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2 * power, life: 1, size: (1 + Math.random() * 2.5) * Math.min(power, 1.4), gold: Math.random() < .7 });
    }
    if (!fxRaf) fxRaf = requestAnimationFrame(tickFx);
  }
  function tickFx() {
    fxCtx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    fxCtx.clearRect(0, 0, innerWidth, innerHeight);
    particles = particles.filter((p) => p.life > 0);
    for (const p of particles) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.vx *= .985; p.life -= 0.016;
      fxCtx.globalAlpha = Math.max(0, p.life);
      fxCtx.fillStyle = p.gold ? "#D4AF6A" : "#87CEEB";
      fxCtx.beginPath(); fxCtx.arc(p.x, p.y, Math.max(0, p.size * p.life), 0, Math.PI * 2); fxCtx.fill();
    }
    fxCtx.globalAlpha = 1;
    fxRaf = particles.length ? requestAnimationFrame(tickFx) : 0;
  }

  /* ---------- 3Dチルト＋ホログラム（マウス位置／端末の傾き） ---------- */
  let tiltTarget = null;
  function enableTilt(el) {
    document.querySelectorAll(".tcard.tilting").forEach((t) => t.classList.remove("tilting"));
    tiltTarget = el;
    if (el) el.classList.add("tilting");
  }
  function setTilt(nx, ny) { // -1〜1
    if (!tiltTarget || !tiltTarget.isConnected) return;
    tiltTarget.style.setProperty("--ry", (nx * 14).toFixed(2) + "deg");
    tiltTarget.style.setProperty("--rx", (-ny * 14).toFixed(2) + "deg");
    tiltTarget.style.setProperty("--hp", (50 + nx * 50).toFixed(1) + "%");
    tiltTarget.style.setProperty("--hx", (50 + nx * 40).toFixed(1) + "%");
    tiltTarget.style.setProperty("--hy", (50 + ny * 40).toFixed(1) + "%");
  }
  addEventListener("pointermove", (e) => setTilt(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true });
  addEventListener("deviceorientation", (e) => {
    if (e.gamma == null) return;
    setTilt(Math.max(-1, Math.min(1, e.gamma / 30)), Math.max(-1, Math.min(1, (e.beta - 45) / 30)));
  });
  // iOS は傾きセンサーに許可が要る（ユーザー操作の中でしか要求できない）
  const needsTiltPermission = typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";
  $("#tilt-btn").addEventListener("click", async () => {
    try { await DeviceOrientationEvent.requestPermission(); } catch { /* 拒否 */ }
    $("#tilt-btn").classList.add("hidden");
  });

  /* ---------- RESULT ---------- */
  function renderResult() {
    const key = todayKey();
    const draw = drawFor(key);
    const card = tarotData[draw.card];
    const nav = draw.navigator ? navigators.find((n) => n.name === draw.navigator) || { name: draw.navigator } : null;
    $("#result-date").textContent = key.replace(/-/g, ".") + (DEBUG && debugDate ? " (DEBUG)" : "");
    renderCardDetail($("#result-body"), draw.card, draw.reversed, { navigatorName: nav?.name, special: draw.special, tilt: !reduceMotion });
    $("#tilt-hint").classList.toggle("hidden", reduceMotion);
    $("#tilt-btn").classList.toggle("hidden", !needsTiltPermission || reduceMotion);
    renderLuck(card, key);
    if (newlyRegistered) { newlyRegistered = false; setTimeout(() => playSe("register"), 500); }

    // Xシェア（§6）
    const shareUrl = `${SITE.url}share/${card.id}.html`;
    const side = draw.reversed ? card.reversed : card.upright;
    const text = [
      `${nav ? nav.name : "空夜"}が引いてくれた、今日の私の一枚は…`,
      `${card.numeral} ${card.nameEn}（${card.nameJa}）── ${card.group || card.characters.map((c) => c.name).join("・")}【${draw.reversed ? "逆位置" : "正位置"}】`,
      side.keywords?.length ? `「${side.keywords.join("・")}」` : "",
      SITE.hashtags.join(" "),
    ].filter(Boolean).join("\n");
    shareState.text = text; shareState.url = shareUrl;
    shareState.intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;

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

  /* ---------- 今日のラッキー（要石の色／今日の相棒）＋ 背景 ---------- */
  const portraitUrl = (name) => portalCharacters[name] ? SITE.portalUrl + portalCharacters[name].img : "";
  // 顔アップ（faces/{id}.webp・256px・透過）。無ければポータルの全身立ち絵にフォールバック
  const faceUrl = (name) => portalCharacters[name] ? "faces/" + portalCharacters[name].img.replace(/_normal\.webp$/, ".webp") : "";
  const charUrl = (name) => portalCharacters[name] ? `${SITE.portalUrl}#character-${portalCharacters[name].id}` : SITE.portalUrl;
  const partnerLabel = (card) => card.group ? `${card.group}（${card.characters.map((c) => c.name).join("・")}）` : card.characters.map((c) => c.name).join("・");
  function renderLuck(card) {
    const colors = card.gemColors || ["#D4AF6A"];
    const luckyBg = colors.length === 1 ? colors[0]
      : `conic-gradient(${colors.map((c, i) => `${c} ${i / colors.length * 100}% ${(i + 1) / colors.length * 100}%`).join(", ")})`;
    document.documentElement.style.setProperty("--lucky", colors[0]);
    document.documentElement.style.setProperty("--lucky-bg", luckyBg);
    const bg = $("#bg-img");
    bg.classList.remove("on");
    bg.onload = () => bg.classList.add("on");
    bg.onerror = () => bg.classList.remove("on");
    bg.src = card.image;
    $("#lucky-name").textContent = card.gem;
    $("#buddy-name").textContent = partnerLabel(card);
    $("#buddy-link").href = charUrl(card.characters[0].name);
    $("#buddy-imgs").innerHTML = card.characters.map((c) => faceUrl(c.name)
      ? `<img class="buddy-img" src="${esc(faceUrl(c.name))}" data-fallback="${esc(portraitUrl(c.name))}" alt="${esc(c.name)}" loading="lazy" decoding="async" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.classList.add('ph');this.removeAttribute('src');this.textContent='?';}">`
      : `<div class="buddy-img ph">?</div>`).join("");
  }

  /* ---------- 結果カード画像（1080×1920・保存／共有用） ---------- */
  const loadImg = (src, cors) => new Promise((res) => {
    if (!src) return res(null);
    const im = new Image(); if (cors) im.crossOrigin = "anonymous";
    im.onload = () => res(im); im.onerror = () => res(null); im.src = src;
  });
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  async function buildResultImage(card, reversed, dateKey) {
    const side = reversed ? card.reversed : card.upright, colors = card.gemColors || ["#D4AF6A"];
    try { await Promise.all([document.fonts.load("700 60px Cinzel"), document.fonts.load("900 40px 'Noto Sans JP'"), document.fonts.load("600 30px Oswald")]); } catch {}
    const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const bgGrad = g.createLinearGradient(0, 0, 0, H); bgGrad.addColorStop(0, "#111A3A"); bgGrad.addColorStop(.55, "#0B1026"); bgGrad.addColorStop(1, "#060913");
    g.fillStyle = bgGrad; g.fillRect(0, 0, W, H);
    const art = await loadImg(card.image);
    if (art) { g.save(); g.globalAlpha = .35; g.filter = "blur(40px)"; g.drawImage(art, -100, -100, W + 200, H + 200); g.restore(); g.fillStyle = "rgba(6,9,19,.55)"; g.fillRect(0, 0, W, H); }
    const rg = g.createRadialGradient(W / 2, 700, 0, W / 2, 700, 700); rg.addColorStop(0, colors[0] + "55"); rg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 220; i++) { g.globalAlpha = .25 + rnd() * .7; g.fillStyle = "#fff"; g.beginPath(); g.arc(rnd() * W, rnd() * H, .6 + rnd() * 1.8, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = "#D4AF6A"; g.lineWidth = 2; g.strokeRect(36, 36, W - 72, H - 72);
    g.textAlign = "center"; g.fillStyle = "#D4AF6A"; g.font = "500 26px Cinzel"; g.fillText(SITE.titleEn.split("").join(" "), W / 2, 120);
    g.fillStyle = "#fff"; g.font = "900 54px 'Noto Sans JP'"; g.fillText(SITE.title, W / 2, 190);
    if (SITE.subtitle) { g.fillStyle = "rgba(255,255,255,.75)"; g.font = "500 22px 'Noto Sans JP'"; g.fillText(SITE.subtitle, W / 2, 226); }
    g.fillStyle = "#87CEEB"; g.font = "500 24px Oswald"; g.fillText(`TODAY'S CARD  ·  ${dateKey.replace(/-/g, ".")}`, W / 2, SITE.subtitle ? 262 : 236);
    const cw = 500, ch = cw * 16 / 9, cx = (W - cw) / 2, cy = SITE.subtitle ? 290 : 270;
    g.save(); g.shadowColor = colors[0]; g.shadowBlur = 90; g.fillStyle = "rgba(212,175,106,.35)"; roundRect(g, cx, cy, cw, ch, 20); g.fill(); g.restore();
    g.save(); roundRect(g, cx, cy, cw, ch, 18); g.clip();
    if (reversed) { g.translate(cx + cw / 2, cy + ch / 2); g.rotate(Math.PI); g.translate(-(cx + cw / 2), -(cy + ch / 2)); }
    if (art) g.drawImage(art, cx, cy, cw, ch);
    else {
      const pg = g.createLinearGradient(0, cy, 0, cy + ch); pg.addColorStop(0, "#111A3A"); pg.addColorStop(1, "#060913"); g.fillStyle = pg; g.fillRect(cx, cy, cw, ch);
      g.fillStyle = "#D4AF6A"; g.font = "700 120px Cinzel"; g.fillText(card.numeral, W / 2, cy + ch * .42);
      g.font = "500 34px Cinzel"; g.fillText(card.nameEn, W / 2, cy + ch * .42 + 70);
      g.fillStyle = "#fff"; g.font = "700 40px 'Noto Sans JP'"; g.fillText(card.nameJa, W / 2, cy + ch * .42 + 130);
    }
    g.restore(); g.strokeStyle = "rgba(212,175,106,.8)"; g.lineWidth = 3; roundRect(g, cx, cy, cw, ch, 18); g.stroke();
    const y = cy + ch + 80;
    g.fillStyle = "#D4AF6A"; g.font = "700 34px Cinzel"; g.fillText(card.numeral, W / 2, y);
    g.fillStyle = "#fff"; for (let sz = 64; sz >= 36; sz -= 4) { g.font = `700 ${sz}px Cinzel`; if (g.measureText(card.nameEn).width <= W - 200) break; } g.fillText(card.nameEn, W / 2, y + 72);
    g.font = "700 40px 'Noto Sans JP'"; g.fillText(card.nameJa, W / 2, y + 128);
    const bl = reversed ? "逆位置  REVERSED" : "正位置  UPRIGHT"; g.font = "700 26px 'Noto Sans JP'"; const bw = g.measureText(bl).width + 60;
    g.fillStyle = reversed ? "#111A3A" : "#D4AF6A"; g.beginPath(); g.moveTo(W / 2 - bw / 2, y + 160); g.lineTo(W / 2 + bw / 2, y + 160); g.lineTo(W / 2 + bw / 2 - 16, y + 206); g.lineTo(W / 2 - bw / 2, y + 206); g.closePath(); g.fill();
    if (reversed) { g.strokeStyle = "#87CEEB"; g.lineWidth = 1.5; g.stroke(); }
    g.fillStyle = reversed ? "#87CEEB" : "#060913"; g.fillText(bl, W / 2 - 6, y + 193);
    g.fillStyle = "#D4AF6A"; g.font = "500 30px 'Noto Sans JP'"; g.fillText((side.keywords || []).map((k) => `「${k}」`).join("  "), W / 2, y + 270);
    const ly = y + 330, sx = W / 2 - 300, px = W / 2 + 230, pr = 90;
    colors.forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(sx + i * 46, ly, 26, 0, 7); g.fill(); g.strokeStyle = "#060913"; g.lineWidth = 3; g.stroke(); });
    const fit = (text, x, yy, maxW, size) => { for (let sz = size; sz >= 18; sz -= 2) { g.font = `700 ${sz}px 'Noto Sans JP'`; if (g.measureText(text).width <= maxW) break; } g.fillText(text, x, yy); };
    const tx = sx + 50 + (colors.length - 1) * 46;
    g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.55)"; g.font = "500 20px Oswald"; g.fillText("LUCKY COLOR", tx, ly - 14);
    g.fillStyle = "#fff"; fit(card.gem, tx, ly + 22, (px - pr) - 24 - tx, 30);
    g.fillStyle = "rgba(255,255,255,.55)"; g.font = "500 20px Oswald"; g.fillText("TODAY'S PARTNER", sx, ly + 90);
    g.fillStyle = "#fff"; fit(partnerLabel(card), sx, ly + 126, (px - pr) - 24 - sx, 30);
    // 相棒の顔（faces/ の顔アップ。無ければポータルの立ち絵を CORS で）
    const face = await loadImg(faceUrl(card.characters[0].name));
    const por = face || await loadImg(portraitUrl(card.characters[0].name), true);
    if (por) {
      try {
        g.fillStyle = "#111A3A"; g.beginPath(); g.arc(px, ly + 60, pr, 0, 7); g.fill();
        g.save(); g.beginPath(); g.arc(px, ly + 60, pr, 0, 7); g.clip();
        if (face) {
          g.drawImage(por, px - pr, ly + 60 - pr, pr * 2, pr * 2);
        } else {
          const s = Math.max(pr * 2 / por.width, pr * 2 / por.height) * 1.6;
          g.drawImage(por, px - por.width * s / 2, ly - 40, por.width * s, por.height * s);
        }
        g.restore();
        g.strokeStyle = "#D4AF6A"; g.lineWidth = 3; g.beginPath(); g.arc(px, ly + 60, pr, 0, 7); g.stroke();
      } catch { /* 描けないときは顔なし */ }
    }
    g.textAlign = "center"; g.fillStyle = "#87CEEB"; g.font = "600 26px Oswald"; g.fillText("VOICE CONNECT MEMORIAL", W / 2, H - 120);
    g.fillStyle = "rgba(255,255,255,.5)"; g.font = "400 22px 'Noto Sans JP'"; g.fillText(`${SITE.hashtags.join("  ")}   ${SITE.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}`, W / 2, H - 80);
    return new Promise((res) => c.toBlob(res, "image/png"));
  }
  // X向けの横長カード（1200×675）。札を左、右に札名・正逆・キーワード・ラッキー・相棒
  async function buildWideImage(card, reversed, dateKey) {
    const side = reversed ? card.reversed : card.upright, colors = card.gemColors || ["#D4AF6A"];
    try { await Promise.all([document.fonts.load("700 60px Cinzel"), document.fonts.load("900 40px 'Noto Sans JP'"), document.fonts.load("600 30px Oswald")]); } catch {}
    const W = 1200, H = 675, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const bgGrad = g.createLinearGradient(0, 0, W, H); bgGrad.addColorStop(0, "#111A3A"); bgGrad.addColorStop(.6, "#0B1026"); bgGrad.addColorStop(1, "#060913");
    g.fillStyle = bgGrad; g.fillRect(0, 0, W, H);
    const art = await loadImg(card.image);
    if (art) { g.save(); g.globalAlpha = .32; g.filter = "blur(36px)"; g.drawImage(art, -200, -500, W + 400, (W + 400) * 16 / 9); g.restore(); g.fillStyle = "rgba(6,9,19,.5)"; g.fillRect(0, 0, W, H); }
    const rg = g.createRadialGradient(330, H / 2, 0, 330, H / 2, 520); rg.addColorStop(0, colors[0] + "44"); rg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) { g.globalAlpha = .25 + rnd() * .7; g.fillStyle = "#fff"; g.beginPath(); g.arc(rnd() * W, rnd() * H, .6 + rnd() * 1.6, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = "#D4AF6A"; g.lineWidth = 2; g.strokeRect(24, 24, W - 48, H - 48);
    // 札（左）
    const ch = 560, cw = Math.round(ch * 9 / 16), cx = 70, cy = (H - ch) / 2;
    g.save(); g.shadowColor = colors[0]; g.shadowBlur = 70; g.fillStyle = "rgba(212,175,106,.35)"; roundRect(g, cx, cy, cw, ch, 16); g.fill(); g.restore();
    g.save(); roundRect(g, cx, cy, cw, ch, 14); g.clip();
    if (reversed) { g.translate(cx + cw / 2, cy + ch / 2); g.rotate(Math.PI); g.translate(-(cx + cw / 2), -(cy + ch / 2)); }
    if (art) g.drawImage(art, cx, cy, cw, ch);
    else {
      const pg = g.createLinearGradient(0, cy, 0, cy + ch); pg.addColorStop(0, "#111A3A"); pg.addColorStop(1, "#060913"); g.fillStyle = pg; g.fillRect(cx, cy, cw, ch);
      g.textAlign = "center"; g.fillStyle = "#D4AF6A"; g.font = "700 80px Cinzel"; g.fillText(card.numeral, cx + cw / 2, cy + ch * .45);
      g.font = "500 24px Cinzel"; g.fillText(card.nameEn, cx + cw / 2, cy + ch * .45 + 50);
    }
    g.restore(); g.strokeStyle = "rgba(212,175,106,.8)"; g.lineWidth = 3; roundRect(g, cx, cy, cw, ch, 14); g.stroke();
    // 文字（右）
    const tx = cx + cw + 60, maxW = W - tx - 60;
    g.textAlign = "left";
    g.fillStyle = "#D4AF6A"; g.font = "700 22px 'Noto Sans JP'"; g.fillText(SITE.title, tx, 92);
    let hx = tx + g.measureText(SITE.title).width + 14;
    if (SITE.subtitle) { g.fillStyle = "rgba(255,255,255,.7)"; g.font = "500 15px 'Noto Sans JP'"; g.fillText(SITE.subtitle, hx, 92); hx += g.measureText(SITE.subtitle).width + 24; }
    g.fillStyle = "#87CEEB"; g.font = "500 18px Oswald"; g.fillText(`TODAY'S CARD  ·  ${dateKey.replace(/-/g, ".")}`, hx, 92);
    g.strokeStyle = "rgba(212,175,106,.45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(tx, 112); g.lineTo(W - 60, 112); g.stroke();
    g.fillStyle = "#D4AF6A"; g.font = "700 32px Cinzel"; g.fillText(card.numeral, tx, 170);
    g.fillStyle = "#fff"; for (let sz = 64; sz >= 34; sz -= 4) { g.font = `700 ${sz}px Cinzel`; if (g.measureText(card.nameEn).width <= maxW) break; } g.fillText(card.nameEn, tx, 236);
    g.font = "700 34px 'Noto Sans JP'"; g.fillText(card.nameJa, tx, 282);
    const bl = reversed ? "逆位置  REVERSED" : "正位置  UPRIGHT"; g.font = "700 20px 'Noto Sans JP'"; const bw = g.measureText(bl).width + 44;
    g.fillStyle = reversed ? "#111A3A" : "#D4AF6A"; g.beginPath(); g.moveTo(tx, 306); g.lineTo(tx + bw, 306); g.lineTo(tx + bw - 12, 342); g.lineTo(tx, 342); g.closePath(); g.fill();
    if (reversed) { g.strokeStyle = "#87CEEB"; g.lineWidth = 1.5; g.stroke(); }
    g.fillStyle = reversed ? "#87CEEB" : "#060913"; g.fillText(bl, tx + 16, 332);
    g.fillStyle = "#D4AF6A"; g.font = "500 24px 'Noto Sans JP'"; g.fillText((side.keywords || []).map((k) => `「${k}」`).join(" "), tx, 392);
    // ラッキー／相棒
    const ly = 470;
    colors.forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(tx + 18 + i * 34, ly, 18, 0, 7); g.fill(); g.strokeStyle = "#060913"; g.lineWidth = 3; g.stroke(); });
    const lx = tx + 44 + (colors.length - 1) * 34;
    g.fillStyle = "rgba(255,255,255,.55)"; g.font = "500 15px Oswald"; g.fillText("LUCKY COLOR", lx, ly - 10);
    g.fillStyle = "#fff"; for (let sz = 24; sz >= 16; sz -= 2) { g.font = `700 ${sz}px 'Noto Sans JP'`; if (g.measureText(card.gem).width <= 360 - (lx - tx)) break; } g.fillText(card.gem, lx, ly + 16);
    const px = tx + 470, pr = 44;
    const face = await loadImg(faceUrl(card.characters[0].name));
    const por = face || await loadImg(portraitUrl(card.characters[0].name), true);
    if (por) {
      try {
        g.fillStyle = "#111A3A"; g.beginPath(); g.arc(px, ly, pr, 0, 7); g.fill();
        g.save(); g.beginPath(); g.arc(px, ly, pr, 0, 7); g.clip();
        if (face) g.drawImage(por, px - pr, ly - pr, pr * 2, pr * 2);
        else { const s = Math.max(pr * 2 / por.width, pr * 2 / por.height) * 1.6; g.drawImage(por, px - por.width * s / 2, ly - pr - 10, por.width * s, por.height * s); }
        g.restore(); g.strokeStyle = "#D4AF6A"; g.lineWidth = 2; g.beginPath(); g.arc(px, ly, pr, 0, 7); g.stroke();
      } catch {}
    }
    g.fillStyle = "rgba(255,255,255,.55)"; g.font = "500 15px Oswald"; g.fillText("TODAY'S PARTNER", px + pr + 14, ly - 10);
    g.fillStyle = "#fff"; for (let sz = 22; sz >= 14; sz -= 2) { g.font = `700 ${sz}px 'Noto Sans JP'`; if (g.measureText(partnerLabel(card)).width <= W - 60 - (px + pr + 14)) break; } g.fillText(partnerLabel(card), px + pr + 14, ly + 16);
    g.fillStyle = "#87CEEB"; g.font = "600 18px Oswald"; g.fillText("VOICE CONNECT MEMORIAL", tx, H - 70);
    g.fillStyle = "rgba(255,255,255,.45)"; g.font = "400 15px 'Noto Sans JP'"; g.fillText(`${SITE.hashtags.join("  ")}   ${SITE.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}`, tx, H - 46);
    return new Promise((res) => c.toBlob(res, "image/png"));
  }

  /* ---------- トースト ---------- */
  let toastTimer = 0;
  function toast(html, ms = 6000) {
    const t = $("#toast"); t.classList.remove("hidden"); t.innerHTML = html;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("hidden"), ms);
  }

  /* ---------- Xでシェア（画像つき）。スマホ＝共有シート／PC＝画像をコピーして投稿画面へ ---------- */
  const shareState = { text: "", url: "", intent: "" };
  $("#btn-share").addEventListener("click", async () => {
    const btn = $("#btn-share");
    if (btn.disabled) return;
    const key = todayKey(), draw = drawFor(key), card = tarotData[draw.card];
    const fullText = `${shareState.text}\n${shareState.url}`;
    const canShareFiles = navigator.canShare && navigator.canShare({ files: [new File([new Blob()], "x.png", { type: "image/png" })] });
    btn.disabled = true; const label = btn.textContent; btn.textContent = "画像を用意中…";
    try {
      if (canShareFiles) {
        // スマホ: 共有シートから X を選ぶと画像＋本文が入る
        const blob = await buildWideImage(card, draw.reversed, key);
        const file = new File([blob], `kuya-tarot_${key}.png`, { type: "image/png" });
        try { await navigator.share({ files: [file], text: fullText }); }
        catch (e) { if (e && e.name !== "AbortError") window.open(shareState.intent, "_blank", "noopener"); }
        return;
      }
      if (navigator.clipboard && window.ClipboardItem && isSecureContext) {
        // PC: 画像をクリップボードへ（ユーザー操作の直後に呼ぶ必要があるので Promise で渡す）
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": buildWideImage(card, draw.reversed, key) })]);
          const w = window.open(shareState.intent, "_blank", "noopener");
          toast(`画像をコピーしました。開いた投稿画面で <span class="font-en text-gold">Ctrl+V</span>（Macは ⌘V）すると画像が付きます。${w ? "" : `<br><a class="text-accent underline" href="${esc(shareState.intent)}" target="_blank" rel="noopener">投稿画面を開く ↗</a>`}`, 9000);
          return;
        } catch { /* コピー不可 → 下へ */ }
      }
      window.open(shareState.intent, "_blank", "noopener");
      toast("この環境では画像を自動で付けられません。「結果カードを保存」した画像を投稿に添付してください。", 7000);
    } finally { btn.disabled = false; btn.textContent = label; }
  });

  let shareBlob = null, shareBlobUrl = null, shareWideBlob = null, shareWideUrl = null, shareKind = "tall";
  function showShareKind(kind) {
    shareKind = kind;
    const url = kind === "wide" ? shareWideUrl : shareBlobUrl, blob = kind === "wide" ? shareWideBlob : shareBlob;
    $("#share-img").src = url; $("#share-dl").href = url;
    $("#share-dl").download = `kuya-tarot_${todayKey()}${kind === "wide" ? "_x" : ""}.png`;
    document.querySelectorAll(".share-kind").forEach((b) => { const on = b.dataset.kind === kind; b.className = `share-kind clip-tag px-3 py-1 ${on ? "bg-gold text-night" : "border border-white/20 text-white/50"}`; });
    const file = new File([blob], "kuya-tarot.png", { type: "image/png" });
    $("#share-native").classList.toggle("hidden", !(navigator.canShare && navigator.canShare({ files: [file] })));
  }
  document.querySelectorAll(".share-kind").forEach((b) => b.addEventListener("click", () => showShareKind(b.dataset.kind)));
  $("#btn-image").addEventListener("click", async () => {
    const btn = $("#btn-image");
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = "生成中…";
    try {
      const key = todayKey(), draw = drawFor(key);
      [shareBlob, shareWideBlob] = await Promise.all([buildResultImage(tarotData[draw.card], draw.reversed, key), buildWideImage(tarotData[draw.card], draw.reversed, key)]);
      if (shareBlobUrl) URL.revokeObjectURL(shareBlobUrl);
      if (shareWideUrl) URL.revokeObjectURL(shareWideUrl);
      shareBlobUrl = URL.createObjectURL(shareBlob); shareWideUrl = URL.createObjectURL(shareWideBlob);
      showShareKind("tall");
      $("#share-modal").classList.remove("hidden");
      modalOpened($("#share-modal"), "#share-close");
    } finally { btn.disabled = false; btn.textContent = "結果カードを保存"; }
  });
  $("#share-native").addEventListener("click", () => {
    const blob = shareKind === "wide" ? shareWideBlob : shareBlob;
    if (!blob) return;
    navigator.share({ files: [new File([blob], `kuya-tarot_${todayKey()}.png`, { type: "image/png" })], text: `${shareState.text}\n${shareState.url}` }).catch(() => {});
  });
  const closeShare = () => { $("#share-modal").classList.add("hidden"); modalClosed(); };
  $("#share-close").addEventListener("click", closeShare);
  $("#share-modal").addEventListener("click", (e) => { if (e.target === $("#share-modal") || e.target === $("#share-modal").firstElementChild) closeShare(); });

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
          <div class="relative">${cardMarkup(card, { faceUp: known, thumb: true })}</div>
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
    renderStats(count);
    calMonth = todayKey().slice(0, 7); calSel = null;
    renderCal();
    checkCelebration(count);
  }

  /* ---------- 祝福演出（称号到達・連続記録の節目・コンプリート。各一度だけ） ---------- */
  function checkCelebration(dexCount) {
    const seen = load("vcm-tarot:cele", null);
    let ri = 0; ranks.forEach((r, i) => { if (dexCount >= r.min) ri = i; });
    const streak = streakOf(load(LS.draws, {}));
    const milestones = Object.keys(celebrations.streak).map(Number).sort((a, b) => a - b);
    if (!seen) { // 初回は現状を記録するだけ（いきなり祝わない）
      save("vcm-tarot:cele", { rank: ri, streaks: milestones.filter((m) => streak >= m) });
      return;
    }
    let show = null;
    if (ri > (seen.rank ?? 0)) {
      const r = ranks[ri];
      show = ri === ranks.length - 1
        ? { label: "ALL 44 COLLECTED", rank: r.ja, sub: r.en, msg: celebrations.rank[ri] || "" }
        : { label: "NEW TITLE", rank: r.ja, sub: r.en, msg: celebrations.rank[ri] || "" };
      seen.rank = ri;
    } else {
      const m = milestones.filter((m) => streak >= m && !(seen.streaks || []).includes(m)).pop();
      if (m) {
        const c = celebrations.streak[m];
        show = { label: `${m} DAYS IN A ROW`, rank: `連続 ${m} 日`, sub: c.en, msg: c.msg };
        seen.streaks = [...(seen.streaks || []), m];
      }
    }
    // 祝うのは一度に一つ。称号と重なった連続の節目は、次に図鑑を開いたときに祝う
    save("vcm-tarot:cele", seen);
    if (show) openCelebration(show);
  }
  function openCelebration(c) {
    $("#cele-label").textContent = c.label; $("#cele-rank").textContent = c.rank; $("#cele-sub").textContent = c.sub; $("#cele-msg").textContent = c.msg;
    $("#cele").classList.remove("hidden"); playSe("celebrate");
    modalOpened($("#cele"), "#cele-close");
    const box = $(".cele-box"); box.style.animation = "none"; void box.offsetWidth; box.style.animation = "";
    setTimeout(() => burst(innerWidth / 2, innerHeight / 2, 140, 2.2), 250);
    setTimeout(() => burst(innerWidth / 2 - 120, innerHeight / 2 - 60, 60, 2), 650);
    setTimeout(() => burst(innerWidth / 2 + 120, innerHeight / 2 - 60, 60, 2), 900);
  }
  const closeCelebration = () => { $("#cele").classList.add("hidden"); modalClosed(); };
  $("#cele-close").addEventListener("click", closeCelebration);
  $("#cele").addEventListener("click", (e) => { if (e.target === $("#cele")) closeCelebration(); });

  /* ---------- 連続日数・称号 ---------- */
  function streakOf(draws) {
    const t = todayKey();
    let k = draws[t] ? t : shiftKey(t, -1);
    if (!draws[k]) return 0;
    let n = 0; while (draws[k] && n < 10000) { n++; k = shiftKey(k, -1); }
    return n;
  }
  function renderStats(dexCount) {
    const draws = load(LS.draws, {}), t = todayKey();
    const n = streakOf(draws), total = Object.keys(draws).length;
    $("#streak").textContent = n; $("#total").textContent = total;
    $("#streak-star").classList.toggle("off", n === 0);
    $("#streak-sub").textContent = n === 0 ? "今日の一枚から、また始めよう。" : draws[t] ? "今日も引きました" : "今日の一枚を引くと続きます";
    let ri = 0; ranks.forEach((r, i) => { if (dexCount >= r.min) ri = i; });
    const r = ranks[ri], next = ranks[ri + 1];
    $("#rank-name").textContent = r.ja; $("#rank-en").textContent = r.en;
    $("#rank-next").textContent = next ? `次の称号「${next.ja}」まで あと ${next.min - dexCount} 枠` : "すべての星を繋いだ人";
    $("#rank-bar").style.width = (next ? ((dexCount - r.min) / (next.min - r.min)) * 100 : 100) + "%";
  }

  /* ---------- 今月の星図（引いた札が並ぶカレンダー） ---------- */
  let calMonth = todayKey().slice(0, 7), calSel = null;
  function renderCal() {
    const draws = load(LS.draws, {});
    const [Y, M] = calMonth.split("-").map(Number);
    const t = todayKey();
    const dow = new Date(Date.UTC(Y, M - 1, 1)).getUTCDay(), days = new Date(Date.UTC(Y, M, 0)).getUTCDate();
    $("#cal-title").textContent = `${Y}年${M}月`;
    let html = ["S", "M", "T", "W", "T", "F", "S"].map((w) => `<div class="wd">${w}</div>`).join("");
    for (let i = 0; i < dow; i++) html += `<div class="day empty"></div>`;
    let count = 0;
    for (let d = 1; d <= days; d++) {
      const key = `${Y}-${String(M).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dr = draws[key], future = key > t, card = dr ? tarotData[dr.card] : null;
      if (card) count++;
      const a11y = card ? ` role="button" tabindex="0" aria-label="${M}月${d}日 ${esc(card.nameJa)}${dr.reversed ? " 逆位置" : ""}"${calSel === key ? ' aria-pressed="true"' : ""}` : ' aria-hidden="true"';
      html += `<div class="day ${card ? "drawn" : future ? "future" : ""} ${key === t ? "today" : ""} ${calSel === key ? "sel" : ""}" data-key="${key}"${a11y} style="--c:${card ? (card.gemColors || ["#D4AF6A"])[0] : "#D4AF6A"}">
        <span class="n">${d}</span>
        ${card ? `<span class="num ${dr.reversed ? "rev" : ""}">${esc(card.numeral)}</span><span class="dot"></span>` : `<span class="star">·</span>`}
      </div>`;
    }
    $("#cal").innerHTML = html;
    $("#month-count").textContent = count;
    const atLatest = calMonth >= t.slice(0, 7);
    $("#cal-next").disabled = atLatest; $("#cal-next").classList.toggle("opacity-30", atLatest);
    $("#cal").querySelectorAll(".day.drawn").forEach((el) => {
      const sel = (focus) => { calSel = el.dataset.key; renderCal(); showCalDetail(calSel); if (focus) $(`#cal .day[data-key="${calSel}"]`)?.focus({ preventScroll: true }); };
      el.addEventListener("click", () => sel(false));
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sel(true); } });
    });
    requestAnimationFrame(drawCalLines);
  }
  // 連続して引いた日同士を線で繋ぐ（星座風）
  function drawCalLines() {
    const svg = $("#cal-lines"), chart = $(".chart");
    if (!svg || !chart || chart.offsetParent === null) return;
    const box = chart.getBoundingClientRect();
    const cells = [...$("#cal").querySelectorAll(".day.drawn")];
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    let d = "";
    for (let i = 1; i < cells.length; i++) {
      if (cells[i].dataset.key !== shiftKey(cells[i - 1].dataset.key, 1)) continue;
      const a = cells[i - 1].getBoundingClientRect(), b = cells[i].getBoundingClientRect();
      d += `<line x1="${a.left - box.left + a.width / 2}" y1="${a.top - box.top + a.height / 2}" x2="${b.left - box.left + b.width / 2}" y2="${b.top - box.top + b.height / 2}"/>`;
    }
    svg.innerHTML = d;
  }
  function showCalDetail(key) {
    const dr = load(LS.draws, {})[key]; if (!dr) return;
    const card = tarotData[dr.card];
    $("#cal-detail").innerHTML = `
      <span class="font-en text-xs text-white/40 tracking-widest">${key.replace(/-/g, ".")}</span>
      <span class="font-tarot text-gold">${esc(card.numeral)}</span>
      <span class="font-bold">${esc(card.nameEn)}<span class="text-white/60 font-normal ml-1">${esc(card.nameJa)}</span></span>
      <span class="pos-badge ${dr.reversed ? "bg-deepblue text-accent border border-accent/50" : "bg-gold text-night"} font-bold text-[10px] px-2 py-0.5">${dr.reversed ? "逆位置" : "正位置"}</span>
      <span class="text-white/50 text-xs">${esc(card.characters.map((c) => c.name).join("・"))}</span>`;
  }
  $("#cal-prev").addEventListener("click", () => { const [Y, M] = calMonth.split("-").map(Number); calMonth = M === 1 ? `${Y - 1}-12` : `${Y}-${String(M - 1).padStart(2, "0")}`; renderCal(); });
  $("#cal-next").addEventListener("click", () => { if ($("#cal-next").disabled) return; const [Y, M] = calMonth.split("-").map(Number); calMonth = M === 12 ? `${Y + 1}-01` : `${Y}-${String(M + 1).padStart(2, "0")}`; renderCal(); });
  addEventListener("resize", drawCalLines);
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
      setTimeout(() => { $(".tcard", box).classList.add("flipped"); playSe("extra"); save(LS.extra, true); }, 600);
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
    modalOpened(dexModal, "#dex-modal-close");
  }
  function closeDexModal() { dexModal.classList.add("hidden"); document.body.style.overflow = ""; modalClosed(); }
  $("#dex-modal-close").addEventListener("click", closeDexModal);
  dexModal.addEventListener("click", (e) => { if (e.target === dexModal || e.target === dexModal.firstElementChild) closeDexModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!zoom.classList.contains("hidden")) closeZoom();
    else if (!$("#cele").classList.contains("hidden")) closeCelebration();
    else if (!$("#share-modal").classList.contains("hidden")) closeShare();
    else if (!dexModal.classList.contains("hidden")) closeDexModal();
  });

  /* ---------- モーダル共通（a11y）: 開いたら中へフォーカス、閉じたら元へ戻す、Tabは中で循環 ---------- */
  let lastFocus = null;
  function modalOpened(el, focusSel) {
    lastFocus = document.activeElement;
    const target = (focusSel && $(focusSel, el)) || el;
    requestAnimationFrame(() => target.focus({ preventScroll: true }));
  }
  function modalClosed() {
    const back = lastFocus; lastFocus = null;
    if (back && back !== document.body && document.contains(back) && typeof back.focus === "function") back.focus({ preventScroll: true });
  }
  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
  function openModal() { return [zoom, $("#cele"), $("#share-modal"), dexModal].find((m) => !m.classList.contains("hidden")); }
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const m = openModal(); if (!m) return;
    const items = [...m.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
    if (!items.length) { e.preventDefault(); m.focus(); return; }
    const first = items[0], last = items[items.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || cur === m || !m.contains(cur))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (cur === last || !m.contains(cur))) { e.preventDefault(); first.focus(); }
  });

  /* ---------- 星空（ポータルと同じ生成） ---------- */
  function makeStars(field) {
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
  }
  document.querySelectorAll(".starfield").forEach(makeStars);

  /* ---------- デバッグ（?debug=1） ---------- */
  if (DEBUG) {
    const panel = $("#debug");
    panel.classList.remove("hidden");
    $("#dbg-toggle").addEventListener("click", () => {
      const p = $("#dbg-panel"); p.classList.toggle("hidden");
      $("#dbg-toggle").textContent = p.classList.contains("hidden") ? "DEBUG ▸" : "DEBUG ▾";
      $("#dbg-toggle").setAttribute("aria-expanded", String(!p.classList.contains("hidden")));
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

  /* ---------- オープニング（初回訪問時に1セッション1回。?intro で強制再生） ---------- */
  const opening = $("#opening");
  let opToken = 0, opDone = true;
  async function typewriter(el, text, token) {
    el.textContent = "";
    for (const ch of text) {
      if (token !== opToken) return;
      el.textContent += ch;
      await wait(ch === "\n" ? 320 : (/[、。…]/.test(ch) ? 180 : 45));
    }
  }
  function buildOpening() {
    const kbs = [
      "--kb-from: 0, 2%; --kb-to: 0, -2%;",
      "--kb-from: 2%, 0; --kb-to: -2%, -1%;",
    ];
    const slides = (SITE.intro || []).map((s, i) => `
      <div class="slide" data-dur="5200" style="${kbs[i % kbs.length]}">
        <div class="art ph-${(i % 2) + 1}"><div class="starfield absolute inset-0"></div>${i === 0 ? '<span class="shooting"></span>' : ""}<img src="${esc(s.image || "")}" alt="" onerror="this.remove()"></div>
        <div class="vignette"></div>
        <div class="cap"><p class="en">${esc(s.en)}</p><p class="ja">${esc(s.ja)}</p></div>
      </div>`);
    slides.push(`
      <div class="slide" data-dur="99999" style="--kb-dur: 9s; --kb-from: 0, 0; --kb-to: 0, -3%;">
        <div class="art ph-3"><div class="starfield absolute inset-0"></div><div class="candle"></div><img src="${esc(KV_IMAGE)}"${KV_SRCSET ? ` srcset="${KV_SRCSET}" sizes="100vw"` : ""} alt="" style="object-position: 66% 32%" onerror="this.remove()"></div>
        <div class="vignette"></div>
      </div>`);
    $("#opening-slides").innerHTML = slides.join("");
    $("#opening-slides").querySelectorAll(".starfield").forEach(makeStars);
  }
  async function playOpening() {
    const token = ++opToken; opDone = false;
    buildOpening();
    opening.classList.remove("hidden", "done");
    document.body.style.overflow = "hidden";
    currentScreen = "opening"; setBgm("opening");
    const slides = [...opening.querySelectorAll(".slide")];
    const dialog = $(".dialog", opening);
    for (let i = 0; i < slides.length; i++) {
      if (token !== opToken) return;
      slides.forEach((s, j) => s.classList.toggle("on", j === i));
      if (i < slides.length - 1) { await wait(+slides[i].dataset.dur); continue; }
      await wait(1400);
      dialog.classList.add("on");
      await wait(500);
      await typewriter($(".txt", dialog), SITE.greeting, token);
      if (token !== opToken) return;
      dialog.classList.add("end");
      await wait(1600);
      if (token === opToken) endOpening();
    }
  }
  function endOpening() {
    if (opDone) return;
    opDone = true; opToken++;
    try { sessionStorage.setItem("vcm-tarot:intro", "1"); } catch {}
    document.body.style.overflow = "";
    opening.classList.add("done");
    currentScreen = "entry"; setBgm("entry");
    setTimeout(() => { opening.classList.add("hidden"); $("#opening-slides").innerHTML = ""; }, 1100);
    // そのまま札を引く画面へ（当日引いた済みなら入口に戻る）
    const next = hasDrawnToday() ? "#entry" : "#draw";
    if (location.hash === next) route(); else location.hash = next;
  }
  opening.addEventListener("click", endOpening);
  document.addEventListener("keydown", (e) => { if (!opDone && (e.key === " " || e.key === "Enter" || e.key === "Escape")) endOpening(); });

  /* ---------- 起動 ---------- */
  route();
  const params = new URLSearchParams(location.search);
  const introSeen = (() => { try { return sessionStorage.getItem("vcm-tarot:intro"); } catch { return "1"; } })();
  const wantsIntro = params.has("intro") || (!introSeen && (location.hash === "" || location.hash === "#entry"));
  if (wantsIntro && !reduceMotion) playOpening();
  console.log("%c KOTONOHA ARCANA %c 今日の一枚は、あなたのためだけに。", "background:#D4AF6A;color:#060913;font-weight:bold;padding:2px 6px", "color:#87CEEB");
})();
