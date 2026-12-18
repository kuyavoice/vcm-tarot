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
    dexSeen: "vcm-tarot:dexSeen", // 図鑑で解放演出を見せ終えた枠（"11-u" などの配列）
    bgm:   "vcm-tarot:bgm",     // ミュート状態
  };
  const CARD_COUNT = tarotData.length;      // 22
  const DEX_TOTAL  = CARD_COUNT * 2;        // 44
  const DEBUG = new URLSearchParams(location.search).get("debug") === "1";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? Math.min(ms, 120) : ms));

  // 端末に書き込めなかった値は、このページを開いている間だけ mem に覚えておく
  // （以前は黙って捨てていたので、札を選んでも「まだ引いていない」扱いになり、引く画面に戻され続けた）
  const mem = {};
  let storageBroken = false, storageWarned = false;
  const load = (key, fallback) => {
    try { const v = key in mem ? mem[key] : localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  };
  const save = (key, val) => {
    const s = JSON.stringify(val);
    try { localStorage.setItem(key, s); delete mem[key]; }
    catch { mem[key] = s; storageBroken = true; }
  };
  // 結果画面・図鑑で一度だけ知らせる
  function warnStorage() {
    if (!storageBroken || storageWarned) return;
    storageWarned = true;
    setTimeout(() => toast("ごめんね、このブラウザだと記録を残せないみたいだ。今日の札は見られるけど、ページを閉じると図鑑や連続記録は消えてしまうよ", 9000), 1200);
  }

  /* ---------- 日本時間の日付キー ---------- */
  const JST_MS = 9 * 60 * 60 * 1000;
  let debugDate = (() => { try { return sessionStorage.getItem("vcm-tarot:debug-date"); } catch { return null; } })() || null;
  // デバッグ用: 出る札を指定する（"14" ＝14番の正位置／"14r" ＝逆位置）。?debug=1&card=14r でも指定できる（card= だけなら解除）
  let debugCard = (() => {
    if (!DEBUG) return null;
    try {
      const q = new URLSearchParams(location.search).get("card");
      if (q !== null) {
        const m = /^(\d{1,2})(r?)$/i.exec(q.trim());
        m ? sessionStorage.setItem("vcm-tarot:debug-card", parseInt(m[1], 10) + (m[2] ? "r" : "")) : sessionStorage.removeItem("vcm-tarot:debug-card");
      }
      return sessionStorage.getItem("vcm-tarot:debug-card");
    } catch { return null; }
  })() || null;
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
    if (DEBUG && debugCard) {   // デバッグ: 指定した札を必ず出す（その日の記録より優先）
      const n = parseInt(debugCard, 10);
      if (n >= 0 && n < CARD_COUNT) return { card: n, reversed: /r$/.test(debugCard), navigator: null, recorded: Boolean(draws[key]) };
    }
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
    modalOpened(zoom, "#zoom-close"); ovOpened(zoom, closeZoom);
  }
  function closeZoom() { zoom.classList.add("hidden"); zoomBody.innerHTML = ""; resetZoom(); modalClosed(); ovClosed(zoom); }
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
    // BGM は2本の要素を使い回す（曲ごとに新しく作らない）。iPhone は「タップの中で一度鳴らした要素」しか
    // タップの外で鳴らせないので、最初のタップで2本とも鳴らせる状態にしておく（下の onGesture）
    pool: [new Audio(), new Audio()],
    ctx: null, seGain: null, buf: {}, bufWait: {},   // iPhone 用（useGraph）: 効果音は Web Audio で鳴らす
  };
  snd.pool.forEach((a) => { a.preload = "auto"; });
  // iPhone は audio.volume を変えられない（常に 1）。その端末でだけ Web Audio を使う（ほかの端末はこれまでどおり）。
  // Web Audio は消音スイッチで止まるので、止まらない設定（audioSession）ができる iOS 16.4 以降に限る。
  // URL に ?audio=plain を付けると使わない（実機での聞き比べ用）
  const volLocked = (() => { try { const t = new Audio(); t.volume = .5; return t.volume !== .5; } catch { return false; } })();
  const AC = window.AudioContext || window.webkitAudioContext;
  let useGraph = volLocked && !!AC && !!navigator.audioSession && !/[?&]audio=plain(&|$)/.test(location.search);
  // BGM の音量。iPhone では audio.volume が効かないので、Web Audio の GainNode（a._gain）で作る。
  // 音量の読み書きは必ずこの2つを通す（a._v に覚えておき、GainNode が付いたらそちらへ反映する）
  const vol = (a) => a._v ?? a.volume;
  function setVol(a, v) { a._v = v; if (a._gain) a._gain.gain.value = v; else a.volume = v; }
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
    const id = (audio._fade = (audio._fade || 0) + 1);   // 同じ要素に新しいフェードが始まったら、古いほうはやめる（done も呼ばない）
    const from = vol(audio), start = performance.now();
    const step = (t) => {
      if (audio._fade !== id) return;
      const k = Math.max(0, Math.min(1, (t - start) / ms));   // 最初のコマは t が start より僅かに前のことがある。負の音量は例外になり、フェードがそこで止まって無音のままになる
      setVol(audio, from + (target - from) * k);
      if (k < 1) requestAnimationFrame(step); else done?.();
    };
    requestAnimationFrame(step);
  }
  // 使っていないほうの要素を、次の曲用に用意する
  function takeBgmEl(url, loop) {
    const a = snd.pool.find((p) => p !== snd.bgm);
    a._use = (a._use || 0) + 1; a._fade = (a._fade || 0) + 1;   // 前の曲のフェードと後始末が残っていたら無効にする
    a.pause(); a.loop = loop; setVol(a, 0); a.onerror = null;
    a.onended = () => { if (snd.bgm === a) { snd.bgm = null; snd.bgmKey = null; setBgm(currentScreen); } };   // opening が終わったら main へ
    a.src = url;
    return a;
  }
  function setBgm(screen) {
    const next = bgmFor(screen);
    if (!next) return;
    if (snd.bgm && snd.bgmKey === next.key) return;
    const old = snd.bgm;
    if (old) fadeTo(old, 0, 600, () => { old.pause(); old.removeAttribute("src"); old.load(); });
    const a = takeBgmEl(next.url, next.key !== "opening");
    snd.bgm = a; snd.bgmKey = next.key; snd.bgmUrl = next.url;
    if (snd.unlocked && !snd.muted) { a.play().catch(() => {}); fadeTo(a, snd.ducked ? AUDIO.bgmVolume * .3 : AUDIO.bgmVolume, 800); }
  }
  function syncBgmButton() {
    const btn = $("#bgm-btn");
    const hasBgm = Object.values(AUDIO.bgm).some((u) => snd.exists[u]);
    btn.classList.toggle("hidden", !hasBgm);
    btn.textContent = snd.muted ? "♪" : "♪ ON";
    btn.classList.toggle("on", !snd.muted);   // 色は style.css の #bgm-btn.on（Tailwind の bg-gold は bg-night/80 に負けて、暗い地に暗い文字になっていた）
    btn.setAttribute("aria-pressed", String(!snd.muted));
    btn.setAttribute("aria-label", snd.muted ? "♪ BGMを鳴らす" : "♪ ON BGMを止める");
  }
  $("#bgm-btn").addEventListener("click", () => {
    snd.muted = !snd.muted; save(LS.bgm, snd.muted); syncBgmButton();
    if (snd.muted) { if (snd.bgm) fadeTo(snd.bgm, 0, 300, () => snd.bgm?.pause()); }
    else if (snd.bgm) { snd.bgm.play().catch(() => {}); fadeTo(snd.bgm, AUDIO.bgmVolume, 500); }
  });
  function playSe(key) {
    const url = AUDIO.se[key]; if (!url || !snd.exists[url] || snd.muted || !snd.unlocked) return;
    if (snd.buf[key] && snd.ctx.state === "running") {   // iPhone: タップの外（めくれた後・図鑑に載った時など）でも鳴る
      const s = snd.ctx.createBufferSource(); s.buffer = snd.buf[key]; s.connect(snd.seGain); s.start();
      return;
    }
    const base = snd.se[key] || (snd.se[key] = new Audio(url));
    const a = base.cloneNode(); a.volume = AUDIO.seVolume; a.play().catch(() => {});
  }
  // 最初のタップ／キーで解錠（iOS・Chrome の自動再生制限）
  function unlockAudio() {
    if (snd.unlocked) return;
    snd.unlocked = true;
    if (snd.bgm && !snd.muted) { snd.bgm.play().catch(() => {}); fadeTo(snd.bgm, AUDIO.bgmVolume, 800); }
    if (!useGraph) Object.keys(AUDIO.se).forEach((k) => { const u = AUDIO.se[k]; if (snd.exists[u] && !snd.se[k]) { snd.se[k] = new Audio(u); snd.se[k].preload = "auto"; } });
  }
  /* iPhone 向け。iPhone は、タップ（click / touchend / keydown）の中で一度鳴らした要素しか、タップの外で鳴らせない。
     pointerdown はタップと認められないので、上の unlockAudio の再生は iPhone では通らないことがある。
     そこで、タップのたびに次のことをする（済んだものは何もしない）:
       ・BGM 用の2本のうち、鳴っているべきなのに止まっているほうを鳴らし直す
       ・使っていないほうは、無音の音を一瞬だけ鳴らして「鳴らせる要素」にしておく（画面を変えたときの曲の切り替えのため）
       ・効果音用の Web Audio を動かす（useGraph のときだけ） */
  const SILENT = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
  function onGesture(e) {
    unlockAudio();
    if (e.type === "pointerdown") return;
    if (useGraph) graphGesture();
    for (const a of snd.pool) {
      if (a._ok) continue;
      if (!a.paused) { a._ok = true; continue; }   // 鳴っている＝もう鳴らせる要素
      if (a === snd.bgm) {
        if (snd.muted || mvOpen || gateOpen) continue;   // はじまりの画面では、ボタンを押すまで鳴らさない
        fadeTo(a, snd.ducked ? AUDIO.bgmVolume * .3 : AUDIO.bgmVolume, 800);
        a.play().then(() => { a._ok = true; }).catch(() => {});
      } else {
        const use = a._use;
        a.src = SILENT;
        a.play().then(() => { a._ok = true; if (a._use === use && a !== snd.bgm) { a.pause(); a.removeAttribute("src"); a.load(); } }).catch(() => {});
      }
    }
  }
  for (const ev of ["pointerdown", "keydown", "touchend", "click"]) addEventListener(ev, onGesture, { capture: true, passive: true });
  // iPhone の効果音: Web Audio に読み込んでおけば、タップの外でも鳴らせる（audio 要素は1回ごとに作るので、タップの外では鳴らない）
  function graphGesture() {
    if (!snd.ctx) {
      try { navigator.audioSession.type = "playback"; } catch {}   // 消音スイッチでも鳴る（audio 要素と同じ扱いにする）
      try {
        const c = new AC();
        snd.seGain = c.createGain(); snd.seGain.gain.value = AUDIO.seVolume; snd.seGain.connect(c.destination);
        snd.ctx = c;
      } catch { useGraph = false; return; }
    }
    if (snd.ctx.state !== "running") snd.ctx.resume().then(attachGains).catch(() => {});
    else attachGains();
    loadSeBuffers();
  }
  // BGM 用の2本を GainNode につなぐ（一度つなぐと外せない）。Web Audio が動いているのを確かめてからつなぐ。
  // つなぐ前は audio 要素から直に鳴る（iPhone では音量 1 のまま）
  function attachGains() {
    if (!snd.ctx || snd.ctx.state !== "running") return;
    for (const a of snd.pool) {
      if (a._gain) continue;
      try {
        const g = snd.ctx.createGain(); g.gain.value = a._v ?? 1;
        snd.ctx.createMediaElementSource(a).connect(g); g.connect(snd.ctx.destination);
        a._gain = g;
      } catch {}
    }
  }
  function loadSeBuffers() {
    if (!snd.ctx) return;
    Object.keys(AUDIO.se).forEach((k) => {
      const u = AUDIO.se[k];
      if (!snd.exists[u] || snd.buf[k] || snd.bufWait[k]) return;
      snd.bufWait[k] = fetch(u).then((r) => r.arrayBuffer()).then((ab) => new Promise((res, rej) => snd.ctx.decodeAudioData(ab, res, rej))).then((b) => { snd.buf[k] = b; }).catch(() => {});
    });
  }
  // タブが隠れたら止め、戻ったら再開
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && snd.ctx && snd.ctx.state !== "running") snd.ctx.resume().catch(() => {});
    if (!snd.bgm || snd.muted) return;
    if (document.hidden) snd.bgm.pause(); else if (!mvOpen) snd.bgm.play().catch(() => {});
  });
  // 起動時に存在確認（HEAD）。あるものだけ使う
  let currentScreen = "entry";
  (async () => {
    await Promise.all([...Object.values(AUDIO.bgm), ...Object.values(AUDIO.se)].map(probe));
    syncBgmButton();
    setBgm(currentScreen);
    loadSeBuffers();   // 存在確認より先にタップされていたとき用
  })();

  /* ---------- ボイス（§10）。再生中は BGM を下げる ---------- */
  let voiceAudio = null;
  function duck(on) {
    snd.ducked = on;
    if (snd.bgm && !snd.muted) fadeTo(snd.bgm, on ? AUDIO.bgmVolume * .3 : AUDIO.bgmVolume, 400);
  }
  function playVoice(src, next, ready) {   // ready＝タップの中で用意しておいた音声（オープニング用）
    if (!src) return;
    voiceAudio?.pause();
    const v = voiceAudio = ready || new Audio(src);
    duck(true);
    v.play().catch(() => duck(false));
    // 続きの声（next）も同じ要素で鳴らす。新しい要素だと、iPhone ではタップの外になって鳴らない
    let rest = next;
    v.addEventListener("ended", function onEnd() {
      if (rest) { const n = rest; rest = null; v.src = n; v.play().catch(() => duck(false)); }
      else { v.removeEventListener("ended", onEnd); duck(false); }
    });
  }
  // AI音声の表記はボイスが1本でも設定されていれば表示
  if (tarotData.some((c) => c.upright.voice || c.reversed.voice || c.charVoice) || SITE.greetingVoice || extraCard.voice) $("#ai-voice-note").classList.remove("hidden");

  /* ---------- 入口のキービジュアル（動画があれば動画） ---------- */
  const KV_SRCSET = KV_IMAGE === "kv.webp" ? "kv_960.webp 960w, kv_1280.webp 1280w, kv.webp 1600w" : "";
  (function mountKv() {
    const box = $("#kv-media");
    const img = document.createElement("img");
    img.src = KV_IMAGE; img.alt = "占い師の空夜"; img.className = "absolute inset-0 w-full h-full object-cover object-top";
    // 画面幅に合わせて 960 / 1280 / 1600px 版を出し分け（index.html の preload と同じ組）
    if (KV_SRCSET) { img.srcset = KV_SRCSET; img.sizes = "100vw"; }
    img.fetchPriority = window.__kvFirst === false ? "low" : "high";   // はじまりの画面の裏にあるときは後回し（index.html の先読みと同じ判定）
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
  // 生きているKV: 光の粒を漂わせる（絵の呼吸と灯りのゆらぎは CSS の kvBreathe / kvFlicker）
  function fitMotes() { const box = $("#kv-motes"); if (box && box.clientHeight) box.style.setProperty("--h", box.clientHeight + "px"); }
  (function mountMotes() {
    const box = $("#kv-motes");
    if (!box || reduceMotion) return;
    box.innerHTML = Array.from({ length: 18 }, () => `<span style="--l:${(Math.random() * 100).toFixed(1)}%;--s:${(1.5 + Math.random() * 3).toFixed(1)}px;--t:${(9 + Math.random() * 10).toFixed(1)}s;--dl:-${(Math.random() * 19).toFixed(1)}s;--dx:${(Math.random() * 60 - 30).toFixed(0)}px;--o:${(.35 + Math.random() * .5).toFixed(2)}"></span>`).join("");
    fitMotes(); addEventListener("resize", fitMotes);
  })();

  /* ---------- 画面切替（hash ルーティング） ---------- */
  const screens = ["entry", "draw", "result", "dex"];
  let countdownTimer = null;
  // 画面遷移の斜めワイプ: 画面は即座に切り替え、上から夜色の幕＋金の帯が斜めに抜けていく
  let wipeTimer = 0, booted = false;
  function playWipe() {
    if (reduceMotion) return;
    const w = $("#wipe");
    w.classList.remove("run"); void w.offsetWidth; w.classList.add("run");
    clearTimeout(wipeTimer); wipeTimer = setTimeout(() => w.classList.remove("run"), 660);
  }
  /* ---------- 日付が変わったら画面を切り替える ----------
     開いたまま日本時間の0時をまたいだとき、翌日にアプリへ戻ってきたときに、昨日の札のまま残らないようにする */
  let dayShown = null, dayTimer = 0;   // いまの画面を描いた日付／次の0時のタイマー
  function checkDay() {
    if (!dayShown || todayKey() === dayShown) return false;
    if (currentScreen === "opening" || fanEl.classList.contains("picking")) return false;   // はじまりの画面・オープニング・めくる途中は邪魔しない
    route();
    toast("日付が変わったね。さぁ、新しい一枚を引こうか", 5000);
    return true;
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDay(); });
  addEventListener("pageshow", checkDay);
  addEventListener("focus", checkDay);

  function show(name) {
    rememberScroll();   // 離れる画面で読んでいた位置を控える
    dayShown = todayKey(); clearTimeout(dayTimer); dayTimer = setTimeout(checkDay, msToNextMidnightJST() + 800);
    const backY = enterEntry();   // 描く前に、この履歴の番号を決める（描画の中で祝福が開くと履歴を積むため）
    // 初回表示と、めくった直後（draw → result。札の余韻を切らない）はワイプしない
    if (booted && currentScreen !== name && !(currentScreen === "draw" && name === "result")) playWipe();
    booted = true;
    screens.forEach((s) => $(`#screen-${s}`).classList.toggle("hidden", s !== name));
    $("#bg-art").classList.toggle("hidden", name !== "result");
    if (currentScreen !== name) playSe("ui");
    currentScreen = name; setBgm(name);
    // 画面が切り替わったら開いているモーダルは閉じる
    overlays.length = 0;   // 「戻る」用に積んだ分は捨てる（ここでは履歴を触らない）
    dexModal.classList.add("hidden"); $("#share-modal").classList.add("hidden"); zoom.classList.add("hidden"); $("#cele").classList.add("hidden"); xferModal.classList.add("hidden");
    closeMv(false); closeReplay();
    if (voiceAudio && !voiceAudio.paused) { voiceAudio.pause(); duck(false); }   // 画面を移ったら読み上げは止める（BGMの音量も戻す）
    document.body.style.overflow = "";
    $('[data-nav="dex"]').classList.toggle("text-gold", name === "dex");
    document.documentElement.classList.toggle("no-pull", name === "draw");   // 引く画面では「下に引っ張って更新」を止める（なぞる途中の誤操作よけ）
    window.scrollTo({ top: 0, behavior: "instant" });
    clearInterval(countdownTimer);
    if (name === "entry") renderEntry();
    if (name === "draw") renderFan();
    if (name === "result") renderResult();
    if (name === "dex") renderDex();
    restoreScroll(backY);
  }

  /* ---------- 「戻る」で前の画面に戻ったら、読んでいた位置へ戻す ----------
     履歴の1件ごとに番号（history.state.id）を振り、離れるときのスクロール位置を控える。
     番号つきの履歴に来た＝「戻る／進む」なので控えた位置へ。番号なし＝新しく開いたので上から */
  try { history.scrollRestoration = "manual"; } catch {}
  const SCROLL_KEY = "vcm-tarot:scroll";
  const scrollMem = (() => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY)) || { n: 0, pos: {} }; } catch { return { n: 0, pos: {} }; } })();
  let entryId = null;   // いま表示している履歴の番号
  const saveScrollMem = () => { try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(scrollMem)); } catch {} };
  function rememberScroll() {
    if (entryId == null) return;
    scrollMem.pos[entryId] = Math.round(window.scrollY); saveScrollMem();
  }
  // 画面を描く前に呼ぶ: いまの履歴の番号を決め、戻すべき位置を返す（新しく開いた履歴は 0）
  function enterEntry() {
    const st = history.state || {};
    if (st.id != null) { entryId = st.id; return scrollMem.pos[entryId] || 0; }
    entryId = ++scrollMem.n; saveScrollMem(); try { history.replaceState({ ...st, id: entryId }, ""); } catch {}
    return 0;
  }
  // 画面を描いたあとに呼ぶ
  function restoreScroll(y) {
    if (y > 0) { const go = () => window.scrollTo({ top: y, behavior: "instant" }); go(); requestAnimationFrame(go); }
  }
  addEventListener("pagehide", rememberScroll);   // 再読み込みでも同じ位置から

  /* ---------- 「戻る」で、重ねた画面（詳細・拡大・MV・保存・祝福・めくり直し）を閉じる ----------
     開くときに履歴を1つ積み、「戻る」が来たら閉じるだけにする（前の画面までは戻らない）。
     ✕・背景・Esc で閉じたときは、積んだ1つを自分で戻して帳尻を合わせる */
  const overlays = [];   // 開いている順（拡大は図鑑の詳細の上に重なる）
  let ovSkip = 0;        // 自分で history.back() した回数（その popstate では何もしない）
  function ovOpened(el, close) {
    if (overlays.some((o) => o.el === el)) return;
    overlays.push({ el, close });
    try { history.pushState({ ov: overlays.length, id: entryId }, ""); } catch {}
  }
  function ovClosed(el) {
    const i = overlays.findIndex((o) => o.el === el);
    if (i < 0) return;   // 「戻る」や画面切替で閉じたときは、積んだ分がもう無い
    overlays.splice(i, 1);
    ovSkip++; history.back();
  }
  addEventListener("popstate", (e) => {
    if (ovSkip > 0) { ovSkip--; return; }
    const depth = (e.state && e.state.ov) || 0;
    while (overlays.length > depth) overlays.pop().close();
  });
  // 重ねた画面を開いたまま再読み込みした場合は、積んだ分を戻しておく
  if (history.state && history.state.ov) { ovSkip++; history.go(-history.state.ov); }
  function route() {
    const h = (location.hash || "#entry").slice(1);
    if (h.startsWith("x=")) {   // 引き継ぎリンク（#x=コード）。コードは URL に残さず、図鑑の上に読み込みの確認を開く（押すまで何も変えない）
      try { history.replaceState(history.state, "", location.pathname + location.search + "#dex"); } catch {}
      show("dex"); openXfer("import", h.slice(2)); return;
    }
    if (h === "draw" && hasDrawnToday()) { location.replace("#result"); return; }
    if (h === "result" && !hasDrawnToday()) { location.replace("#draw"); return; }
    show(screens.includes(h) ? h : "entry");
  }
  window.addEventListener("hashchange", route);

  /* ---------- ENTRY ---------- */
  /* ---------- 今夜の月（月齢の概算）と、入口の小さな札（月・連続日数・称号） ---------- */
  const SYNODIC = 29.530588853;   // 朔望月（日）
  // 平均朔望月からの概算（誤差は半日ほど）。その日の日本時間 21 時ごろの月。呼び名は月齢の目安
  function moonOf(key) {
    const jd = Date.parse(key + "T12:00:00Z") / 86400000 + 2440587.5;   // ユリウス日（UTC 12:00 = 日本時間 21:00）
    const age = (((jd - 2451550.1) % SYNODIC) + SYNODIC) % SYNODIC;      // 2000-01-06 の新月から数える
    const table = [[1, "新月"], [3.5, "三日月"], [6.4, "宵月"], [8.5, "上弦の月"], [11, "十日夜"], [13.3, "十三夜"], [15.3, "満月"], [16.3, "十六夜"], [17.3, "立待月"], [18.3, "居待月"], [19.3, "寝待月"], [21, "更待月"], [23.5, "下弦の月"], [28.8, "有明の月"]];
    const name = (table.find(([lim]) => age < lim) || [0, "新月"])[1];
    return { age, name, full: name === "満月" };
  }
  // 月の形（北半球の見え方: 満ちていく間は右側が光る）
  let moonUid = 0;
  function moonSvg(age) {
    const id = "mn" + (++moonUid), p = age / SYNODIC, waxing = p < .5, k = Math.cos(2 * Math.PI * p), R = 44;
    const rx = (Math.abs(k) * R).toFixed(2), limb = waxing ? 1 : 0, term = (k > 0) === waxing ? 0 : 1;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="${id}" cx="40%" cy="35%"><stop offset="0" stop-color="#FFFBEA"/><stop offset="1" stop-color="#E3C98A"/></radialGradient></defs>
      <circle cx="50" cy="50" r="${R}" fill="#18214a"/>
      <path d="M50 ${50 - R} A${R} ${R} 0 0 ${limb} 50 ${50 + R} A${rx} ${R} 0 0 ${term} 50 ${50 - R}Z" fill="url(#${id})"/>
      <circle cx="50" cy="50" r="${R}" fill="none" stroke="#D4AF6A" stroke-width="2" stroke-opacity=".7"/></svg>`;
  }
  function renderEntryStatus() {
    const box = $("#entry-status");
    const draws = load(LS.draws, {}), streak = streakOf(draws);
    const dexCount = Object.keys(load(LS.dex, {})).filter((k) => /^\d\d-[ur]$/.test(k)).length;
    const moon = moonOf(todayKey());
    document.body.classList.toggle("full-moon", moon.full);   // 満月の夜は入口の灯りが少し強くなる
    const chips = [`<span class="chip moon"><span class="ico">${moonSvg(moon.age)}</span>今夜の月 <b>${moon.name}</b><span class="sub">月齢 約${Math.round(moon.age)}</span></span>`];
    if (streak > 0) chips.push(`<a class="chip" href="#dex"><span class="ico spark">✦</span>連続 <b>${streak}</b> 日</a>`);
    if (dexCount > 0) { const ri = rankIndexOf(dexCount); chips.push(`<a class="chip" href="#dex"><span class="ico">${rankEmblemSvg(ri)}</span><b>${esc(ranks[ri].ja)}</b><span class="sub">${dexCount} / ${DEX_TOTAL}</span></a>`); }
    box.innerHTML = chips.join("");
  }

  function renderEntry() {
    $("#site-title").textContent = SITE.title;
    $("#site-title-en").textContent = SITE.titleEn;
    $("#site-subtitle").textContent = SITE.subtitle || "";
    const todays = hasDrawnToday() ? drawFor(todayKey()) : null;
    const navName = todays?.navigator;
    const nav = navName ? navigators.find((n) => n.name === navName) : null;
    // 挨拶の優先順: 代理案内役 → 誕生日 → 今日引いたあと → 2回目以降 → 初めて（ボイスは後ろの3つだけ）
    const bday = birthdays[todayKey().slice(5)];
    const isBday = Boolean(bday && (bday.name || bday.greeting)) && !nav;
    const firstVisit = Object.keys(load(LS.draws, {})).length === 0;
    const bdayText = isBday ? (bday.greeting || `……今日は、${bday.name}の誕生日です。\n一緒に、お祝いしていきませんか。`) : "";
    const gKey = todays ? "drawn" : firstVisit ? "first" : "return";
    const gText = { first: SITE.greeting, return: SITE.greetingReturn || SITE.greeting, drawn: SITE.greetingDrawn || SITE.greeting }[gKey];
    $("#greeting").textContent = nav?.greeting || bdayText || gText;
    const gVoice = !nav && !isBday && SITE.greetingVoice ? SITE.greetingVoice[gKey] : null;
    const gBtn = $("#greeting-voice");
    gBtn.classList.toggle("hidden", !gVoice);
    gBtn.dataset.src = gVoice || "";
    $("#greeting").classList.toggle("bday", isBday);
    $("#bday-tag").classList.toggle("hidden", !isBday);
    const bface = $("#bday-face"), bsrc = isBday && bday.name ? faceUrl(bday.name) : "";
    bface.classList.toggle("hidden", !bsrc);
    if (bsrc && bface.getAttribute("src") !== bsrc) bface.src = bsrc;
    if (isBday && !(() => { try { return sessionStorage.getItem("vcm-tarot:bday"); } catch { return "1"; } })()) {   // 祝いの粒子は1セッションに一度（オープニング中は次の機会に）
      setTimeout(() => {
        if (currentScreen !== "entry" || !$("#opening").classList.contains("hidden")) return;
        const r = $("#greeting").getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + r.height / 2, 90, 1.5);
        try { sessionStorage.setItem("vcm-tarot:bday", "1"); } catch {}
      }, 700);
    }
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
    renderEntryStatus();
    renderA2hs();
    requestAnimationFrame(fitMotes);
  }

  $("#greeting-voice").addEventListener("click", (e) => { if (e.currentTarget.dataset.src) playVoice(e.currentTarget.dataset.src); });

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
    let radius = window.innerWidth < 640 ? 320 : 460;
    const sx = window.innerWidth < 640 ? 70 : 110;   // シャッフルで抜く幅
    fan.innerHTML = Array.from({ length: n }, (_, i) => cardMarkup(null, { thumb: true })).join("");
    // いちばん外の札まで扇の枠の内側に収める（画面の端からなぞると、スマホ本体の「戻る」ジェスチャーとぶつかるため）
    const cw = fan.firstElementChild.offsetWidth, aMax = (n - 1) / 2 * spread * Math.PI / 180;
    if (cw && fan.clientWidth) {
      const half = (cw * Math.cos(aMax) + cw * 16 / 9 * Math.sin(aMax)) / 2;   // 傾いた札の横幅の半分
      radius = Math.min(radius, Math.max(120, (fan.clientWidth / 2 - 6 - half) / Math.sin(aMax)));
    }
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
  async function pickCard(el, charged = false) {
    const fan = $("#fan");
    if (!fan.classList.contains("ready") || fan.classList.contains("picking")) return;
    fan.classList.add("picking");
    el.classList.add("picked"); playSe("pick");
    $("#draw-lead").textContent = "……来た。";

    const key = todayKey();
    const draw = drawFor(key);
    const card = tarotData[draw.card];
    // 選んだ瞬間に記録する（めくる途中で「戻る」や再読み込みをしても、今日の札は失われない）
    recordDraw(key, draw);
    // 途中で画面を離れたら、演出の続きも結果への移動もやめる（以前は数秒後に結果画面へ飛ばしていた）
    const here = () => currentScreen === "draw" && el.isConnected;
    // 選んだ札の表面に本日の札を描き込む
    $(".face.front", el).innerHTML = `
      <div class="ph">
        <span class="num">${esc(card.numeral)}</span><span class="en">${esc(card.nameEn)}</span><span class="ja">${esc(card.nameJa)}</span>
      </div>
      <img src="${esc(card.image)}" alt="" decoding="async" onerror="this.style.opacity=0"><div class="holo"></div>`;

    await wait(600);            // 中央へ移動
    if (!here()) return;
    el.classList.add("flipped"); playSe("flip"); // 0.6s で裏返る
    await wait(reduceMotion ? 200 : 380);
    if (!here()) return;
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, charged ? 150 : 70, charged ? 1.7 : 1); playSe("reveal");   // めくれた瞬間に粒子（光を溜めていたら大きく）
    buzz(charged ? [20, 40, 70] : 18);
    await wait(reduceMotion ? 0 : 320);
    if (!here()) return;
    if (draw.reversed) {
      el.classList.add("rev"); playSe("reversed");
      const dim = $("#dim"); dim.classList.remove("flash"); void dim.offsetWidth; dim.classList.add("flash"); // 画面が一瞬沈む
      await wait(reduceMotion ? 200 : 750);
      if (!here()) return;
    }
    enableTilt(el);              // 光を見せてから結果へ
    await wait(900);
    if (!here()) return;
    location.replace("#result");   // 引く画面は履歴に残さない（結果で「戻る」を押したら入口へ）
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

  /* ---------- 引く儀式: なぞると札が浮き、長押しで光が溜まる（離すとめくれる。タップはこれまで通り） ---------- */
  const fanEl = $("#fan");
  const rit = { active: false, el: null, t0: 0, raf: 0, charged: false };
  const CHARGE_WAIT = 260, CHARGE_MS = 900;   // 押してから溜まり始めるまで／溜まりきるまで（ms）
  const fanReady = () => fanEl.classList.contains("ready") && !fanEl.classList.contains("picking");
  const cardAt = (e) => { const t = document.elementFromPoint(e.clientX, e.clientY); return t && fanEl.contains(t) ? t.closest(".tcard") : null; };
  function buzz(pattern) { try { navigator.vibrate?.(pattern); } catch { /* 非対応（iOS など） */ } }
  // 札の中心へ集まる光の粒（めくりの粒子と同じ canvas）
  function gather(x, y, R = 80) {
    if (reduceMotion) return;
    const a = Math.random() * Math.PI * 2, d = R * (.8 + Math.random() * .4);
    particles.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * d / 34, vy: -Math.sin(a) * d / 34, life: .75, size: 1 + Math.random() * 1.8, gold: Math.random() < .75 });
    if (!fxRaf) fxRaf = requestAnimationFrame(tickFx);
  }
  function ritClear() { if (rit.el) { rit.el.classList.remove("hot", "charged"); rit.el.style.removeProperty("--charge"); } }
  function ritFocus(el) {
    if (el === rit.el) return;
    ritClear();
    if (el && rit.el) buzz(8);   // なぞって札が替わるたびに、かすかな手応え
    rit.el = el; rit.t0 = performance.now(); rit.charged = false;
    if (el) el.classList.add("hot");
  }
  function ritTick(now) {
    rit.raf = 0;
    if (!rit.active) return;
    if (rit.el && !reduceMotion) {
      const p = Math.max(0, Math.min(1, (now - rit.t0 - CHARGE_WAIT) / CHARGE_MS));
      rit.el.style.setProperty("--charge", p.toFixed(3));
      if (p > 0 && p < 1 && Math.random() < .45 + p * .55) { const r = rit.el.getBoundingClientRect(); gather(r.left + r.width / 2, r.top + r.height / 2, 50 + r.width * .7); }
      if (p >= 1 && !rit.charged) { rit.charged = true; rit.el.classList.add("charged"); buzz(35); }
    }
    rit.raf = requestAnimationFrame(ritTick);
  }
  function ritEnd() {
    rit.active = false; cancelAnimationFrame(rit.raf); rit.raf = 0;
    ritClear(); rit.el = null; rit.charged = false;
  }
  fanEl.addEventListener("pointerdown", (e) => {
    if (!fanReady() || (e.pointerType === "mouse" && e.button !== 0)) return;
    rit.active = true; ritFocus(cardAt(e));
    if (!rit.raf) rit.raf = requestAnimationFrame(ritTick);
  });
  fanEl.addEventListener("pointermove", (e) => { if (rit.active) ritFocus(cardAt(e)); });
  fanEl.addEventListener("pointerup", (e) => {
    if (!rit.active) return;
    const el = cardAt(e), charged = rit.charged && el === rit.el;
    ritEnd();
    if (el) pickCard(el, charged);   // 扇の外で離したら選ばない
  });
  fanEl.addEventListener("pointercancel", ritEnd);   // 縦スクロールに切り替わったとき等
  fanEl.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") ritEnd(); });
  fanEl.addEventListener("contextmenu", (e) => e.preventDefault());   // 長押しメニューを出さない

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
  const needsTiltPermission = typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function"
    && window.matchMedia("(pointer: coarse)").matches;
  $("#tilt-btn").addEventListener("click", async () => {
    try { await DeviceOrientationEvent.requestPermission(); } catch { /* 拒否 */ }
    $("#tilt-btn").classList.add("hidden");
  });

  /* ---------- めくる瞬間をもう一度（結果画面。札は変わらず、演出だけ再生する） ---------- */
  const replayEl = $("#replay");
  let replayToken = 0;
  async function replayReveal() {
    if (checkDay()) return;
    const key = todayKey();
    if (!load(LS.draws, {})[key]) return;
    const draw = drawFor(key), card = tarotData[draw.card], token = ++replayToken, alive = () => token === replayToken;
    replayEl.innerHTML = `<div class="replay-card">${cardMarkup(card, { faceUp: false })}</div>`;
    replayEl.classList.remove("hidden"); ovOpened(replayEl, closeReplay);
    const tc = $(".tcard", replayEl);
    playSe("pick");
    await wait(650); if (!alive()) return;
    tc.classList.add("flipped"); playSe("flip");
    await wait(reduceMotion ? 200 : 380); if (!alive()) return;
    const r = tc.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, 120, 1.5); playSe("reveal"); buzz(18);
    await wait(reduceMotion ? 0 : 320); if (!alive()) return;
    if (draw.reversed) {
      tc.classList.add("rev"); playSe("reversed");
      const dim = $("#dim"); dim.classList.remove("flash"); void dim.offsetWidth; dim.classList.add("flash");
      await wait(reduceMotion ? 200 : 750); if (!alive()) return;
    }
    if (!reduceMotion) enableTilt(tc);
    await new Promise((res) => setTimeout(res, 2400));   // 余韻（タップすればすぐ閉じる）
    if (alive()) closeReplay();
  }
  function closeReplay() {
    if (replayEl.classList.contains("hidden")) return;
    replayToken++; replayEl.classList.add("hidden"); replayEl.innerHTML = ""; ovClosed(replayEl);
    if (!reduceMotion && currentScreen === "result") enableTilt($("#result-body .tcard"));   // 傾きの光を結果の札へ戻す
  }
  $("#btn-replay").addEventListener("click", replayReveal);
  replayEl.addEventListener("click", closeReplay);

  /* ---------- RESULT ---------- */
  function renderResult() {
    const key = todayKey();
    const draw = drawFor(key);
    const card = tarotData[draw.card];
    const nav = draw.navigator ? navigators.find((n) => n.name === draw.navigator) || { name: draw.navigator } : null;
    $("#result-date").textContent = key.replace(/-/g, ".") + (DEBUG && debugDate ? " (DEBUG)" : "");
    renderCardDetail($("#result-body"), draw.card, draw.reversed, { navigatorName: nav?.name, special: draw.special, tilt: !reduceMotion });
    // スマホ: 保存とシェアを札のすぐ下にも置く（本来のボタンは画面2枚ぶん下にあるため。押すと下のボタンと同じ動き）
    const col = $(".card-view", $("#result-body")).parentElement;
    col.classList.add("flex-col", "items-center", "gap-4");
    col.insertAdjacentHTML("beforeend", `
      <div class="quick-share md:hidden flex justify-center gap-2 w-full">
        <button type="button" data-go="btn-image" class="clip-tag flex-1 max-w-[9.5rem] min-h-[44px] border border-gold/60 text-gold font-jp font-bold text-xs tracking-widest px-4">保存</button>
        <button type="button" data-go="btn-share" class="clip-tag flex-1 max-w-[9.5rem] min-h-[44px] border border-white/40 text-white/85 font-jp font-bold text-xs tracking-widest px-4">Xでシェア</button>
      </div>`);
    col.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => {
      const main = $("#" + b.dataset.go);
      if (main.disabled) return;
      const label = b.textContent; b.disabled = true; b.textContent = "用意中…";
      const mo = new MutationObserver(() => { if (!main.disabled) { mo.disconnect(); b.disabled = false; b.textContent = label; } });
      mo.observe(main, { attributes: true, attributeFilter: ["disabled"] });
      main.click();
    }));
    $("#tilt-hint").classList.toggle("hidden", reduceMotion);
    $("#tilt-btn").classList.toggle("hidden", !needsTiltPermission || reduceMotion);
    renderLuck(card, key);
    renderWeek(key);
    const moon = moonOf(key);
    $("#result-moon").innerHTML = `<span class="ico">${moonSvg(moon.age)}</span>今夜の月 ── ${moon.name}`;
    if (newlyRegistered) { newlyRegistered = false; setTimeout(() => playSe("register"), 500); }
    warnStorage();

    // Xシェア（§6）
    // リンク先は向きごとのページ（-u 正位置 / -r 逆位置）。X のカードに、向きの合った絵が出る
    const shareUrl = `${SITE.url}share/${card.id}-${draw.reversed ? "r" : "u"}.html`;
    const side = draw.reversed ? card.reversed : card.upright;
    const text = [
      `${nav ? nav.name : "空夜"}が引いてくれた、今日の私の一枚は…`,
      `${card.numeral} ${card.nameEn}（${card.nameJa}）── ${card.group || card.characters.map((c) => c.name).join("・")}【${draw.reversed ? "逆位置" : "正位置"}】`,
      side.keywords?.length ? `「${side.keywords.join("・")}」` : "",
      SITE.hashtags.join(" "),
    ].filter(Boolean).join("\n");
    shareState.text = text; shareState.url = shareUrl;
    shareState.intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
    // 「Xでシェア」用の画像を、めくる演出が落ち着いたころに裏で作っておく（共有シートを使う端末だけ。理由は wideFor のコメント）
    clearTimeout(widePreTimer);
    widePreTimer = setTimeout(() => { if (currentScreen === "result" && key === todayKey() && shareViaSheet()) wideFor(card, draw.reversed, key); }, 3000);

    // カウントダウン
    const tick = () => {
      const ms = msToNextMidnightJST();
      const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
      $("#countdown").textContent = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      checkDay();   // 日付が変わっていたら引き直しへ
    };
    tick();
    countdownTimer = setInterval(tick, 15000);
  }

  /* ---------- 一週間の流れ（結果画面。直近7日の札を並べる） ---------- */
  function renderWeek(key) {
    const draws = load(LS.draws, {});
    $("#week").innerHTML = Array.from({ length: 7 }, (_, i) => {
      const k = shiftKey(key, i - 6), dr = draws[k], card = dr ? tarotData[dr.card] : null;
      const d = new Date(k + "T00:00:00Z"), lab = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`, today = k === key;
      if (!card) return `<div class="wk empty" aria-hidden="true"><span class="wk-card">·</span><span class="wk-d">${today ? "TODAY" : lab}</span></div>`;
      return `<button type="button" class="wk ${today ? "today" : ""}" data-id="${card.id}" data-rev="${dr.reversed ? 1 : 0}" aria-label="${lab} ${esc(card.nameJa)} ${dr.reversed ? "逆位置" : "正位置"}">
        <span class="wk-card ${dr.reversed ? "rev" : ""}" style="--c:${(card.gemColors || ["#D4AF6A"])[0]}"><img src="${esc(thumbOf(card.image))}" alt="" loading="lazy" decoding="async" onerror="this.style.opacity=0"></span>
        <span class="wk-d">${today ? "TODAY" : lab}</span>
      </button>`;
    }).join("");
    $("#week").querySelectorAll("button.wk").forEach((b) => b.addEventListener("click", () => openDexModal(b.dataset.id, b.dataset.rev === "1")));
  }

  /* ---------- 今日のラッキー（要石の色／今日の相棒）＋ 背景 ---------- */
  const portraitUrl = (name) => portalCharacters[name] ? SITE.portalUrl + portalCharacters[name].img : "";
  // 顔アップ（faces/{id}.webp・256px・透過）。無ければポータルの全身立ち絵にフォールバック
  const faceUrl = (name) => portalCharacters[name] ? "faces/" + portalCharacters[name].img.replace(/_normal\.webp$/, ".webp") : "";
  const charUrl = (name) => portalCharacters[name] ? `${SITE.portalUrl}#character-${portalCharacters[name].id}` : SITE.portalUrl;
  const partnerLabel = (card) => card.group ? `${card.group}（${card.characters.map((c) => c.name).join("・")}）` : card.characters.map((c) => c.name).join("・");
  function renderLuck(card, key) {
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
    // ラッキーナンバー／良い時間（端末の種＋日付。その日のうちは変わらない）
    const lucky = luckyOf(key || todayKey());
    $("#lucky-num").textContent = lucky.num;
    $("#lucky-time").textContent = lucky.hour;
    armAppraisal(card);
    renderSongs(card);
  }

  /* ---------- 要石の鑑定（石ごとのカットを SVG で描く。割り当ては tarot-data.js の gemCuts） ---------- */
  const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mixHex = (a, b, t) => { const A = hexRgb(a), B = hexRgb(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`; };
  const shadeHex = (c, l) => l >= 0 ? mixHex(c, "#ffffff", Math.min(.85, l)) : mixHex(c, "#05070f", Math.min(.8, -l));
  const svgPts = (a) => a.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ");
  const lcg = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  let gemUid = 0;
  // ブリリアント（上から見た面: テーブル＋スター＋ベゼル＋ガードル）
  function facetsRound() {
    const P = (r, d) => [50 + r * Math.cos(d * Math.PI / 180), 50 + r * Math.sin(d * Math.PI / 180)];
    const T = [...Array(8)].map((_, i) => P(19, i * 45 + 22.5)), M = [...Array(8)].map((_, i) => P(32, i * 45 + 45)), O = [...Array(16)].map((_, i) => P(46, i * 22.5 + 22.5));
    const f = [{ p: T, b: .24 }];
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, k = (i + 7) % 8;
      f.push({ p: [T[i], T[j], M[i]], b: .1 });
      f.push({ p: [T[i], M[k], O[2 * i], M[i]], b: 0 });
      f.push({ p: [M[i], O[2 * i], O[2 * i + 1]], b: -.07 });
      f.push({ p: [M[i], O[2 * i + 1], O[(2 * i + 2) % 16]], b: -.07 });
    }
    return { facets: f, outline: O };
  }
  // 角型（エメラルドカット: 角を落とした長方形の段々）
  function facetsStep() {
    const ring = (s) => { const W = 31 * s, H = 42 * s, C = 11 * s; return [[-W + C, -H], [W - C, -H], [W, -H + C], [W, H - C], [W - C, H], [-W + C, H], [-W, H - C], [-W, -H + C]].map(([x, y]) => [50 + x, 50 + y]); };
    const r = [ring(1), ring(.76), ring(.5)], f = [{ p: r[2], b: .22 }];
    for (let k = 0; k < 2; k++) for (let j = 0; j < 8; j++) f.push({ p: [r[k][j], r[k][(j + 1) % 8], r[k + 1][(j + 1) % 8], r[k + 1][j]], b: k ? .06 : -.06 });
    return { facets: f, outline: r[0] };
  }
  // 面ごとに「左上からの光」で明暗を付ける。animated=false は色変わり用の重ね（結晶化の演出なし）
  function facetedSvg(col, shape, seed, animated = true) {
    const rnd = lcg(seed * 9301 + 49297);
    return shape.facets.map((f, i) => {
      const cx = f.p.reduce((a, p) => a + p[0], 0) / f.p.length - 50, cy = f.p.reduce((a, p) => a + p[1], 0) / f.p.length - 50, d = Math.hypot(cx, cy) || 1;
      const l = (i ? (cx / d * -.707 + cy / d * -.707) * .34 : 0) + f.b + (rnd() - .5) * .22, delay = (.35 + rnd() * .75).toFixed(2);
      return `<polygon${animated ? ` class="f" style="animation-delay:${delay}s"` : ""} points="${svgPts(f.p)}" fill="${shadeHex(col, l)}" stroke="${shadeHex(col, .5)}" stroke-width=".35" stroke-opacity=".5"/>`;
    }).join("");
  }
  function gemSvg(col, cut, seed) {
    const id = "gem" + (++gemUid);
    const spark = `<path class="spark" d="M0-9 L2-2 L9 0 L2 2 L0 9 L-2 2 L-9 0 L-2-2Z" transform="translate(74 24)" fill="#fff"/>`;
    if (cut.kind === "cab") {
      let fx = "";
      if (cut.fx === "band") fx = `<g class="fx"><ellipse class="sway" cx="50" cy="50" rx="3.2" ry="40" fill="#fff" opacity=".8" filter="url(#${id}b)"/></g>`;
      if (cut.fx === "star") fx = `<g class="fx"><g class="sway" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".9" filter="url(#${id}s)">${[0, 60, 120].map((a) => `<line x1="12" y1="50" x2="88" y2="50" transform="rotate(${a} 50 50)"/>`).join("")}</g><circle cx="50" cy="50" r="3" fill="#fff" opacity=".9" filter="url(#${id}s)"/></g>`;
      if (cut.fx === "sheen") fx = `<g class="fx"><ellipse class="sway" cx="56" cy="56" rx="26" ry="15" fill="#BFD8FF" opacity=".55" filter="url(#${id}b)"/></g>`;
      if (cut.fx === "metal") fx = `<g class="fx" filter="url(#${id}b)"><path d="M14 44 Q50 22 86 40" stroke="#fff" stroke-width="5" fill="none" opacity=".45"/><path d="M20 66 Q50 54 82 64" stroke="#fff" stroke-width="2.5" fill="none" opacity=".25"/></g>`;
      if (cut.fx === "flecks") {
        const rnd = lcg(seed * 131 + 7), fc = cut.fc && cut.fc.length ? cut.fc : ["#ffffff"];
        fx = `<g class="fx">${[...Array(18)].map((_, i) => { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 34, x = 50 + r * Math.cos(a), y = 50 + r * Math.sin(a), z = 1.6 + rnd() * 3.2; return `<polygon class="twk" style="animation-delay:${(rnd() * 2.4).toFixed(2)}s" points="${svgPts([[x, y - z], [x + z * .8, y], [x, y + z], [x - z * .8, y]])}" fill="${fc[i % fc.length]}"/>`; }).join("")}</g>`;
      }
      return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>
        <radialGradient id="${id}g" cx="36%" cy="30%" r="75%"><stop offset="0" stop-color="${shadeHex(col, .5)}"/><stop offset=".45" stop-color="${col}"/><stop offset="1" stop-color="${shadeHex(col, -.55)}"/></radialGradient>
        <filter id="${id}b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter><filter id="${id}s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation=".7"/></filter>
        <clipPath id="${id}c"><circle cx="50" cy="50" r="43"/></clipPath></defs>
        <circle class="gem-outline" cx="50" cy="50" r="44.5"/>
        <g class="cab"><circle cx="50" cy="50" r="43.5" fill="url(#${id}g)" stroke="rgba(212,175,106,.8)" stroke-width="1"/>
        <g clip-path="url(#${id}c)">${fx}<ellipse cx="35" cy="28" rx="14" ry="7" transform="rotate(-32 35 28)" fill="#fff" opacity=".5" filter="url(#${id}b)"/></g></g>${spark}</svg>`;
    }
    const shape = cut.kind === "step" ? facetsStep() : facetsRound();
    let extra = "";
    if (cut.fx === "needles") { const rnd = lcg(seed * 77 + 5); extra = `<g class="fx" stroke="#F3D58A" stroke-width=".7" stroke-linecap="round" opacity=".85">${[...Array(9)].map(() => { const x = 18 + rnd() * 64, y = 18 + rnd() * 64, a = rnd() * 3.14, l = 10 + rnd() * 20; return `<line x1="${(x - l * Math.cos(a)).toFixed(1)}" y1="${(y - l * Math.sin(a)).toFixed(1)}" x2="${(x + l * Math.cos(a)).toFixed(1)}" y2="${(y + l * Math.sin(a)).toFixed(1)}"/>`; }).join("")}</g>`; }
    if (cut.fx === "shift" && cut.col2) extra = `<g class="shift">${facetedSvg(cut.col2, shape, seed, false)}</g>`;
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>
      <clipPath id="${id}c"><polygon points="${svgPts(shape.outline)}"/></clipPath>
      <linearGradient id="${id}w" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <polygon class="gem-outline" points="${svgPts(shape.outline)}"/>
      ${facetedSvg(col, shape, seed)}
      <g clip-path="url(#${id}c)">${extra}<rect class="sweep" x="30" y="-10" width="36" height="120" fill="url(#${id}w)" transform="skewX(-18)"/></g>${spark}</svg>`;
  }
  function renderGems(card) {
    const colors = card.gemColors && card.gemColors.length ? card.gemColors : ["#D4AF6A"];
    const cuts = (typeof gemCuts !== "undefined" && gemCuts[card.id]) || colors.map(() => ({ kind: "round" }));
    // 色変わりの石（アレキサンドライト）は1石で2色を使う
    const list = cuts.length === 1 && cuts[0].fx === "shift" ? [{ col: colors[0], cut: { ...cuts[0], col2: colors[1] } }] : cuts.map((c, i) => ({ col: colors[i] || colors[0], cut: c }));
    const box = $("#gems");
    box.className = "gems" + (list.length >= 3 ? " n3" : "");
    box.innerHTML = list.map((g, i) => `<div class="gem" style="--glow:${g.col}99">${i === 0 ? '<span class="appr-ring"></span>' : ""}${gemSvg(g.col, g.cut, (parseInt(card.id, 10) || 0) + i * 13 + 1)}</div>`).join("");
  }
  // 鑑定の演出は、枠が画面に入ったときに一度だけ始める
  let apprIO = null, apprToken = 0;
  function armAppraisal(card) {
    const tile = $("#gem-tile"), token = ++apprToken;
    tile.classList.remove("go"); $("#gems").className = "gems"; $("#gems").innerHTML = "";
    apprIO?.disconnect(); apprIO = null;
    const go = () => { if (token !== apprToken || tile.classList.contains("go")) return; apprIO?.disconnect(); renderGems(card); tile.classList.add("go"); };
    if (!("IntersectionObserver" in window)) { go(); return; }
    let seen = false;
    apprIO = new IntersectionObserver((es) => { seen = true; if (es.some((e) => e.isIntersecting)) go(); }, { threshold: .6 });
    apprIO.observe(tile);
    setTimeout(() => { if (!seen) go(); }, 3000);   // IO が一度も発火しない環境（ヘッドレス等）の保険
  }

  /* ---------- 相棒の一曲（キャラソンをサイト内で再生。曲は tarot-data.js の characterSongs） ---------- */
  const ytVideoId = (u) => (String(u).match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/) || [])[1] || "";
  function renderSongs(card) {
    const table = typeof characterSongs !== "undefined" ? characterSongs : {};
    const songs = card.characters.flatMap((c) => (table[c.name] || []).map((s) => ({ ...s, who: c.name })));
    $("#song-tile").classList.toggle("hidden", !songs.length);
    $("#buddy-tile").classList.toggle("sm:col-span-2", songs.length > 0);   // 曲があれば相棒と曲を半分ずつ
    $("#buddy-tile").classList.toggle("sm:col-span-4", songs.length === 0);
    $("#songs").innerHTML = songs.map((s, i) => {
      const vid = ytVideoId(s.url);
      return `<button type="button" class="song-row" data-i="${i}" aria-label="${esc(s.title)} を再生">
        <span class="song-thumb">${vid ? `<img src="https://i.ytimg.com/vi/${vid}/mqdefault.jpg" alt="" loading="lazy" decoding="async" onerror="this.style.opacity=0">` : ""}</span>
        <span class="min-w-0 flex-1"><span class="block font-jp font-bold text-sm leading-snug truncate">${esc(s.title)}</span><span class="block font-jp text-[11px] text-white/50 mt-0.5">Vo. ${esc(s.who.replace(/\s+/g, ""))}</span></span>
        <span class="font-en text-[11px] tracking-widest text-gold shrink-0 pr-1">▶ PLAY</span>
      </button>`;
    }).join("");
    $("#songs").querySelectorAll(".song-row").forEach((b) => b.addEventListener("click", () => { const s = songs[Number(b.dataset.i)]; openMv(s.url, s.title); }));
  }
  const mvModal = $("#mv-modal");
  let mvOpen = false;
  // iframe は毎回作り直して差し替える（src を書き換えるとブラウザの履歴が増え、「戻る」が1回ぶん空振りするため）
  function setMvFrame(src) {
    const old = $("#mv-frame"), f = old.cloneNode(false);
    if (src) f.src = src; else f.removeAttribute("src");
    old.replaceWith(f);
  }
  function openMv(url, title) {
    const vid = ytVideoId(url);
    if (!vid) { window.open(url, "_blank", "noopener"); return; }   // 動画IDが取れないURLは外部リンクへ
    $("#mv-title").textContent = title; $("#mv-ext").href = url;
    setMvFrame(`https://www.youtube-nocookie.com/embed/${vid}?autoplay=1&rel=0`);
    mvModal.classList.remove("hidden"); mvOpen = true; ovOpened(mvModal, closeMv);
    if (snd.bgm && !snd.muted) fadeTo(snd.bgm, 0, 300, () => { if (mvOpen) snd.bgm?.pause(); });   // MV中はBGMを止める
    modalOpened(mvModal, "#mv-close");
  }
  // restore=false は画面切替時（フォーカスを戻さない）
  function closeMv(restore = true) {
    if (!mvOpen) return;
    mvOpen = false; mvModal.classList.add("hidden"); setMvFrame(""); ovClosed(mvModal);
    if (snd.bgm && !snd.muted && snd.unlocked) { snd.bgm.play().catch(() => {}); fadeTo(snd.bgm, snd.ducked ? AUDIO.bgmVolume * .3 : AUDIO.bgmVolume, 500); }
    if (restore) modalClosed();
  }
  $("#mv-close").addEventListener("click", () => closeMv());
  mvModal.addEventListener("click", (e) => { if (e.target === mvModal) closeMv(); });

  /* ---------- 保存・シェア用画像の部品（宝石・顔・ラッキーナンバー。2026-12-01 に画面と同じ内容へ） ---------- */
  // ラッキーナンバー／良い時間（端末の種＋日付。その日のうちは変わらない）。画面と画像で同じ値を使う
  function luckyOf(key) { const r = rng(getSeed() + "|luck|" + key); return { num: 1 + Math.floor(r() * 9), hour: Math.floor(r() * 24) }; }
  // 札の石の並び（色変わりの石は1石で2色）
  function gemList(card) {
    const colors = card.gemColors && card.gemColors.length ? card.gemColors : ["#D4AF6A"];
    const cuts = (typeof gemCuts !== "undefined" && gemCuts[card.id]) || colors.map(() => ({ kind: "round" }));
    return cuts.length === 1 && cuts[0].fx === "shift" ? [{ col: colors[0], cut: { ...cuts[0], col2: colors[1] } }] : cuts.map((c, i) => ({ col: colors[i] || colors[0], cut: c }));
  }
  // 画像用の静止した宝石（画面用の SVG から、動きの部品を外して単体で描けるようにする。色変わりは左右で2色）
  function gemStillSvg(col, cut, seed) {
    const hid = "gh" + (++gemUid);
    return gemSvg(col, cut, seed)
      .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
      .replace("<defs>", `<defs><clipPath id="${hid}"><rect x="50" y="0" width="50" height="100"/></clipPath>`)
      .replace(/class="gem-outline"/g, 'fill="none" stroke="#D4AF6A" stroke-width="1.2"')
      .replace(/<rect class="sweep"[^>]*\/>/, "")
      .replace(/<path class="spark"[^>]*\/>/, "")
      .replace('<g class="shift">', `<g clip-path="url(#${hid})">`);
  }
  const gemImages = (card) => Promise.all(gemList(card).map((x, i) => loadImg(svgDataUrl(gemStillSvg(x.col, x.cut, (parseInt(card.id, 10) || 0) + i * 13 + 1)))));
  const faceImages = (card) => Promise.all(card.characters.map((c) => loadImg(faceUrl(c.name))));
  // 宝石を左から少し重ねて描く。戻り値は使った幅
  function drawGems(g, imgs, list, x, cy, size) {
    const step = size * .72;
    imgs.forEach((im, i) => {
      const gx = x + i * step, col = list[i].col;
      g.save(); g.shadowColor = col; g.shadowBlur = size * .3;
      if (im) g.drawImage(im, gx, cy - size / 2, size, size);
      else { g.fillStyle = col; g.beginPath(); g.arc(gx + size / 2, cy, size * .44, 0, 7); g.fill(); }
      g.restore();
    });
    return size + (imgs.length - 1) * step;
  }
  // 相棒の顔を丸く、少し重ねて描く（全員ぶん）。戻り値は使った幅
  function drawFaces(g, imgs, x, cy, r) {
    const step = r * 1.45;
    imgs.forEach((im, i) => {
      const fx = x + r + i * step;
      g.fillStyle = "#111A3A"; g.beginPath(); g.arc(fx, cy, r, 0, 7); g.fill();
      if (im) { try { g.save(); g.beginPath(); g.arc(fx, cy, r, 0, 7); g.clip(); g.drawImage(im, fx - r, cy - r, r * 2, r * 2); g.restore(); } catch { g.restore(); } }
      g.strokeStyle = "#D4AF6A"; g.lineWidth = Math.max(2, r * .06); g.beginPath(); g.arc(fx, cy, r, 0, 7); g.stroke();
    });
    return r * 2 + (imgs.length - 1) * step;
  }
  function fitText(g, text, x, y, maxW, size, min = 13) { for (let sz = size; sz >= min; sz -= 1) { g.font = `700 ${sz}px 'Noto Sans JP'`; if (g.measureText(text).width <= maxW) break; } g.fillText(text, x, y); }
  // 小さな見出し＋本文。1行では小さくなりすぎる「◯◯（△△）」は、かっこの中を2行目に回す。k=行間の倍率（縦長 1、横長 .75）
  function drawLabeled(g, label, text, x, cy, maxW, size, k) {
    const m = text.match(/^(.+?)（(.+)）$/);
    g.font = `700 ${size}px 'Noto Sans JP'`;
    const two = Boolean(m) && g.measureText(text).width > maxW * 1.25;
    g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.55)"; g.font = `500 ${Math.round(12 * k + 6)}px Oswald`; g.fillText(label, x, cy - (two ? 22 : 12) * k);
    g.fillStyle = "#fff";
    if (!two) { fitText(g, text, x, cy + 24 * k, maxW, size, 13); return; }
    fitText(g, m[1], x, cy + 9 * k, maxW, Math.round(size * .9), 13);
    g.fillStyle = "rgba(255,255,255,.82)"; fitText(g, m[2], x, cy + 37 * k, maxW, Math.round(size * .74), 11);
  }
  // 「LUCKY NUMBER 6」「LUCKY TIME 20 時ごろ」の2列
  function drawLuckyNums(g, lucky, x, cy, s) {   // s=倍率（縦長 1、横長 .72）
    [["LUCKY NUMBER", String(lucky.num), ""], ["LUCKY TIME", String(lucky.hour), "時ごろ"]].forEach(([lab, val, unit], i) => {
      const cx = x + i * 128 * s;
      g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.55)"; g.font = `500 ${Math.round(15 * s + 2)}px Oswald`; g.fillText(lab, cx, cy - 14 * s);
      g.fillStyle = "#D4AF6A"; g.font = `700 ${Math.round(42 * s)}px Cinzel`; g.fillText(val, cx, cy + 30 * s);
      if (unit) { const w = g.measureText(val).width; g.fillStyle = "rgba(255,255,255,.7)"; g.font = `500 ${Math.round(16 * s + 2)}px 'Noto Sans JP'`; g.fillText(unit, cx + w + 6 * s, cy + 28 * s); }
    });
  }

  /* ---------- 結果カード画像（1080×1920・保存／共有用） ---------- */
  const loadImg = (src, cors) => new Promise((res) => {
    if (!src) return res(null);
    const im = new Image(); if (cors) im.crossOrigin = "anonymous";
    im.onload = () => res(im); im.onerror = () => res(null); im.src = src;
  });
  // ぼかした絵を作る（背景に薄く敷く用）。canvas の filter は iPhone のブラウザで効かず、
  // 端末によって見た目が変わるので使わない。半分ずつ縮めて小さな絵にし、少し戻してから
  // 描くときに引き伸ばすと、どのブラウザでも同じようにぼける。shrink が大きいほど強くぼける
  function softArt(img, shrink) {
    let src = img, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const full = w, tw = Math.max(1, Math.round(w / shrink)), th = Math.max(1, Math.round(h / shrink));
    const step = (nw, nh) => {
      const c = document.createElement("canvas"); c.width = nw; c.height = nh;
      const x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
      x.drawImage(src, 0, 0, nw, nh); src = c; w = nw; h = nh;
    };
    while (w / 2 >= tw) step(Math.round(w / 2), Math.round(h / 2));   // 一気に縮めると粗くなるので半分ずつ
    if (w !== tw) step(tw, th);
    while (w * 2 <= full / 3) step(w * 2, h * 2);                    // 一気に伸ばすと格子の模様が出るので2倍ずつ（元の1/3くらいまで）
    return src;
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  async function buildResultImage(card, reversed, dateKey) {
    const side = reversed ? card.reversed : card.upright, colors = card.gemColors || ["#D4AF6A"];
    try { await Promise.all([document.fonts.load("700 60px Cinzel"), document.fonts.load("900 40px 'Noto Sans JP'"), document.fonts.load("600 30px Oswald")]); } catch {}
    const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const bgGrad = g.createLinearGradient(0, 0, 0, H); bgGrad.addColorStop(0, "#111A3A"); bgGrad.addColorStop(.55, "#0B1026"); bgGrad.addColorStop(1, "#060913");
    g.fillStyle = bgGrad; g.fillRect(0, 0, W, H);
    const art = await loadImg(card.image);
    if (art) { g.save(); g.globalAlpha = .35; g.imageSmoothingQuality = "high"; g.drawImage(softArt(art, 13), -100, -100, W + 200, H + 200); g.restore(); g.fillStyle = "rgba(6,9,19,.55)"; g.fillRect(0, 0, W, H); }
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
    // ラッキー（宝石・ナンバー・時間）と相棒（全員の顔）。画面の TODAY'S LUCK と同じ内容
    const [gImgs, fImgs] = await Promise.all([gemImages(card), faceImages(card)]);
    const gl = gemList(card), lucky = luckyOf(dateKey);
    const tx0 = 84, tw = W - 168, th = 104, ty = y + 300;
    const tile = (yy) => { g.fillStyle = "rgba(11,16,38,.6)"; g.fillRect(tx0, yy, tw, th); g.strokeStyle = "rgba(212,175,106,.4)"; g.lineWidth = 1.5; g.strokeRect(tx0, yy, tw, th); };
    g.textAlign = "left";
    // 1段目: ラッキーカラー ＋ ナンバー／時間
    tile(ty);
    const cyA = ty + th / 2, numX = tx0 + tw - 262;
    const gw = drawGems(g, gImgs, gl, tx0 + 20, cyA, gl.length >= 3 ? 62 : 76), gx = tx0 + 20 + gw + 18;
    drawLabeled(g, "LUCKY COLOR", card.gem, gx, cyA, numX - 22 - gx, 28, 1);
    g.strokeStyle = "rgba(212,175,106,.3)"; g.lineWidth = 1; g.beginPath(); g.moveTo(numX - 12, ty + 18); g.lineTo(numX - 12, ty + th - 18); g.stroke();
    drawLuckyNums(g, lucky, numX + 8, cyA, 1);
    // 2段目: 今日の相棒（全員）
    const ty2 = ty + th + 12, cyB = ty2 + th / 2;
    tile(ty2);
    const fw = drawFaces(g, fImgs, tx0 + 20, cyB, 38), fx = tx0 + 20 + fw + 18;
    drawLabeled(g, "TODAY'S PARTNER", partnerLabel(card), fx, cyB, tx0 + tw - 18 - fx, 28, 1);
    g.textAlign = "center"; g.fillStyle = "#87CEEB"; g.font = "600 26px Oswald"; g.fillText("VOICE CONNECT MEMORIAL", W / 2, H - 94);
    g.fillStyle = "rgba(255,255,255,.5)"; g.font = "400 22px 'Noto Sans JP'"; g.fillText(`${SITE.hashtags.join("  ")}   ${SITE.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}`, W / 2, H - 58);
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
    if (art) { g.save(); g.globalAlpha = .32; g.imageSmoothingQuality = "high"; g.drawImage(softArt(art, 13), -200, -500, W + 400, (W + 400) * 16 / 9); g.restore(); g.fillStyle = "rgba(6,9,19,.5)"; g.fillRect(0, 0, W, H); }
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
    // ラッキー（宝石・ナンバー・時間）と相棒（全員の顔）
    const [gImgs, fImgs] = await Promise.all([gemImages(card), faceImages(card)]);
    const gl = gemList(card), lucky = luckyOf(dateKey), cyA = 452, cyB = 538, numX = tx + 470;
    g.textAlign = "left";
    const gw = drawGems(g, gImgs, gl, tx, cyA, gl.length >= 3 ? 46 : 56), gx = tx + gw + 14;
    drawLabeled(g, "LUCKY COLOR", card.gem, gx, cyA, numX - 20 - gx, 23, .75);
    drawLuckyNums(g, lucky, numX, cyA, .72);
    const fw = drawFaces(g, fImgs, tx, cyB, 30), fx = tx + fw + 14;
    drawLabeled(g, "TODAY'S PARTNER", partnerLabel(card), fx, cyB, W - 60 - fx, 23, .75);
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
  const canShareFiles = () => !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob()], "x.png", { type: "image/png" })] }));
  // スマホ・タブレットかどうか。PC（Windows など）にも共有シートはあるが、そこに X は出てこない。
  // だから共有シートを使うのはスマホだけにして、PC は「画像をコピーして投稿画面を開く」ほうへ回す
  const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || !!(navigator.userAgentData && navigator.userAgentData.mobile);
  // 「画像を共有できるか」の事前判定（canShare）が「できない」と答えても、共有そのもの（share）があれば、まず試す。
  // 作者の Android の Chrome で、共有シートが出ずに投稿画面が直接開いた（＝事前判定が外れた疑い）ため
  const shareViaSheet = () => isPhone() && (canShareFiles() || typeof navigator.share === "function");
  /* 「Xでシェア」用の横長画像は、前もって作っておく。
     iPhone は、タップしてから時間が空くと共有シート（navigator.share）を開かせてくれない。
     画像を作ってから開くと間に合わず、代わりの window.open も同じ理由で止められて「押しても何も起きない」になる。
     できていれば、タップした瞬間にそのまま開く */
  let lastShareError = "";   // ?debug=1 の表示用
  let widePre = null, widePreTimer = 0;   // widePre = { id, blob, promise }
  function wideFor(card, reversed, key) {
    const id = `${key}/${card.id}/${reversed ? "r" : "u"}`;
    if (widePre && widePre.id === id) return widePre;
    const o = widePre = { id, blob: null, promise: null };
    o.promise = buildWideImage(card, reversed, key).then((b) => (o.blob = b));
    o.promise.catch(() => { if (widePre === o) widePre = null; });   // 失敗したら次のタップで作り直す
    return o;
  }
  // 共有シートを開けなかったとき: 保存・共有の画面を出す。そこの「共有…」は画像ができているので、押した瞬間に開ける
  async function shareFallback() {
    await openResultShare("wide");
    toast("画像の用意ができたよ。「共有…」を押して、X を選んでね", 7000);
  }
  $("#btn-share").addEventListener("click", async () => {
    const btn = $("#btn-share");
    if (btn.disabled || checkDay()) return;
    const key = todayKey(), draw = drawFor(key), card = tarotData[draw.card];
    const fullText = `${shareState.text}\n${shareState.url}`;
    const viaSheet = shareViaSheet();
    btn.disabled = true; const label = btn.textContent; btn.textContent = "画像を用意中…";
    try {
      if (viaSheet) {
        // スマホ: 共有シートから X を選ぶと画像＋本文が入る
        const pre = wideFor(card, draw.reversed, key);
        const send = (blob) => navigator.share({ files: [new File([blob], `kuya-tarot_${key}.png`, { type: "image/png" })], text: fullText });
        try { await send(pre.blob || await pre.promise); return; }   // できていれば、ここまで待ちなし＝タップの中で開く
        catch (e) {
          lastShareError = e ? `${e.name}: ${e.message}` : "不明";
          if (e && e.name === "AbortError") return;                    // 自分で閉じた
          if (canShareFiles()) { await shareFallback(); return; }      // 画像は送れるはず → 保存・共有の画面から
          // 画像の共有に対応していなかった → 下の「本文とリンクだけ」へ
        }
      }
      if (isPhone()) {
        // スマホだが、画像を共有できないブラウザ（アプリ内ブラウザなど）: 本文とリンクだけで投稿画面を開く。
        // 「Ctrl+V で貼る」という PC 向けの案内は出さない
        const w = window.open(shareState.intent, "_blank", "noopener");
        toast(`このブラウザだと、画像を一緒に送れないみたいだ。画像を付けたいときは「結果カードを保存」を使ってね${w ? "" : `<br><a class="text-accent underline" href="${esc(shareState.intent)}" target="_blank" rel="noopener">投稿画面を開く ↗</a>`}`, 9000);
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
  // 結果カードの保存・共有の画面を開く（kind＝最初に見せるほう: "tall" 縦長 / "wide" 横長）
  async function openResultShare(kind) {
    const key = todayKey(), draw = drawFor(key);
    [shareBlob, shareWideBlob] = await Promise.all([buildResultImage(tarotData[draw.card], draw.reversed, key), buildWideImage(tarotData[draw.card], draw.reversed, key)]);
    if (shareBlobUrl) URL.revokeObjectURL(shareBlobUrl);
    if (shareWideUrl) URL.revokeObjectURL(shareWideUrl);
    shareBlobUrl = URL.createObjectURL(shareBlob); shareWideUrl = URL.createObjectURL(shareWideBlob);
    setShareMode("result");
    showShareKind(kind);
    $("#share-modal").classList.remove("hidden");
    modalOpened($("#share-modal"), "#share-close"); ovOpened($("#share-modal"), closeShare);
  }
  $("#btn-image").addEventListener("click", async () => {
    const btn = $("#btn-image");
    if (btn.disabled || checkDay()) return;
    btn.disabled = true; btn.textContent = "生成中…";
    try { await openResultShare("tall"); }
    finally { btn.disabled = false; btn.textContent = "結果カードを保存"; }
  });
  $("#share-native").addEventListener("click", () => {
    if (shareMode === "chart") {
      if (chartBlob) navigator.share({ files: [new File([chartBlob], chartShare.name, { type: "image/png" })], text: `${chartShare.text}\n${chartShare.url}` }).catch(() => {});
      return;
    }
    const blob = shareKind === "wide" ? shareWideBlob : shareBlob;
    if (!blob) return;
    navigator.share({ files: [new File([blob], `kuya-tarot_${todayKey()}.png`, { type: "image/png" })], text: `${shareState.text}\n${shareState.url}` }).catch(() => {});
  });

  /* ---------- 星図のシェア画像（1200×1200）。保存・共有の画面は結果カードと共用 ---------- */
  // 共有モーダルの表示を「結果カード」と「星図」で切り替える
  let shareMode = "result", chartBlob = null, chartUrl = null, chartShare = { text: "", url: "", intent: "", name: "" };
  function setShareMode(mode) {
    shareMode = mode;
    const chart = mode === "chart";
    $("#share-kinds").classList.toggle("hidden", chart);
    $("#share-x").classList.toggle("hidden", !chart);
    $("#share-label").textContent = chart ? "STAR CHART" : "RESULT CARD";
    $("#share-img").alt = chart ? "星図の画像" : "結果カード";
    $("#share-hint").textContent = chart ? "長押しでも保存できます。" : "長押しでも保存できます。Xには保存した画像を添付して投稿してください。";
  }
  async function buildChartImage(Y, M) {
    const all = load(LS.draws, {}), mk = `${Y}-${String(M).padStart(2, "0")}`;
    const dow = new Date(Date.UTC(Y, M - 1, 1)).getUTCDay(), nd = new Date(Date.UTC(Y, M, 0)).getUTCDate();
    const draws = {}; let count = 0;
    for (let d = 1; d <= nd; d++) { const dr = all[`${mk}-${String(d).padStart(2, "0")}`]; if (dr && tarotData[dr.card]) { draws[d] = dr; count++; } }
    if (!count) return null;
    // 記録: 今月は現在の連続日数、過去の月はその月の最長連続
    let best = 0, run = 0; for (let d = 1; d <= nd; d++) { run = draws[d] ? run + 1 : 0; best = Math.max(best, run); }
    const streak = mk === todayKey().slice(0, 7) ? Math.max(streakOf(all), 0) : best;
    const dexCount = Object.keys(load(LS.dex, {})).length;
    let rank = ranks[0]; ranks.forEach((r) => { if (dexCount >= r.min) rank = r; });
    const cnt = {}; let top = null; Object.values(draws).forEach((dr) => { cnt[dr.card] = (cnt[dr.card] || 0) + 1; if (top === null || cnt[dr.card] > cnt[top]) top = dr.card; });
    const most = tarotData[top];
    const emb = await loadImg(svgDataUrl(rankEmblemSvg(ranks.indexOf(rank))));

    try { await Promise.all([document.fonts.load("700 60px Cinzel"), document.fonts.load("900 40px 'Noto Sans JP'"), document.fonts.load("600 30px Oswald")]); } catch {}
    const W = 1200, H = 1200, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#111A3A"); bg.addColorStop(.55, "#0B1026"); bg.addColorStop(1, "#060913"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const rg = g.createRadialGradient(W / 2, 560, 0, W / 2, 560, 700); rg.addColorStop(0, "rgba(135,206,235,.14)"); rg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    const rnd = lcg(23);
    for (let i = 0; i < 220; i++) { g.globalAlpha = .2 + rnd() * .6; g.fillStyle = "#fff"; g.beginPath(); g.arc(rnd() * W, rnd() * H, .5 + rnd() * 1.5, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = "#D4AF6A"; g.lineWidth = 2; g.strokeRect(24, 24, W - 48, H - 48);
    // 見出し
    const L = 72, R = W - 72;
    g.textAlign = "left"; g.fillStyle = "#D4AF6A"; g.font = "700 26px 'Noto Sans JP'"; g.fillText(SITE.title, L, 98);
    if (SITE.subtitle) { const tw = g.measureText(SITE.title).width; g.fillStyle = "rgba(255,255,255,.65)"; g.font = "500 17px 'Noto Sans JP'"; g.fillText(SITE.subtitle, L + tw + 14, 98); }
    g.textAlign = "right"; g.fillStyle = "#87CEEB"; g.font = "500 20px Oswald"; g.fillText("S T A R   C H A R T", R, 98);
    g.strokeStyle = "rgba(212,175,106,.45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(L, 118); g.lineTo(R, 118); g.stroke();
    g.textAlign = "left"; g.fillStyle = "#fff"; g.font = "700 84px Cinzel"; g.fillText(`${Y}.${String(M).padStart(2, "0")}`, L, 208);
    g.textAlign = "right"; g.font = "900 34px 'Noto Sans JP'"; g.fillText(`${M}月の星図`, R, 190);
    g.fillStyle = "rgba(255,255,255,.5)"; g.font = "400 17px 'Noto Sans JP'"; g.fillText("引いた日が、線で繋がる。", R, 220);
    // 暦
    const rows = Math.ceil((dow + nd) / 7), gx = L, cw = (R - L) / 7, gy = 284, chh = 716 / rows;
    g.textAlign = "center"; g.fillStyle = "rgba(255,255,255,.4)"; g.font = "500 16px Oswald"; ["S", "M", "T", "W", "T", "F", "S"].forEach((w, i) => g.fillText(w, gx + cw * i + cw / 2, gy - 14));
    const pos = (d) => { const k = dow + d - 1; return { x: gx + (k % 7) * cw, y: gy + Math.floor(k / 7) * chh }; };
    for (let d = 1; d <= nd; d++) { const p = pos(d); g.fillStyle = draws[d] ? "rgba(17,26,58,.75)" : "rgba(6,9,19,.4)"; g.fillRect(p.x + 3, p.y + 3, cw - 6, chh - 6); g.strokeStyle = draws[d] ? "rgba(212,175,106,.45)" : "rgba(255,255,255,.08)"; g.lineWidth = 1; g.strokeRect(p.x + 3, p.y + 3, cw - 6, chh - 6); }
    // 連続した日を線で繋ぐ（札の下に描く。画面の星図と同じ規則）
    g.save(); g.strokeStyle = "rgba(212,175,106,.9)"; g.lineWidth = 2.5; g.shadowColor = "#D4AF6A"; g.shadowBlur = 14; g.setLineDash([3, 7]); g.lineCap = "round";
    for (let d = 2; d <= nd; d++) if (draws[d] && draws[d - 1]) { const a = pos(d - 1), b = pos(d); g.beginPath(); g.moveTo(a.x + cw / 2, a.y + chh / 2); g.lineTo(b.x + cw / 2, b.y + chh / 2); g.stroke(); }
    g.restore();
    // 札（サムネ。逆位置は逆さ・水色の枠）
    const th = Math.min(chh - 22, 132), twd = th * 9 / 16, imgs = {};
    await Promise.all([...new Set(Object.values(draws).map((x) => x.card))].map(async (k) => { imgs[k] = await loadImg(thumbOf(tarotData[k].image)); }));
    for (let d = 1; d <= nd; d++) {
      const p = pos(d), dr = draws[d];
      g.textAlign = "left"; g.fillStyle = dr ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.3)"; g.font = "500 15px Oswald"; g.fillText(String(d), p.x + 11, p.y + 23);
      if (!dr) { g.fillStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.arc(p.x + cw / 2, p.y + chh / 2, 2, 0, 7); g.fill(); continue; }
      const card = tarotData[dr.card], col = (card.gemColors || ["#D4AF6A"])[0], x = p.x + cw / 2 - twd / 2 + 8, y = p.y + (chh - th) / 2;
      g.save(); g.shadowColor = col; g.shadowBlur = 22; g.fillStyle = "rgba(212,175,106,.5)"; roundRect(g, x, y, twd, th, 5); g.fill(); g.restore();
      g.save(); roundRect(g, x, y, twd, th, 5); g.clip();
      if (dr.reversed) { g.translate(x + twd / 2, y + th / 2); g.rotate(Math.PI); g.translate(-(x + twd / 2), -(y + th / 2)); }
      if (imgs[dr.card]) g.drawImage(imgs[dr.card], x, y, twd, th);
      else { g.fillStyle = "#111A3A"; g.fillRect(x, y, twd, th); g.textAlign = "center"; g.fillStyle = "#D4AF6A"; g.font = "700 22px Cinzel"; g.fillText(card.numeral, x + twd / 2, y + th / 2 + 8); }
      g.restore(); g.strokeStyle = dr.reversed ? "#87CEEB" : "rgba(212,175,106,.9)"; g.lineWidth = 1.5; roundRect(g, x, y, twd, th, 5); g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(p.x + 16, p.y + chh - 16, 4.5, 0, 7); g.fill();
    }
    // 下段: 記録
    const sy = 1070; g.strokeStyle = "rgba(212,175,106,.45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(L, 1022); g.lineTo(R, 1022); g.stroke();
    const cols = [["THIS MONTH", String(count), "日", L, 170], ["STREAK", String(streak), "日", L + 190, 170], ["TITLE", rank.ja, "", L + 380, 240], ["MOST MET", `${most.numeral} ${most.nameJa}`, "", L + 640, R - L - 640]];
    cols.forEach(([lab, val, unit, x, maxW]) => {
      g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.5)"; g.font = "500 14px Oswald"; g.fillText(lab.split("").join(" "), x, sy - 18);
      const num = /^\d+$/.test(val);
      if (num) { g.fillStyle = "#D4AF6A"; g.font = "700 46px Cinzel"; g.fillText(val, x, sy + 30); const w = g.measureText(val).width; g.fillStyle = "rgba(255,255,255,.7)"; g.font = "500 18px 'Noto Sans JP'"; g.fillText(unit, x + w + 8, sy + 28); }
      else {
        const ox = lab === "TITLE" && emb ? 56 : 0;   // 称号は紋章つき
        if (ox) g.drawImage(emb, x, sy - 16, 48, 48);
        g.fillStyle = "#fff"; for (let sz = 28; sz >= 16; sz -= 2) { g.font = `700 ${sz}px 'Noto Sans JP'`; if (g.measureText(val).width <= maxW - ox) break; } g.fillText(val, x + ox, sy + 24);
      }
    });
    g.textAlign = "left"; g.fillStyle = "#87CEEB"; g.font = "600 17px Oswald"; g.fillText("VOICE CONNECT MEMORIAL", L, H - 52);
    g.textAlign = "right"; g.fillStyle = "rgba(255,255,255,.45)"; g.font = "400 15px 'Noto Sans JP'"; g.fillText(`${SITE.hashtags.join("  ")}   ${SITE.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}`, R, H - 52);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    return { blob, count };
  }
  $("#btn-chart").addEventListener("click", async () => {
    const btn = $("#btn-chart");
    if (btn.disabled) return;
    const [Y, M] = calMonth.split("-").map(Number), label = btn.textContent;
    btn.disabled = true; btn.textContent = "生成中…";
    try {
      const res = await buildChartImage(Y, M);
      if (!res || !res.blob) { toast("この月は、まだ星がありません。今日の一枚から繋いでいきましょう。", 5000); return; }
      chartBlob = res.blob;
      if (chartUrl) URL.revokeObjectURL(chartUrl);
      chartUrl = URL.createObjectURL(chartBlob);
      const text = `${M}月の星図 ── ${res.count}日ぶんの星を繋ぎました。\n${SITE.hashtags.join(" ")}`;
      chartShare = { text, url: SITE.url, intent: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(SITE.url)}`, name: `kuya-tarot_starchart_${calMonth}.png` };
      setShareMode("chart");
      $("#share-img").src = chartUrl; $("#share-dl").href = chartUrl; $("#share-dl").download = chartShare.name;
      const file = new File([chartBlob], chartShare.name, { type: "image/png" });
      $("#share-native").classList.toggle("hidden", !(navigator.canShare && navigator.canShare({ files: [file] })));
      $("#share-modal").classList.remove("hidden");
      modalOpened($("#share-modal"), "#share-close"); ovOpened($("#share-modal"), closeShare);
    } finally { btn.disabled = false; btn.textContent = label; }
  });
  // 星図を X へ（結果カードの「Xでシェア」と同じ流れ: スマホ＝共有シート／PC＝画像をコピーして投稿画面へ）
  $("#share-x").addEventListener("click", async () => {
    if (!chartBlob) return;
    const file = new File([chartBlob], chartShare.name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: `${chartShare.text}\n${chartShare.url}` }); }
      catch (e) { if (e && e.name !== "AbortError") window.open(chartShare.intent, "_blank", "noopener"); }
      return;
    }
    if (navigator.clipboard && window.ClipboardItem && isSecureContext) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": chartBlob })]);
        const w = window.open(chartShare.intent, "_blank", "noopener");
        toast(`画像をコピーしました。開いた投稿画面で <span class="font-en text-gold">Ctrl+V</span>（Macは ⌘V）すると画像が付きます。${w ? "" : `<br><a class="text-accent underline" href="${esc(chartShare.intent)}" target="_blank" rel="noopener">投稿画面を開く ↗</a>`}`, 9000);
        return;
      } catch { /* コピー不可 → 下へ */ }
    }
    window.open(chartShare.intent, "_blank", "noopener");
    toast("この環境では画像を自動で付けられません。「画像を保存」した画像を投稿に添付してください。", 7000);
  });
  const closeShare = () => { $("#share-modal").classList.add("hidden"); modalClosed(); ovClosed($("#share-modal")); };
  $("#share-close").addEventListener("click", closeShare);
  $("#share-modal").addEventListener("click", (e) => { if (e.target === $("#share-modal") || e.target === $("#share-modal").firstElementChild) closeShare(); });

  /* ---------- DEX（図鑑・§5） ---------- */
  function renderDex() {
    warnStorage();
    const dex = load(LS.dex, {});
    const count = Object.keys(dex).filter((k) => /^\d\d-[ur]$/.test(k)).length;
    $("#dex-count").textContent = count;
    $("#dex-bar").style.width = (count / DEX_TOTAL * 100) + "%";

    // 解放演出: 前回図鑑を開いたあとに登録された枠（fresh）は、マスが画面に入ったときにめくれる
    const dexKeys = Object.keys(dex).filter((k) => /^\d\d-[ur]$/.test(k));
    let seen = load(LS.dexSeen, null);
    if (!Array.isArray(seen)) { seen = dexKeys; save(LS.dexSeen, seen); }   // 初回は現状を記録するだけ
    const fresh = dexKeys.filter((k) => !seen.includes(k));

    const grid = $("#dex-grid");
    grid.innerHTML = tarotData.map((card) => {
      const u = dex[card.id + "-u"], r = dex[card.id + "-r"];
      const known = Boolean(u || r);
      const newU = fresh.includes(card.id + "-u"), newR = fresh.includes(card.id + "-r"), isFresh = newU || newR;
      const wasKnown = seen.includes(card.id + "-u") || seen.includes(card.id + "-r");   // 札そのものは前から見えていた
      const hide = isFresh && !wasKnown;   // 初登場の札は、めくれるまで裏のまま
      return `
        <button class="dex-cell ${known ? "" : "locked"} ${isFresh ? "fresh" : ""} text-left group" data-id="${card.id}" ${isFresh ? `data-fresh="${[newU ? card.id + "-u" : "", newR ? card.id + "-r" : ""].filter(Boolean).join(",")}"` : ""} ${known ? "" : "disabled"} aria-label="${known ? card.nameJa : "未登録"}">
          <div class="relative">${cardMarkup(card, { faceUp: known && !hide, thumb: true })}${isFresh ? '<span class="new-badge" aria-hidden="true">NEW</span>' : ""}</div>
          <div class="mt-2 flex items-center justify-between gap-1">
            <div class="min-w-0">
              <p class="font-tarot text-[10px] text-gold/80 tracking-widest leading-none">${esc(card.numeral)}</p>
              <p class="dex-name font-jp text-xs font-bold truncate ${known && !hide ? "" : "text-white/40"}" data-name="${esc(card.nameJa)}">${known && !hide ? esc(card.nameJa) : "？？？"}</p>
            </div>
            <div class="flex gap-1 shrink-0">
              <span class="mark ${u && !newU ? "" : "off"}" data-side="u" title="正位置">正</span>
              <span class="mark ${r && !newR ? "" : "off"}" data-side="r" title="逆位置">逆</span>
            </div>
          </div>
        </button>`;
    }).join("");
    grid.querySelectorAll(".dex-cell:not(.locked)").forEach((btn) => btn.addEventListener("click", () => openDexModal(btn.dataset.id)));
    // EXTRA の予告マス（23枚目）。全44枠まで「あと◯枠」を見せ、開放後はルナの札になる
    const exLeft = DEX_TOTAL - count, exSeen = exLeft <= 0 && load(LS.extra, false);
    const exCard = { numeral: "EX", nameEn: extraCard.nameEn, nameJa: extraCard.nameJa, image: extraCard.image, characters: [] };
    grid.insertAdjacentHTML("beforeend", `
      <button type="button" class="dex-cell extra ${exLeft > 0 ? "sealed" : "open"} text-left group" aria-label="${exLeft > 0 ? `エクストラ。あと${exLeft}枠で開放` : "エクストラ " + esc(extraCard.nameJa)}">
        <div class="relative">${cardMarkup(exCard, { faceUp: exSeen, thumb: true })}
          ${exLeft > 0 ? `<span class="extra-veil" aria-hidden="true"><span class="ex-tag">EXTRA</span><span class="ex-q">?</span><span class="ex-left">あと ${exLeft} 枠</span></span>` : ""}
        </div>
        <div class="mt-2 flex items-center justify-between gap-1">
          <div class="min-w-0">
            <p class="font-tarot text-[10px] text-gold/80 tracking-widest leading-none">EX</p>
            <p class="font-jp text-xs font-bold truncate ${exLeft > 0 ? "text-white/40" : ""}">${exLeft > 0 ? "？？？" : esc(extraCard.nameJa)}</p>
          </div>
        </div>
      </button>`);
    $(".dex-cell.extra", grid).addEventListener("click", () => {
      if (exLeft > 0) toast(`44枠すべてを登録すると、最後の一枚が開きます。（あと ${exLeft} 枠）`, 4500);
      else $("#dex-extra").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    });
    armDexReveal(fresh);

    renderExtra(count >= DEX_TOTAL);
    renderStats(count);
    renderTrend();
    calMonth = todayKey().slice(0, 7); calSel = null;
    renderCal();
    checkCelebration(count);
  }

  /* ---------- 図鑑の解放演出（新しく登録された枠が、画面に入ったときに光ってめくれる） ---------- */
  let dexIO = null;
  const dexVisible = new Set();
  function armDexReveal(fresh) {
    dexIO?.disconnect(); dexIO = null; dexVisible.clear();
    const cells = [...document.querySelectorAll("#dex-grid .dex-cell.fresh")];
    const banner = $("#dex-new");
    banner.classList.toggle("hidden", !cells.length);
    if (!cells.length) return;
    // 上の案内（タップでその札まで移動）
    const label = (k) => { const c = tarotData.find((x) => x.id === k.slice(0, 2)); return `${c.numeral} ${c.nameJa}［${k.endsWith("-r") ? "逆位置" : "正位置"}］`; };
    $("#dex-new-text").textContent = fresh.length === 1 ? `${label(fresh[0])} を図鑑に登録しました` : `${fresh.length}枠を図鑑に登録しました`;
    if (!("IntersectionObserver" in window)) { cells.forEach(revealDexCell); return; }
    dexIO = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) dexVisible.add(e.target); else dexVisible.delete(e.target); });
      tryDexReveal();
    }, { threshold: .6 });
    cells.forEach((c) => dexIO.observe(c));
  }
  // 祝福などのモーダルが開いている間は待ち、閉じたときにもう一度呼ぶ
  function tryDexReveal() {
    if (currentScreen !== "dex" || openModal()) return;
    [...dexVisible].forEach((cell, i) => { dexVisible.delete(cell); dexIO?.unobserve(cell); setTimeout(() => revealDexCell(cell), 350 + i * 450); });
  }
  function revealDexCell(cell) {
    if (!cell.isConnected || cell.classList.contains("revealed")) return;
    const keys = (cell.dataset.fresh || "").split(",").filter(Boolean);
    const seen = load(LS.dexSeen, []); save(LS.dexSeen, [...new Set([...seen, ...keys])]);
    cell.classList.add("revealed");
    const tcard = $(".tcard", cell), first = !tcard.classList.contains("flipped");
    if (first) { tcard.classList.add("flipped"); playSe("flip"); }
    setTimeout(() => {
      if (!cell.isConnected) return;
      const name = $(".dex-name", cell); name.textContent = name.dataset.name; name.classList.remove("text-white/40");
      keys.forEach((k) => { const m = $(`.mark[data-side="${k.slice(-1)}"]`, cell); m.classList.remove("off"); m.classList.add("pop"); });
      const r = tcard.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, first ? 46 : 24, first ? 1 : .7);
      playSe("register");
      if (!document.querySelector("#dex-grid .dex-cell.fresh:not(.revealed)")) $("#dex-new").classList.add("hidden");
    }, first && !reduceMotion ? 380 : 0);
  }
  $("#dex-new").addEventListener("click", () => {
    const cell = document.querySelector("#dex-grid .dex-cell.fresh:not(.revealed)") || document.querySelector("#dex-grid .dex-cell.fresh");
    cell?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  });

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
        ? { label: "ALL 44 COLLECTED", rank: r.ja, sub: r.en, msg: celebrations.rank[ri] || "", level: ri }
        : { label: "NEW TITLE", rank: r.ja, sub: r.en, msg: celebrations.rank[ri] || "", level: ri };
      seen.rank = ri;
    } else {
      const m = milestones.filter((m) => streak >= m && !(seen.streaks || []).includes(m)).pop();
      if (m) {
        const c = celebrations.streak[m];
        show = { label: `${m} DAYS IN A ROW`, rank: `連続 ${m} 日`, sub: c.en, msg: c.msg, level: Math.min(4, milestones.indexOf(m) + 1) };
        seen.streaks = [...(seen.streaks || []), m];
      }
    }
    // 祝うのは一度に一つ。称号と重なった連続の節目は、次に図鑑を開いたときに祝う
    save("vcm-tarot:cele", seen);
    if (show) openCelebration(show);
  }
  function openCelebration(c) {
    $("#cele-label").textContent = c.label; $("#cele-rank").textContent = c.rank; $("#cele-sub").textContent = c.sub; $("#cele-msg").textContent = c.msg;
    $("#cele-emblem").innerHTML = rankEmblemSvg(c.level ?? 0);
    $("#cele").classList.remove("hidden"); playSe("celebrate");
    modalOpened($("#cele"), "#cele-close"); ovOpened($("#cele"), closeCelebration);
    const box = $(".cele-box"); box.style.animation = "none"; void box.offsetWidth; box.style.animation = "";
    setTimeout(() => burst(innerWidth / 2, innerHeight / 2, 140, 2.2), 250);
    setTimeout(() => burst(innerWidth / 2 - 120, innerHeight / 2 - 60, 60, 2), 650);
    setTimeout(() => burst(innerWidth / 2 + 120, innerHeight / 2 - 60, 60, 2), 900);
  }
  const closeCelebration = () => { $("#cele").classList.add("hidden"); modalClosed(); ovClosed($("#cele")); tryDexReveal(); tryExtraReveal(); };
  $("#cele-close").addEventListener("click", closeCelebration);
  $("#cele").addEventListener("click", (e) => { if (e.target === $("#cele")) closeCelebration(); });

  /* ---------- 称号の紋章（段階が上がるほど星の角・輪・星座の点が増える。SVG を文字列で返す） ---------- */
  let emblemUid = 0;
  const svgDataUrl = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  const rankIndexOf = (dexCount) => { let ri = 0; ranks.forEach((r, i) => { if (dexCount >= r.min) ri = i; }); return ri; };
  function rankEmblemSvg(level) {
    const L = Math.max(0, Math.min(4, level | 0)), id = "em" + (++emblemUid);
    const n = [4, 4, 8, 8, 12][L], R = [15, 21, 25, 29, 33][L], r = R * [.34, .36, .42, .45, .5][L];
    const star = (pts, R, r, rot) => [...Array(pts * 2)].map((_, k) => { const a = (k * Math.PI) / pts + rot, d = k % 2 ? r : R; return `${(50 + d * Math.sin(a)).toFixed(2)},${(50 - d * Math.cos(a)).toFixed(2)}`; }).join(" ");
    const dots = [0, 1, 3, 5, 7][L], dp = [...Array(dots)].map((_, k) => { const a = (k / dots) * Math.PI * 2 - Math.PI / 2; return [50 + 40 * Math.cos(a), 50 + 40 * Math.sin(a)]; });
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true"><defs>
      <radialGradient id="${id}g"><stop offset="0" stop-color="#fff" stop-opacity="${(.22 + L * .12).toFixed(2)}"/><stop offset=".55" stop-color="#D4AF6A" stop-opacity="${(.1 + L * .05).toFixed(2)}"/><stop offset="1" stop-color="#D4AF6A" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF3D0"/><stop offset=".55" stop-color="#D4AF6A"/><stop offset="1" stop-color="#9C7A3C"/></linearGradient></defs>
      <circle cx="50" cy="50" r="48" fill="url(#${id}g)"/>
      <circle cx="50" cy="50" r="46" fill="none" stroke="#D4AF6A" stroke-width="${L >= 3 ? 1.6 : 1}" stroke-opacity="${(.5 + L * .12).toFixed(2)}"/>`;
    if (L >= 1) s += `<circle cx="50" cy="50" r="40" fill="none" stroke="#D4AF6A" stroke-width=".6" stroke-dasharray="1.5 3" stroke-opacity=".7"/>`;
    if (L >= 2) s += `<g stroke="#D4AF6A" stroke-width=".7" stroke-opacity=".8">${[...Array(L >= 4 ? 24 : 12)].map((_, k, arr) => { const a = (k / arr.length) * Math.PI * 2; return `<line x1="${(50 + 43 * Math.cos(a)).toFixed(2)}" y1="${(50 + 43 * Math.sin(a)).toFixed(2)}" x2="${(50 + 46 * Math.cos(a)).toFixed(2)}" y2="${(50 + 46 * Math.sin(a)).toFixed(2)}"/>`; }).join("")}</g>`;
    if (dots >= 2) s += `<polygon points="${dp.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ")}" fill="none" stroke="#87CEEB" stroke-width=".5" stroke-opacity=".6"/>`;
    s += dp.map((p) => `<circle cx="${p[0].toFixed(2)}" cy="${p[1].toFixed(2)}" r="1.9" fill="#87CEEB"/><circle cx="${p[0].toFixed(2)}" cy="${p[1].toFixed(2)}" r=".8" fill="#fff"/>`).join("");
    if (L >= 3) s += `<polygon points="${star(n, R * 1.02, r, Math.PI / n)}" fill="#D4AF6A" fill-opacity=".38"/>`;
    s += `<polygon points="${star(n, R, r, 0)}" fill="url(#${id}s)" stroke="#FFF3D0" stroke-width=".5" stroke-linejoin="round"/>`;
    if (L >= 2) s += `<circle cx="50" cy="50" r="${L >= 4 ? 3.4 : 2.4}" fill="#fff" fill-opacity=".95"/>`;
    return s + `</svg>`;
  }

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
    $("#rank-emblem").innerHTML = rankEmblemSvg(ri);
    $("#rank-next").textContent = next ? `次の称号「${next.ja}」まで あと ${next.min - dexCount} 枠` : "すべての星を繋いだ人";
    $("#rank-bar").style.width = (next ? ((dexCount - r.min) / (next.min - r.min)) * 100 : 100) + "%";
  }

  /* ---------- あなたの傾向（図鑑。よく出る札・正逆の比率・よく会う相棒） ---------- */
  function renderTrend() {
    const draws = Object.values(load(LS.draws, {})).filter((d) => d && tarotData[d.card]), total = draws.length, box = $("#trend");
    if (total < 3) { box.innerHTML = `<p class="font-jp text-xs text-white/45">3日ぶんの札が集まると、傾向が見えてきます。（いま ${total} 日）</p>`; return; }
    const cc = {}, pc = {}; let rev = 0;
    draws.forEach((d) => { cc[d.card] = (cc[d.card] || 0) + 1; if (d.reversed) rev++; tarotData[d.card].characters.forEach((c) => { pc[c.name] = (pc[c.name] || 0) + 1; }); });
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const up = total - rev, upPct = Math.round(up / total * 100);
    const head = (en, ja) => `<p class="font-en text-[10px] tracking-[.3em] text-white/45">${en}</p><p class="font-jp text-xs text-white/60 mb-2">${ja}</p>`;
    box.innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-3 gap-5">
      <div>${head("MOST DRAWN", "よく出る札")}
        ${top(cc).map(([i, n]) => { const c = tarotData[i]; return `<div class="flex items-center gap-2.5 py-1"><span class="trend-thumb"><img src="${esc(thumbOf(c.image))}" alt="" loading="lazy" decoding="async" onerror="this.style.opacity=0"></span><span class="font-jp text-sm font-bold min-w-0 flex-1 truncate"><span class="font-tarot text-gold text-xs mr-1.5">${esc(c.numeral)}</span>${esc(c.nameJa)}</span><span class="font-tarot text-gold text-sm tabular-nums">×${n}</span></div>`; }).join("")}
      </div>
      <div>${head("UPRIGHT / REVERSED", "正逆の比率")}
        <div class="trend-bar mt-3"><div style="width:${upPct}%"></div></div>
        <div class="flex justify-between mt-2 font-jp text-xs"><span class="text-gold">正位置 <b class="font-tarot text-base tabular-nums">${up}</b></span><span class="text-accent">逆位置 <b class="font-tarot text-base tabular-nums">${rev}</b></span></div>
        <p class="font-jp text-[11px] text-white/40 mt-1">これまでの ${total} 枚のうち、正位置が ${upPct}%</p>
      </div>
      <div>${head("FREQUENT PARTNER", "よく会う相棒")}
        ${top(pc).map(([name, n]) => `<div class="flex items-center gap-2.5 py-1">${faceUrl(name) ? `<img class="trend-face" src="${esc(faceUrl(name))}" alt="" loading="lazy" decoding="async" onerror="this.style.opacity=0">` : '<span class="trend-face"></span>'}<span class="font-jp text-sm font-bold min-w-0 flex-1 truncate">${esc(name)}</span><span class="font-tarot text-gold text-sm tabular-nums">×${n}</span></div>`).join("")}
      </div>
    </div>`;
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
        ${card ? `<span class="cal-card ${dr.reversed ? "rev" : ""}"><span class="num">${esc(card.numeral)}</span><img src="${esc(thumbOf(card.image))}" alt="" loading="lazy" decoding="async" onerror="this.remove()"></span>` : `<span class="cal-star">·</span>`}
      </div>`;
    }
    $("#cal").innerHTML = html;
    $("#month-count").textContent = count;
    const atLatest = calMonth >= t.slice(0, 7);
    $("#cal-next").disabled = atLatest; $("#cal-next").classList.toggle("opacity-30", atLatest);
    $("#btn-chart").textContent = `${atLatest ? "今月" : M + "月"}の星図を画像にする`;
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
            ${extraCard.voice ? `<div><button type="button" class="extra-voice clip-tag inline-flex items-center gap-2 font-en tracking-widest text-xs px-4 py-2 border border-gold text-gold hover:bg-gold hover:text-night transition-colors">▶ VOICE</button></div>` : ""}
          </div>
        </div>
      </div>`;
    $(".extra-voice", box)?.addEventListener("click", () => playVoice(extraCard.voice));
    const view = $(".card-view", box);
    view.addEventListener("click", () => openZoom({ image: extraCard.image, nameEn: extraCard.nameEn, nameJa: extraCard.nameJa }, false));
    // 初回だけ「裏面のルナが表を向く」演出。札が画面に見えていて、祝福などが重なっていないときに始める
    extraIO?.disconnect(); extraIO = null; extraPending = !seen;
    if (!seen) {
      if ("IntersectionObserver" in window) { extraIO = new IntersectionObserver((es) => { extraInView = es.some((e) => e.isIntersecting); tryExtraReveal(); }, { threshold: .6 }); extraIO.observe($(".tcard", box)); }
      else { extraInView = true; setTimeout(tryExtraReveal, 600); }
    }
  }
  let extraIO = null, extraPending = false, extraInView = false;
  function tryExtraReveal() {
    if (!extraPending || !extraInView || currentScreen !== "dex" || openModal()) return;
    extraPending = false; extraIO?.disconnect(); extraIO = null;
    setTimeout(() => {
      const tc = $("#dex-extra .tcard");
      if (!tc || currentScreen !== "dex") { extraPending = true; return; }   // 待つ間に離れたら、次に図鑑を開いたときにもう一度
      tc.classList.add("flipped"); playSe("extra"); save(LS.extra, true);
    }, 600);
  }
  const dexModal = $("#dex-modal");
  function openDexModal(id, startReversed) {
    const idx = tarotData.findIndex((c) => c.id === id);
    const dex = load(LS.dex, {});
    const hasU = Boolean(dex[id + "-u"]), hasR = Boolean(dex[id + "-r"]);
    let reversed = typeof startReversed === "boolean" && (startReversed ? hasR : hasU) ? startReversed : !hasU;
    const body = $("#dex-modal-body");
    const paint = () => {
      body.innerHTML = `
        <div class="flex items-center justify-between gap-3 mb-5 pr-7 sm:pr-0">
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
    modalOpened(dexModal, "#dex-modal-close"); ovOpened(dexModal, closeDexModal);
  }
  function closeDexModal() { dexModal.classList.add("hidden"); document.body.style.overflow = ""; modalClosed(); ovClosed(dexModal); tryDexReveal(); tryExtraReveal(); }
  $("#dex-modal-close").addEventListener("click", closeDexModal);
  dexModal.addEventListener("click", (e) => { if (e.target === dexModal || e.target === dexModal.firstElementChild) closeDexModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!replayEl.classList.contains("hidden")) closeReplay();
    else if (!zoom.classList.contains("hidden")) closeZoom();
    else if (mvOpen) closeMv();
    else if (!$("#cele").classList.contains("hidden")) closeCelebration();
    else if (!$("#share-modal").classList.contains("hidden")) closeShare();
    else if (!xferModal.classList.contains("hidden")) closeXfer();
    else if (!dexModal.classList.contains("hidden")) closeDexModal();
  });

  /* ---------- 記録の引き継ぎ（引き継ぎコード） ----------
     サーバーは使わない。記録そのものを短い文字列にして、別の端末で読み込む。
     コード = "KA1-" + base64url( バイト列 )。バイト列の中身は順に
       [旗 1]            bit0 EXTRA を見た / bit1 抽選のたねあり / bit2 図鑑を別に持つ / bit3 添え書きあり
       [抽選のたね 16]    bit1 のときだけ（32桁の16進）
       [最初の日 2][日数 2]  2020-01-01 からの日数と、最初の日〜最後の日の日数
       [札 6ビット×日数]   その日の札×2＋逆位置（0〜43）。引いていない日は 63
       [図鑑 6＋2×枠数]    bit2 のときだけ。44枠のビット列と、各枠の登録日。ふつうは札の記録から求まるので持たない
       [添え書き]          bit3 のときだけ。件数1、各件 = 日の位置2・種類1（1 代理の案内役 / 2 特別な一言）・長さ1・文字
       [検算 2]           CRC-16。写し間違い・途中で切れたコードを弾く
     形を変えるときは "KA1-" を "KA2-" にして、古いコードも読めるように残すこと */
  const XFER_PREFIX = "KA1-", XFER_EPOCH = Date.UTC(2020, 0, 1), XFER_NONE = 63;
  const xferDay = (key) => (/^\d{4}-\d\d-\d\d$/.test(key) ? Math.round((Date.parse(key + "T00:00:00Z") - XFER_EPOCH) / 864e5) : NaN);
  const xferKey = (n) => new Date(XFER_EPOCH + n * 864e5).toISOString().slice(0, 10);
  const xferSlotKey = (i) => String(i >> 1).padStart(2, "0") + (i & 1 ? "-r" : "-u");
  const xferOkDay = (n) => Number.isInteger(n) && n >= 0 && n < 65535;
  function xferCrc(bytes, len) {
    let c = 0xffff;
    for (let i = 0; i < len; i++) { c ^= bytes[i] << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
    return c;
  }
  // 札の記録から図鑑（枠 → 最初に引いた日）を求める
  function xferDexFrom(draws) {
    const dex = {};
    Object.keys(draws).sort().forEach((k) => { const d = draws[k], s = xferSlotKey(d.card * 2 + (d.reversed ? 1 : 0)); if (!dex[s]) dex[s] = k; });
    return dex;
  }
  // 記録のうち、形の正しいものだけを取り出す
  function xferClean(state) {
    const draws = {}, dex = {};
    Object.entries(state.draws || {}).forEach(([k, d]) => {
      if (!xferOkDay(xferDay(k)) || !d || !Number.isInteger(d.card) || d.card < 0 || d.card >= CARD_COUNT) return;
      draws[k] = { card: d.card, reversed: Boolean(d.reversed), navigator: typeof d.navigator === "string" && d.navigator ? d.navigator : null, special: typeof d.special === "string" && d.special ? d.special : null };
    });
    Object.entries(state.dex || {}).forEach(([k, v]) => { if (/^\d\d-[ur]$/.test(k) && parseInt(k, 10) < CARD_COUNT) dex[k] = xferOkDay(xferDay(v)) ? v : null; });
    return { seed: /^[0-9a-f]{32}$/.test(state.seed || "") ? state.seed : null, draws, dex, extra: Boolean(state.extra) };
  }
  function xferEncode(state) {
    const s = xferClean(state), keys = Object.keys(s.draws).sort(), out = [];
    const u16 = (n) => out.push((n >> 8) & 255, n & 255);
    const derived = xferDexFrom(s.draws), dexKeys = Object.keys(s.dex);
    const dexOwn = dexKeys.length !== Object.keys(derived).length || dexKeys.some((k) => s.dex[k] !== derived[k]);
    const enc = new TextEncoder(), notes = [];
    keys.forEach((k) => [[1, s.draws[k].navigator], [2, s.draws[k].special]].forEach(([kind, text]) => {
      if (!text || notes.length >= 255) return;
      let t = text.slice(0, 80), b = enc.encode(t);
      while (b.length > 255) { t = t.slice(0, -1); b = enc.encode(t); }
      notes.push({ key: k, kind, bytes: b });
    }));
    out.push((s.extra ? 1 : 0) | (s.seed ? 2 : 0) | (dexOwn ? 4 : 0) | (notes.length ? 8 : 0));
    if (s.seed) for (let i = 0; i < 32; i += 2) out.push(parseInt(s.seed.slice(i, i + 2), 16));
    const first = keys.length ? xferDay(keys[0]) : 0, count = keys.length ? xferDay(keys[keys.length - 1]) - first + 1 : 0;
    u16(first); u16(count);
    let acc = 0, bits = 0;
    for (let i = 0; i < count; i++) {
      const d = s.draws[xferKey(first + i)];
      acc = (acc << 6) | (d ? d.card * 2 + (d.reversed ? 1 : 0) : XFER_NONE); bits += 6;
      while (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); }
    }
    if (bits) out.push((acc << (8 - bits)) & 255);
    if (dexOwn) {
      const map = new Array(6).fill(0), days = [];
      for (let i = 0; i < DEX_TOTAL; i++) { const k = xferSlotKey(i); if (k in s.dex) { map[i >> 3] |= 128 >> (i & 7); days.push(s.dex[k] ? xferDay(s.dex[k]) : 65535); } }
      out.push(...map); days.forEach(u16);
    }
    if (notes.length) {
      out.push(notes.length);
      notes.forEach((n) => { u16(xferDay(n.key) - first); out.push(n.kind, n.bytes.length, ...n.bytes); });
    }
    u16(xferCrc(out, out.length));
    let bin = ""; out.forEach((b) => (bin += String.fromCharCode(b)));
    return XFER_PREFIX + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  // 貼り付けられた文字（前後の文やリンクごとでもよい）からコードを読む。読めなければ null
  function xferDecode(text) {
    try {
      const m = /KA1-([A-Za-z0-9_-]{6,})/.exec(String(text || "").replace(/\s+/g, ""));
      if (!m) return null;
      const bin = atob(m[1].replace(/-/g, "+").replace(/_/g, "/")), by = Uint8Array.from(bin, (c) => c.charCodeAt(0)), end = by.length - 2;
      if (end < 5 || xferCrc(by, end) !== ((by[end] << 8) | by[end + 1])) return null;
      let p = 0;
      const need = (n) => { if (p + n > end) throw new Error("short"); };
      const u8 = () => { need(1); return by[p++]; }, u16 = () => { need(2); p += 2; return (by[p - 2] << 8) | by[p - 1]; };
      const flags = u8(), state = { seed: null, draws: {}, dex: {}, extra: Boolean(flags & 1) };
      if (flags & 2) { need(16); state.seed = Array.from(by.subarray(p, p + 16), (b) => b.toString(16).padStart(2, "0")).join(""); p += 16; }
      const first = u16(), count = u16();
      if (first + count > 65535) return null;
      need(Math.ceil(count * 6 / 8));
      let acc = 0, bits = 0;
      for (let i = 0; i < count; i++) {
        while (bits < 6) { acc = ((acc & 0xffff) << 8) | by[p++]; bits += 8; }
        bits -= 6; const v = (acc >> bits) & 63;
        if (v === XFER_NONE) continue;
        if (v >= DEX_TOTAL) return null;
        state.draws[xferKey(first + i)] = { card: v >> 1, reversed: Boolean(v & 1), navigator: null, special: null };
      }
      if (flags & 4) {
        need(6); const map = by.subarray(p, p + 6); p += 6;
        for (let i = 0; i < DEX_TOTAL; i++) if (map[i >> 3] & (128 >> (i & 7))) { const d = u16(); state.dex[xferSlotKey(i)] = d === 65535 ? null : xferKey(d); }
      } else state.dex = xferDexFrom(state.draws);
      if (flags & 8) {
        const dec = new TextDecoder();
        for (let n = u8(); n > 0; n--) {
          const k = xferKey(first + u16()), kind = u8(), len = u8(); need(len);
          const t = dec.decode(by.subarray(p, p + len)); p += len;
          if (state.draws[k]) state.draws[k][kind === 1 ? "navigator" : "special"] = t;
        }
      }
      return p === end ? state : null;
    } catch { return null; }
  }
  // この端末の記録（cur）に、読み込んだ記録（inc）をあわせる。同じ日は読み込んだほうを残す
  function xferMerge(cur, inc) {
    const a = xferClean(cur), b = xferClean(inc), dex = { ...a.dex };
    Object.entries(b.dex).forEach(([k, v]) => { const o = dex[k]; dex[k] = k in dex ? (o && v ? (o < v ? o : v) : o || v) : v; });
    return { seed: b.seed || a.seed, draws: { ...a.draws, ...b.draws }, dex, extra: a.extra || b.extra };
  }

  /* 引き継ぎの画面（図鑑のいちばん下「記録を引き継ぐ」から開く。#x=コード のリンクで来たときは読み込みの確認から） */
  const xferModal = $("#xfer-modal");
  let xferFound = null;   // 読み込みの画面で、いま読み取れている記録
  const xferNow = () => ({ seed: load(LS.seed, null), draws: load(LS.draws, {}), dex: load(LS.dex, {}), extra: load(LS.extra, false) });
  const xferDot = (key) => key.replace(/-/g, ".");
  function xferStats(state) {
    const s = xferClean(state), keys = Object.keys(s.draws).sort();
    return { count: Object.keys(s.dex).length, streak: streakOf(s.draws), total: keys.length, first: keys[0] || null, last: keys[keys.length - 1] || null };
  }
  function xferStatsHtml(st) {
    const cell = (en, num, unit) => `<div class="border border-white/15 bg-night/50 px-1 py-2 text-center"><p class="font-en text-[9px] tracking-[.22em] text-white/50">${en}</p><p class="mt-0.5 font-tarot text-xl leading-tight text-gold">${num}</p><p class="font-jp text-[10px] text-white/55">${unit}</p></div>`;
    return cell("ARCANA", st.count, `/ ${DEX_TOTAL} 枠`) + cell("STREAK", st.streak, "日連続") + cell("TOTAL", st.total, "日ぶん");
  }
  function xferView(name, focusSel) {
    xferModal.querySelectorAll("[data-xview]").forEach((v) => v.classList.toggle("hidden", v.dataset.xview !== name));
    $("#xfer-en").textContent = { menu: "DATA TRANSFER", export: "EXPORT", import: "IMPORT" }[name];
    $("#xfer-title").textContent = { menu: "記録の引き継ぎ", export: "引き継ぎコード", import: "記録を読み込む" }[name];
    xferModal.scrollTop = 0;
    if (focusSel) requestAnimationFrame(() => $(focusSel, xferModal)?.focus({ preventScroll: true }));
  }
  function xferMenu(focusSel) {
    const st = xferStats(xferNow()), empty = st.total === 0 && st.count === 0;
    $("#xfer-mine").innerHTML = xferStatsHtml(st);
    $("#xfer-go-export").disabled = empty;
    $("#xfer-export-note").textContent = empty ? "まだ記録が無いよ。一枚引いてから、また来てね" : "引き継ぎコードを作ります（今の端末で行う）";
    xferView("menu", focusSel);
  }
  function xferExport() {
    $("#xfer-code").textContent = xferEncode(xferNow());
    $("#xfer-code-label").textContent = `引き継ぎコード（${xferDot(todayKey())} 時点）`;
    xferView("export", "#xfer-copy");
  }
  function xferImport(code = "") {
    $("#xfer-input").value = code;
    xferRead();
    xferView("import", code ? "#xfer-apply" : "#xfer-input");
  }
  // 貼り付けられた文字を読んで、中身を見せる（ここでは何も書き換えない）
  function xferRead() {
    const raw = $("#xfer-input").value.trim(), msg = $("#xfer-msg");
    xferFound = raw ? xferDecode(raw) : null;
    msg.textContent = !raw ? "" : xferFound ? "✓ 読み取れたよ。この記録で合ってる？" : "このコードは読み取れなかったよ。途中で切れていないか、確かめてみて";
    msg.className = `mt-2 font-jp text-xs ${xferFound ? "text-emerald-300" : "text-rose-300"}`;
    $("#xfer-found").classList.toggle("hidden", !xferFound);
    if (!xferFound) return;
    const st = xferStats(xferFound), mine = xferStats(xferNow());
    $("#xfer-theirs").innerHTML = xferStatsHtml(st);
    $("#xfer-dates").textContent = st.total ? `最初の一枚: ${xferDot(st.first)}　／　最後の一枚: ${xferDot(st.last)}` : "札の記録は、まだ入っていないコードだよ";
    $("#xfer-merge").classList.toggle("hidden", mine.total === 0);
    $("#xfer-merge").innerHTML = `この端末にも <b class="font-bold text-gold">${mine.total}日ぶん</b> の記録があるよ。<br>消さずに、読み込む記録と<b class="font-bold text-gold">あわせて残す</b>ね（同じ日は、読み込む記録が優先）`;
  }
  function xferApply() {
    if (!xferFound) return;
    const m = xferMerge(xferNow(), xferFound), derived = xferDexFrom(m.draws);
    Object.keys(m.dex).forEach((k) => { if (!m.dex[k]) m.dex[k] = derived[k] || todayKey(); });   // 登録日の分からない枠も、登録済みとして残す
    if (m.seed) save(LS.seed, m.seed);   // 抽選のたねも引き継ぐ＝同じ日に引けば、どの端末でも同じ札になる
    save(LS.draws, m.draws); save(LS.dex, m.dex); save(LS.extra, m.extra);
    save(LS.dexSeen, Object.keys(m.dex));   // 引き継いだ枠で、解放の演出をまとめてやり直さない
    delete mem["vcm-tarot:cele"]; try { localStorage.removeItem("vcm-tarot:cele"); } catch {}   // 祝福は、いまの状態から数え直す（まとめて祝わない）
    widePre = null; xferFound = null; $("#xfer-input").value = "";
    closeXfer();
    renderDex(); window.scrollTo({ top: 0, behavior: "instant" });
    toast("引き継げたよ。続きから、また一緒に引こう", 6000);
  }
  function openXfer(view = "menu", code = "") {
    if (view === "import") xferImport(code); else xferMenu();
    xferModal.classList.remove("hidden"); document.body.style.overflow = "hidden";
    modalOpened(xferModal, view === "import" ? (code ? "#xfer-apply" : "#xfer-input") : "#xfer-go-import"); ovOpened(xferModal, closeXfer);
  }
  function closeXfer() { xferModal.classList.add("hidden"); document.body.style.overflow = ""; modalClosed(); ovClosed(xferModal); }
  // 文字をクリップボードへ。だめなら el の文字を選んだ状態にして、自分でコピーしてもらう
  async function xferCopy(text, el, done) {
    try { await navigator.clipboard.writeText(text); toast(done, 6000); return; } catch {}
    try { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch {}
    toast("うまくコピーできなかったよ。コードを長押しして、コピーしてね", 7000);
  }
  $("#btn-xfer").addEventListener("click", () => openXfer());
  $("#xfer-go-export").addEventListener("click", xferExport);
  $("#xfer-go-import").addEventListener("click", () => xferImport());
  $("#xfer-close").addEventListener("click", closeXfer);
  xferModal.querySelectorAll(".xfer-back").forEach((b) => b.addEventListener("click", () => xferMenu("#xfer-go-import")));
  $("#xfer-input").addEventListener("input", xferRead);
  $("#xfer-apply").addEventListener("click", xferApply);
  $("#xfer-copy").addEventListener("click", () => xferCopy($("#xfer-code").textContent, $("#xfer-code"), "コピーしたよ。自分あてのメモやメールに貼っておいてね"));
  $("#xfer-link").addEventListener("click", async () => {
    const url = `${SITE.url}#x=${$("#xfer-code").textContent}`;
    if (isPhone() && typeof navigator.share === "function") {
      try { await navigator.share({ title: `${SITE.title} 記録の引き継ぎ`, text: `『${SITE.title}』の引き継ぎリンク（新しい端末で開く）`, url }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    xferCopy(url, $("#xfer-code"), "引き継ぎリンクをコピーしたよ。新しい端末で開いてね");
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
  function openModal() { return [zoom, mvModal, $("#cele"), $("#share-modal"), xferModal, dexModal].find((m) => !m.classList.contains("hidden")); }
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
      $("#dbg-info").textContent = `key=${todayKey()} card=${tarotData[d.card].id} ${d.reversed ? "R" : "U"} ${d.recorded ? "(recorded)" : ""}${debugCard ? " [札を指定中]" : ""} seed=${getSeed().slice(0, 8)}… / 音: 音量固定=${volLocked ? "はい" : "いいえ"} WebAudio=${useGraph ? (snd.ctx ? snd.ctx.state : "未開始") : "使わない"} BGM要素=${snd.pool.map((a) => (a._ok ? "可" : "未") + (a._gain ? a._gain.gain.value.toFixed(2) : "直")).join(" ")} 効果音=${Object.keys(snd.buf).length} / 共有: share=${typeof navigator.share === "function" ? "有" : "無"} canShare=${typeof navigator.canShare === "function" ? "有" : "無"} 画像=${canShareFiles() ? "可" : "不可"} スマホ判定=${isPhone() ? "はい" : "いいえ"} 安全な接続=${isSecureContext ? "はい" : "いいえ"}${lastShareError ? ` 直近の失敗=${lastShareError}` : ""}`;
    };
    setInterval(info, 1000);
    dateInput.value = todayKey();
    dateInput.addEventListener("change", () => {
      debugDate = dateInput.value || null;
      debugDate ? sessionStorage.setItem("vcm-tarot:debug-date", debugDate) : sessionStorage.removeItem("vcm-tarot:debug-date");
      location.hash = "#entry"; route(); info();
    });
    const cardSel = $("#dbg-card");
    cardSel.innerHTML = `<option value="">指定なし（通常の抽選）</option>` + tarotData.map((c, i) => `<option value="${i}">${esc(c.id)} ${esc(c.nameJa)}・正位置</option><option value="${i}r">${esc(c.id)} ${esc(c.nameJa)}・逆位置</option>`).join("");
    cardSel.value = debugCard || "";
    cardSel.addEventListener("change", () => {
      debugCard = cardSel.value || null;
      debugCard ? sessionStorage.setItem("vcm-tarot:debug-card", debugCard) : sessionStorage.removeItem("vcm-tarot:debug-card");
      const d = load(LS.draws, {}); delete d[todayKey()]; save(LS.draws, d);   // 今日の記録を消して、引くところからやり直せるようにする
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
      Object.values(LS).forEach((k) => { delete mem[k]; try { localStorage.removeItem(k); } catch {} });
      location.hash = "#entry"; route(); info();
    });
    window.addEventListener("hashchange", info);
    info();
  }

  /* ---------- オープニング（初回訪問時に1セッション1回。?intro で強制再生） ---------- */
  const opening = $("#opening");
  let opToken = 0, opDone = true;
  const typeWait = (ch) => ch === "\n" ? 320 : (/[、。…]/.test(ch) ? 180 : 45);   // 1文字ごとの間（ms）
  async function typewriter(el, text, token, pace = 1) {
    el.textContent = "";
    for (const ch of text) {
      if (token !== opToken) return;
      el.textContent += ch;
      await wait(typeWait(ch) * pace);
    }
  }
  /* オープニングの台詞を読む空夜の声（SITE.greetingVoice.first）。「音あり」で始めたときだけ流す。
     iPhone はタップの外で新しい音を鳴らせないので、はじまりの画面のタップの中で無音のまま一度再生して用意しておく */
  let opVoice = null;   // { el, live }  live＝台詞の場面で本当に鳴らし始めた
  function primeOpVoice() {
    const src = SITE.greetingVoice && SITE.greetingVoice.first;
    if (!src) return;
    const el = new Audio(src); el.preload = "auto"; el.muted = true;
    const o = opVoice = { el, live: false };
    const p = el.play();
    if (p) p.then(() => { if (!o.live) { el.pause(); el.currentTime = 0; el.muted = false; } }).catch(() => { if (!o.live) el.muted = false; });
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
      slides[i].classList.add("seen");   // 消えていく絵も拡大したまま保つ（.on を外しても戻らない）
      if (i < slides.length - 1) { await wait(+slides[i].dataset.dur); continue; }
      await wait(1400);
      dialog.classList.add("on");
      await wait(500);
      // 空夜の声（音ありのときだけ）。文字の出る速さは声の長さに合わせる
      const v = !snd.muted && opVoice ? opVoice.el : null;
      let pace = 1;
      if (v) {
        if (!(v.duration > 0)) await Promise.race([new Promise((res) => { v.addEventListener("loadedmetadata", res, { once: true }); v.addEventListener("error", res, { once: true }); }), wait(1500)]);
        if (token !== opToken) return;
        if (v.duration > 0) pace = Math.max(1, Math.min(4, v.duration * 940 / [...SITE.greeting].reduce((ms, ch) => ms + typeWait(ch), 0)));
        opVoice.live = true; v.muted = false; try { v.currentTime = 0; } catch {}
        playVoice(SITE.greetingVoice.first, null, v);
      }
      await typewriter($(".txt", dialog), SITE.greeting, token, pace);
      if (token !== opToken) return;
      // 声が終わるまで待つ（読み込めなかったときは待たない）
      if (v && v.duration > 0 && !v.paused && !v.ended) await Promise.race([new Promise((res) => { v.addEventListener("ended", res, { once: true }); v.addEventListener("pause", res, { once: true }); }), wait((v.duration - v.currentTime) * 1000 + 800)]);
      if (token !== opToken) return;
      dialog.classList.add("end");
      await wait(1600);
      if (token === opToken) endOpening();
    }
  }
  function endOpening() {
    if (opDone) return;
    opDone = true; opToken++;
    if (voiceAudio && !voiceAudio.paused) { voiceAudio.pause(); duck(false); }   // スキップしたら声も止める
    opVoice = null;
    try { sessionStorage.setItem("vcm-tarot:intro", "1"); } catch {}
    document.body.style.overflow = "";
    opening.classList.add("done");
    currentScreen = "entry"; setBgm("entry");
    setTimeout(() => { opening.classList.add("hidden"); $("#opening-slides").innerHTML = ""; }, 1100);
    // そのまま札を引く画面へ（当日引いた済みなら入口に戻る）
    const next = hasDrawnToday() ? "#entry" : "#draw";
    if ((location.hash || "#entry") === next) route(); else location.hash = next;   // ハッシュなし＝入口。同じ画面の履歴を二重に積まない
  }
  opening.addEventListener("click", endOpening);
  document.addEventListener("keydown", (e) => { if (!gateOpen && !opDone && (e.key === " " || e.key === "Enter" || e.key === "Escape")) endOpening(); });

  /* ---------- はじまりの画面（オープニングの前。音あり／音なしを選ぶ） ----------
     ブラウザは最初のタップまで音を出せず、オープニングは「タップ＝スキップ」なので、
     ここで一度タップしてもらうことでオープニング曲（AUDIO.bgm.opening）が頭から鳴る */
  const gate = $("#gate");
  let gateOpen = false;
  function openGate() {
    gateOpen = true;
    $("#gate-moon").innerHTML = moonSvg(moonOf(todayKey()).age);   // 今夜の月
    gate.classList.remove("hidden", "out");
    document.body.style.overflow = "hidden";
    currentScreen = "opening";
    // オープニング曲は、この画面が出た瞬間から読み込み始める（ほかの音の存在確認を待たない）。
    // 以前は確認が済んでから読み始めていたため、回線が遅いと曲が鳴らないままオープニングが進んだ
    const a = takeBgmEl(AUDIO.bgm.opening, false);
    a.onerror = () => { if (snd.bgm === a) { snd.bgm = null; snd.bgmKey = null; } };   // 曲が無いときはメインへ任せる
    snd.bgm = a; snd.bgmKey = "opening"; snd.bgmUrl = AUDIO.bgm.opening; a.load();
    requestAnimationFrame(() => $("#gate-on").focus({ preventScroll: true }));
  }
  async function leaveGate(withSound) {
    if (!gateOpen) return;
    gateOpen = false;
    snd.unlocked = true;
    snd.muted = !withSound; save(LS.bgm, snd.muted); syncBgmButton();
    const a = snd.bgm;
    if (!withSound && a) a.pause();
    if (withSound) primeOpVoice();   // オープニングの台詞の声を、このタップの中で用意する
    if (withSound && a) {
      a.play().catch(() => {});   // タップの中で再生を始める（ブラウザの制限）
      // 曲が実際に鳴り始めてから絵を出す（最大4秒待つ）。待つ間はボタンに「読み込み中」
      if (a.readyState < 3) {
        $("#gate-on").textContent = "♪ 読み込み中…"; $("#gate-on").disabled = true; $("#gate-off").disabled = true;
        await new Promise((res) => { a.addEventListener("playing", res, { once: true }); a.addEventListener("error", res, { once: true }); setTimeout(res, 4000); });
      }
      if (snd.bgm === a) fadeTo(a, AUDIO.bgmVolume, 900);
    }
    gate.classList.add("out");
    setTimeout(() => gate.classList.add("hidden"), 950);
    playOpening();
  }
  $("#gate-on").addEventListener("click", () => leaveGate(true));
  $("#gate-off").addEventListener("click", () => leaveGate(false));
  // Tab は2つのボタンの間だけで回す
  gate.addEventListener("keydown", (e) => { if (e.key !== "Tab") return; e.preventDefault(); (document.activeElement === $("#gate-on") ? $("#gate-off") : $("#gate-on")).focus(); });

  /* ---------- 起動 ---------- */
  route();
  const params = new URLSearchParams(location.search);
  const introSeen = (() => { try { return sessionStorage.getItem("vcm-tarot:intro"); } catch { return "1"; } })();
  const wantsIntro = params.has("intro") || (!introSeen && (location.hash === "" || location.hash === "#entry"));
  if (wantsIntro && !reduceMotion) openGate();
  console.log("%c KOTONOHA ARCANA %c 今日の一枚は、あなたのためだけに。", "background:#D4AF6A;color:#060913;font-weight:bold;padding:2px 6px", "color:#87CEEB");
})();
