'use strict';
/* 共用工具：調色盤、亂碼、字寬。其他檔案一律從 WS 拿，不要自己再寫一份。 */
(() => {
  const WS = window.WS = window.WS || {};

  const BG = [25, 25, 25];
  const BGS = '#191919';
  const TONE = {
    rain: [150, 150, 150],   // 雨、次要文字
    text: [200, 200, 200],   // 一般文字
    hi: [236, 236, 236],     // 強調白
    green: [111, 191, 94],
    brown: [154, 122, 90],   // 轉軸
    blue: [92, 184, 255],    // 運轉中
    yellow: [214, 205, 96],  // 警告 / 缺件
    gold: [240, 190, 84],    // 只給「目前選中」
    orange: [242, 140, 64],  // 傳送門出口
    red: [224, 103, 92]      // 文字零件可選
  };

  // 亮度是從背景往色調混合，不是 opacity
  const cache = new Map();
  function col(tone, k) {
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    const q = Math.round(k * 48), key = tone + q;
    let c = cache.get(key);
    if (!c) {
      const t = TONE[tone] || TONE.text, f = q / 48;
      c = `rgb(${Math.round(BG[0] + (t[0] - BG[0]) * f)},${Math.round(BG[1] + (t[1] - BG[1]) * f)},${Math.round(BG[2] + (t[2] - BG[2]) * f)})`;
      cache.set(key, c);
    }
    return c;
  }

  const GARB = '!#$%&*+-=?@^~<>/\\|{}[]()_;:01ABCDEFGHJKLMNPRSTUVXYZ23456789';
  function hash01(n) { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }
  // 由「格子 + 時間」決定，每秒換約 15 次
  function garbChar(i, now) {
    return GARB[Math.floor(hash01(i * 0.7137 + Math.floor(now / 66) * 1.917) * GARB.length) % GARB.length];
  }
  const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

  // 全形字（中日韓、emoji）佔兩格
  const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;
  function cells(str) {
    const out = [];
    for (const ch of String(str)) out.push({ ch, w: WIDE.test(ch) || ch.codePointAt(0) > 0xFFFF ? 2 : 1 });
    return out;
  }
  const cellWidth = str => cells(str).reduce((a, c) => a + c.w, 0);
  function clip(str, max) {
    let w = 0, s = '';
    const cs = cells(str), total = cs.reduce((a, c) => a + c.w, 0);
    if (total <= max) return String(str);
    for (const c of cs) { if (w + c.w > max - 1) break; s += c.ch; w += c.w; }
    return s + '~';
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // DOM 文字的亂碼轉場。origin 有值時是從該字往外擴散的 hover 波。
  let scId = 0;
  function setText(el, text) { el._sc = ++scId; el.dataset.t = text; el.textContent = text; }
  function scramble(el, text, o = {}) {
    text = text ?? el.dataset.t ?? el.textContent;
    el.dataset.t = text;
    const id = ++scId; el._sc = id;
    // lock：亂碼的字寬跟原字不同，元素寬度會變；按鈕剛好在換行邊緣時會被擠到下一行、離開滑鼠又跳回來，一直來回跳。轉場期間把寬度固定住
    if (el._lockW != null) { el.style.width = el._lockW; el.style.overflow = el._lockO; el.style.whiteSpace = el._lockS; el._lockW = null; }
    if (reduced) { el.textContent = text; return; }
    if (o.lock) { el._lockW = el.style.width; el._lockO = el.style.overflow; el._lockS = el.style.whiteSpace; el.style.width = el.getBoundingClientRect().width + 'px'; el.style.overflow = 'hidden'; el.style.whiteSpace = 'nowrap'; }
    const unlock = () => { if (el._lockW != null) { el.style.width = el._lockW; el.style.overflow = el._lockO; el.style.whiteSpace = el._lockS; el._lockW = null; } };
    const cs = cells(text), n = Math.max(1, cs.length);
    const dur = o.dur || 520, t0 = performance.now(), origin = o.origin;
    el._scUntil = t0 + dur + 20;   // 亂碼轉場中：別的效果（跑馬燈）先別動這個元素
    const wave = origin != null;
    const th = cs.map((c, i) => wave ? Math.abs(i - origin) / n * 0.6 : hash01(i * 3.7 + (o.seed || 1)) * 0.55 + i / n * 0.25);
    const hold = wave ? 0.18 : 0.22;
    const tick = now => {
      if (el._sc !== id) return;
      const p = (now - t0) / dur;
      if (p >= 1) { el.textContent = text; unlock(); return; }
      let s = '';
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i], a = th[i];
        const real = wave ? (p < a || p >= a + hold) : p >= a + hold;
        if (real || c.ch === ' ') s += c.ch;
        else { s += garbChar(i * 17 + id, now); if (c.w === 2) s += garbChar(i * 17 + id + 5, now); }
      }
      el.textContent = s;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // 事件匯流排：遊戲邏輯只說「發生了什麼」（task:start、portal:warp…），
  // 聲音、特效等反應各自訂閱，彼此不用知道對方存在。
  const subs = new Map();
  function on(type, fn) { if (!subs.has(type)) subs.set(type, new Set()); subs.get(type).add(fn); return () => subs.get(type).delete(fn); }
  function emit(type, data) {
    for (const k of [type, '*']) for (const fn of subs.get(k) || []) { try { fn(data, type); } catch (err) { console.error(err); } }
  }

  Object.assign(WS, { on, emit, BG, BGS, TONE, col, GARB, hash01, garbChar, ease, cells, cellWidth, clip, reduced, scramble, setText });
})();
