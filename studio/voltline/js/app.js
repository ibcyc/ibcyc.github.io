'use strict';
/*
  畫面、操作、充電座流程、倉庫、指令。
  其他檔案各管一件事：core 共用工具與事件匯流排、store 資料、sim 物理、
  audio 合成器、sfx 事件→聲音、undo 復原機制、clockface 時鐘外觀。
  這裡發生事情時用 fire('類別:動作') 廣播，不直接呼叫聲音。
*/
(() => {
  const { col, garbChar, hash01, ease, cells, scramble, setText, reduced, BGS } = WS;
  const store = WS.store, sim = WS.sim;
  store.load();

  const $ = id => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d'), stage = $('stage'), cui = $('cui');
  const MONO = (getComputedStyle(document.documentElement).getPropertyValue('--mono') || '').trim() || 'monospace';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // 這裡只發出「發生了什麼」的事件；要配什麼聲音由 js/sfx.js 決定
  const fire = WS.emit;
  const hashStr = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) % 100003; return h; };
  const short = (t, n = 28) => { const a = [...String(t)]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : String(t); };
  const st = () => store.station();
  const cam = () => st().camera;
  const BAT = '[||||||||||]l';
  Object.assign(WS.TONE, {
    steel: [148, 169, 182], enamel: [225, 238, 239], graphite: [80, 99, 114],
    mineral: [255, 144, 79], violet: [194, 153, 255], amethyst: [134, 98, 202],
    mint: [99, 245, 180], glow: [255, 206, 104]
  });
  const NAMES = { comb: '電池組合器', frame: '脈波框架', beacon: '成就燈塔', pad: '夾取平臺', rail: '平臺', claw: '夾子', filt: '篩選器', fbat: '假電池', fe: '假能量塊', stand: '展示架', det: '通量偵測模塊', rocket: '火箭炮', button: '按鈕', monitor: '監測器', fx: '效果生成器', gen: '生成器', box: '箱子', boost: '加速模塊', catapult: '彈射器', lift: '升降機', text: '文字', clock: '時鐘', axle: '轉軸', motor: '馬達', belt: '輸送帶', outlet: '派發點', charger: '充電座', portal: '傳送門', rock: '石頭' };
  const FE_G = '[<+>]';
  // 時鐘：外框 21×5，裡面是三列高的七段數字 MM:SS（超過一小時改成 時:分）
  const { W: CLK_W, H: CLK_H } = WS.clockface;
  // 顯示用的完整名稱：c1 → 充電座 1、m2 → 馬達 2
  const pname = p => { if (p.type === 'catapult') return `彈射器 ${parseInt(String(p.id).slice(1), 10) || ''} ${p.role === 'L' ? '發射台' : '落點'}`; if (p.type === 'portal') return `傳送門 ${parseInt(String(p.id).slice(1), 10) || ''} ${p.color === 'blue' ? '藍' : '橘'}`; const n = String(p.id).replace(/^\D+/, ''); return `${NAMES[p.type] || p.type}${n ? ' ' + n : ''}`; };
  const DIR = { 1: '正轉 →', '-1': '反轉 ←', 0: '停止' };
  const PDIR_T = ['往右 →', '往下 ↓', '往左 ←', '往上 ↑'];
  const TEXT_COLORS = [['hi', '白'], ['rain', '灰'], ['blue', '藍'], ['green', '綠'], ['yellow', '黃'], ['orange', '橘'], ['red', '紅']];
  const PRI = store.PRI, PRI_W = [1, 2, 4, 8];
  const bangs = n => '!'.repeat(n);
  const { CH_W, CH_H, SLOTS } = store;
  // 插槽中心欄：一顆在正中間，兩顆左右對稱，三顆才是原本的排法
  const SLOT_OFF = { 1: [0], 2: [-3, 3], 3: [-5, 0, 5] };
  const slotCount = c => c.slots.filter(Boolean).length;
  const slotX = (c, i) => { const n = Math.max(i + 1, slotCount(c)); return c.x + 8 + SLOT_OFF[Math.min(3, n)][i]; };
  // 電池都往前擠，數字永遠是 1..n；位置變了就讓全部電池用亂碼重新長出來
  function compact(c) {
    const order = c.slots.map((x, i) => i).filter(i => c.slots[i]);
    const map = {}; order.forEach((o, n) => { map[o] = n; });
    const moved = order.some((o, n) => o !== n);
    c.slots = order.map(o => c.slots[o]).concat(Array(SLOTS - order.length).fill(null));
    if (S.evict && S.evict.c === c.id) S.evict.cand = S.evict.cand.filter(o => o in map).map(o => map[o]);
    reflow(c, moved);
  }
  function reflow(c) {  // 電池位置改變：全部用亂碼重新長出來
 const now = performance.now(); c.slots.forEach((x, i) => { if (x) S.slotFx[c.id + i] = now; }); }

  const S = {
    sel: null, hover: null, hoverT0: 0, hx: 0, hy: 0, mouse: null,
    drag: null, placing: null, justDragged: false, link: null, linkMode: false,
    tab: 'tasks', open: new Set(), delConfirm: null,
    ghosts: [], streaks: [], born: {}, pulse: null, evict: null, ejectQ: [], flash: {}, slotFx: {},
    fs: 13, cw: 8, chh: 15, ox: 0, oy: 0, vw: 0, vh: 0, W: 0, H: 0, dpr: 1, rain: [], rcols: 0, rrows: 0,
    rxAt: {}, rxFx: {}, monN: {}, txFx: {}, detName: {}, filtFx: {}, filtHit: null, clawPick: null, snapFx: null, standFx: {}, detIn: {}, detLast: {}, detFx: {}, detN: {}, ruleN: {}, ruleFx: {}, whSig: '', inSig: '', inSelId: '', cuiSig: '', last: performance.now(), uiT: 0, tmT: 0, panel: null, hist: [], hi: -1
  };

  /* ---------- 格子與視角 ---------- */
  function layout() {
    S.dpr = Math.min(2, window.devicePixelRatio || 1);
    S.W = innerWidth; S.H = innerHeight;
    cv.width = Math.round(S.W * S.dpr); cv.height = Math.round(S.H * S.dpr);
    metrics();
    S.rcols = Math.ceil(S.W / S.cw) + 1; S.rrows = Math.ceil(S.H / S.chh) + 1;
    S.rain = Array.from({ length: Math.round(st().grid.cols * 0.16) }, () => drop(true));
    updateOrigin(); keepView();
  }
  // 視窗或面板改變大小：把「使用者最後看著的畫面中心」放回中間。
  // 中心只在使用者自己平移、縮放時更新（tickView），視窗變小時被夾住的位置不會被記成新的中心，
  // 所以縮小再放大會回到原本的位置。
  const viewCenter0 = () => ({ x: cam().x + S.vw / S.cw / 2, y: cam().y + S.vh / S.chh / 2 });
  const camSig = () => { const c = cam(); return c.x + ',' + c.y + ',' + c.z + ',' + st().id; };
  // 記住的是「畫面中心」（存在 camera.cx / cy），不是左上角：換了視窗大小再打開，看到的還是同一個地方
  function setAnchor(a) {
    S.anchor = { x: a.x, y: a.y, st: st().id };
    const c = cam(), x = Math.round(a.x * 100) / 100, y = Math.round(a.y * 100) / 100;
    if (c.cx !== x || c.cy !== y) { c.cx = x; c.cy = y; store.dirty(); }
  }
  function keepView() {
    if (!S.anchor || S.anchor.st !== st().id) {
      const c = cam(), g = st().grid;
      // 還沒記過中心（第一次打開、或是舊版只存了左上角）：對準零件的中間，沒有零件就對準整個場景的中間
      setAnchor(Number.isFinite(c.cx) && Number.isFinite(c.cy) ? { x: c.cx, y: c.cy } : partsCenter() || { x: g.cols / 2, y: g.rows / 2 });
    }
    const c = cam(), g = st().grid, vc = S.vw / S.cw, vr = S.vh / S.chh;
    // 整個場景塞得進畫面的方向：直接放正中間
    c.x = (vc >= g.cols + 8 ? g.cols / 2 : S.anchor.x) - vc / 2;
    c.y = (vr >= g.rows + 6 ? g.rows / 2 : S.anchor.y) - vr / 2;
    clampCam(); S.camSig = camSig(); S.kvW = S.vw; S.kvH = S.vh;
  }
  function tickView() {
    // 相機被別的地方改了（平移、縮放、Home 置中、載入）→ 那就是新的中心
    if (S.camSig !== camSig() && S.vw > 0) { setAnchor(viewCenter0()); S.camSig = camSig(); }
  }
  // 字級跟著視窗大小走，再乘上縮放（Ctrl + 滾輪）
  function metrics() {
    const base = clamp(Math.round(Math.min(S.W, S.H * 1.6) / 68 * 2) / 2, 12, 16);
    S.fs = Math.round(base * (cam().z || 1) * 2) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `${S.fs}px ${MONO}`;
    S.cw = ctx.measureText('0').width || S.fs * 0.6; S.chh = Math.round(S.fs * 1.12);
  }
  function updateOrigin() {
    const r = stage.getBoundingClientRect(); S.ox = r.left; S.oy = r.top; S.vw = r.width; S.vh = r.height;
    // 零件設定框以整個視窗置中，高度跟場景頂端對齊
    const top = Math.round(r.top + 8) + 'px'; if (S.inspTop !== top) { S.inspTop = top; document.documentElement.style.setProperty('--insp-top', top); }
    // 頁面被瀏覽器外掛（書籤列之類）往下推的時候：左上的通知、窄視窗的任務抽屜也跟著往下
    const dy = Math.max(0, Math.round($('app').getBoundingClientRect().top)) + 'px'; if (S.appDy !== dy) { S.appDy = dy; document.documentElement.style.setProperty('--app-dy', dy); }
  }
  new ResizeObserver(() => { updateOrigin(); }).observe(stage);
  function clampCam() {
    // 永遠可以平移，只是不能把整個世界拖出畫面
    const c = cam(), g = st().grid, vc = S.vw / S.cw, vr = S.vh / S.chh;
    c.x = clamp(c.x, Math.min(-6, g.cols - vc + 6) - vc / 2, Math.max(-6, g.cols - vc + 6) + vc / 2);
    c.y = clamp(c.y, Math.min(-4, g.rows - vr + 2) - vr / 2, Math.max(-4, g.rows - vr + 2) + vr / 2);
  }
  const sx = x => S.ox + (x - cam().x) * S.cw;
  const sy = y => S.oy + (y - cam().y) * S.chh;
  const toCell = e => ({ x: (e.clientX - S.ox) / S.cw + cam().x, y: (e.clientY - S.oy) / S.chh + cam().y });

  function glyphPx(ch, cx, cy, color, halo = true) {
    if (S.blasts && S.blasts.length && !S.noDmg) { const D = dmgPx(cx, cy); if (D) { ch = D.ch; color = D.color; cx += D.dx; cy += D.dy; } }
    if (halo) ctx.strokeText(ch, cx, cy);
    ctx.fillStyle = color; ctx.fillText(ch, cx, cy);
  }
  function put(x, y, ch, tone, k, w = 1, halo = true) { glyphPx(ch, sx(x + w / 2), sy(y + 0.5), col(tone, k), halo); }

  /* ---------- 背景：虛空上方的字流 ---------- */
  // 字只在世界底部的虛空上方出現，越接近虛空越亮、越快，像被吸進去
  const FLOW_H = 12;
  function drop(init) {
    const g = st().grid, top = g.rows - 3 - FLOW_H;
    return { x: Math.floor(Math.random() * g.cols), y: init ? top + Math.random() * (FLOW_H + 3) : top - Math.random() * 6, v: 1.5 + Math.random() * 2.5, len: 2 + Math.floor(Math.random() * 4), s: Math.floor(Math.random() * 9999) };
  }
  function drawFlow(now, dt, x0, x1) {
    const g = st().grid, vy = g.rows - 3;
    for (const d of S.rain) {
      if (!reduced) { const near = clamp(1 - (vy - d.y) / FLOW_H, 0, 1); d.y += (d.v + near * near * 9) * dt; }
      if (d.y - d.len > g.rows) { Object.assign(d, drop(false)); continue; }
      if (d.x < x0 - 1 || d.x > x1) continue;
      for (let j = 0; j < d.len; j++) {
        const row = Math.floor(d.y) - j; if (row >= vy) continue;
        const near = clamp(1 - (vy - row) / FLOW_H, 0, 1);
        if (near <= 0) break;
        const k = (j === 0 ? 0.36 : 0.2 * (1 - j / d.len)) * near;
        put(d.x, row, garbChar(d.s + row * 7, now), 'rain', k, 1, false);
      }
    }
  }

  /* ---------- 背景：漣漪 ---------- */
  // 充電中每 1.8 秒從那顆電池擴散一圈淡藍；完成子任務一圈亮的；電池充滿一圈大的綠色
  S.ripples = []; S.rpT = {}; S.noise = {}; S.boxFx = {}; S.catFx = {}; S.genFx = {};
  function ripple(x, y, kind) {
    if (reduced) return;
    const K = { charge: { r: 7, dur: 1300, tone: 'blue', k: 0.24 }, done: { r: 15, dur: 1500, tone: 'hi', k: 0.42 }, full: { r: 26, dur: 2100, tone: 'green', k: 0.55 }, pin: { r: 4, dur: 650, tone: 'blue', k: 0.45 }, pout: { r: 4, dur: 650, tone: 'orange', k: 0.45 }, alarm: { r: 24, dur: 1900, tone: 'gold', k: 0.55 } }[kind];
    S.ripples.push({ x, y, t0: performance.now(), ...K, seed: Math.floor(Math.random() * 9999) });
    if (S.ripples.length > 12) S.ripples.shift();
  }
  function drawRipples(now) {
    const asp = S.chh / S.cw;
    for (const w of S.ripples) {
      const p = (now - w.t0) / w.dur; if (p >= 1) { w.dead = true; continue; }
      const r = w.r * (1 - (1 - p) * (1 - p)), k = w.k * (1 - p);
      const ry = r / asp;
      for (let y = Math.floor(w.y - ry - 1); y <= Math.ceil(w.y + ry + 1); y++) {
        for (let x = Math.floor(w.x - r - 1); x <= Math.ceil(w.x + r + 1); x++) {
          const dist = Math.hypot(x + 0.5 - w.x, (y + 0.5 - w.y) * asp);
          const band = Math.abs(dist - r);
          if (band > 0.9) continue;
          put(x, y, garbChar(w.seed + x * 31 + y * 17, now), w.tone, k * (1 - band / 0.9), 1, false);
        }
      }
    }
    S.ripples = S.ripples.filter(w => !w.dead);
  }

  /* ---------- 電池與子任務膠囊 ---------- */
  // 立著的電池：把 "[||||||||||]l" 轉成沿法線方向，"[" 貼地、"l" 是頂端；從底部往上充
  // 過了截止時間還沒充滿：外殼慢慢生鏽。剛過期就有一點，三天後全部鏽掉
  const RUST = '%#&~';
  function rustOf(t, nowMs = Date.now()) {
    if (t && t.rust) return t.achievedAt ? 0 : 0.7;   // 勾了「生鏽」：測試用
    if (!t || !t.due || store.full(t) || t.achievedAt) return 0;
    const over = nowMs - Date.parse(t.due);
    return over > 0 ? Math.min(1, 0.18 + over / (72 * 3600e3) * 0.82) : 0;
  }
  // 第 i 格有沒有鏽、鏽成什麼字（同一個任務每次都鏽在同樣的地方，偶爾閃一下亂碼）
  function rustCell(t, rust, i, now) {
    if (!rust) return null;
    const h = hash01(hashStr(t.id) + i * 5.7);
    if (h >= rust) return null;
    if (!reduced && ((now / 1000 + h * 17) % 5) < 0.12) return garbChar(i * 11 + 3, now);
    return RUST[Math.floor(hash01(i * 3.3 + hashStr(t.id)) * RUST.length)];
  }
  function drawBattery(ax, ay, nx, ny, t, now, o = {}) {
    // o.pow：燈塔電量用掉一些的電池，格子改成顯示燈塔電量（黃色）
    const pw = o.pow != null && o.pow < 1, lv = pw ? Math.ceil(o.pow * 10) : t ? store.level(t) : 0, full = !pw && t ? store.full(t) : false, rust = rustOf(t);
    const fl = t && S.flash[t.id];
    // 方向朝左（往右上斜的輸送帶）：整個轉半圈再倒著排，字才不會上下顛倒
    const flip = nx < -1e-6;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.atan2(ny, nx) + (flip ? Math.PI : 0));
    for (let i = 0; i < 13; i++) {
      let ch = BAT[i], tone, k;
      if (i >= 1 && i <= 10) {
        const f = i - 1 < lv;
        tone = full ? 'green' : f ? (pw ? 'yellow' : 'hi') : 'rain'; k = f ? 1 : 0.22;
        if (o.chg != null && i - 1 === lv) { tone = 'blue'; k = 0.95; if (!reduced) ch = garbChar(o.chg, now); }
        if (fl && f && i - 1 >= fl.from && now < fl.until) ch = garbChar(i * 13 + 7, now);
      } else { tone = o.sel ? 'gold' : full ? 'green' : 'text'; k = 0.85; }
      const rc = rustCell(t, rust, i, now);
      if (rc && !(o.chg != null && i - 1 === lv)) { ch = rc; tone = o.sel ? 'gold' : (i >= 1 && i <= 10 && i - 1 < lv) ? 'orange' : 'brown'; k = 0.9; }
      k *= o.k ?? 1;
      const th = hash01((o.seed || 1) + i * 3.1) * 0.6;
      if (o.born != null) { const p = (now - o.born) / 420; if (p < 1) { if (p < th) continue; if (p < th + 0.32) ch = garbChar((o.seed || 1) + i, now); } }
      if (o.dissolve != null) { if (o.dissolve > th + 0.35) continue; if (o.dissolve > th) ch = garbChar((o.seed || 1) + i, now); }
      glyphPx(ch, (flip ? -1 : 1) * (i + 0.5) * S.cw, 0, col(tone, k));
    }
    ctx.restore();
  }
  function capsuleText(it) {
    const t = store.task(it.task), sb = store.sub(t, it.sub);
    return '|[🗲 ' + (t && sb ? `${t.title} · ${sb.title}` : '?') + ']|';
  }
  // 平常是 "|[🗲]|"，hover 時從中間展開成名稱
  function drawCapsule(cx, cy, tx, ty, it, now, o = {}) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(ty, tx));
    const open = o.open, seed = hashStr(it.id);
    const cs = cells(open ? capsuleText(it) : '|[🗲]|');
    const W = cs.reduce((a, c) => a + c.w, 0), mid = W / 2;
    const p = reduced || o.sel ? 9 : (now - S.hoverT0) / 260;
    let x = -W * S.cw / 2, acc = 0;
    cs.forEach((c, i) => {
      const center = acc + c.w / 2; acc += c.w;
      let ch = c.ch;
      const bolt = i === 2, edge = i < 3 || i >= cs.length - 2;
      if (open && !edge) { const d = Math.abs(center - mid) / mid; if (p < d) { x += c.w * S.cw; return; } if (p < d + 0.25) ch = garbChar(seed + i, now); }
      const th = hash01(seed + i * 3.1) * 0.6;
      if (o.born != null) { const q = (now - o.born) / 420; if (q < 1) { if (q < th) { x += c.w * S.cw; return; } if (q < th + 0.32) ch = garbChar(seed + i, now); } }
      if (o.dissolve != null) { if (o.dissolve > th + 0.35) { x += c.w * S.cw; return; } if (o.dissolve > th) ch = garbChar(seed + i, now); }
      let tone = bolt ? 'yellow' : edge ? (o.sel ? 'gold' : 'text') : 'hi';
      // 過期的子任務膠囊：外殼也會鏽（展開的名稱不鏽，才看得清楚）
      const rc = edge && !bolt && ch === c.ch ? rustCell(store.task(it.task), rustOf(store.task(it.task)), i + 20, now) : null;
      if (rc) { ch = rc; if (!o.sel) tone = 'brown'; }
      glyphPx(ch, x + (ch === c.ch ? c.w : 1) * S.cw / 2, 0, col(tone, (edge && !bolt ? 0.85 : 1) * (o.k ?? 1)));
      x += c.w * S.cw;
    });
    ctx.restore();
  }
  // 三塊等寬的色條，方向跟著輸送帶走。
  function mineralSquare(cx, cy, tx, ty, now, o) {
    const d = S.dpr, strip = Math.max(1,Math.round(S.chh*d/3));
    const side = 3*strip, start = -Math.floor(side/2);
    const tone = o.sel ? 'gold' : 'mineral';
    ctx.save();
    ctx.setTransform(tx,ty,-ty,tx,Math.round(cx*d),Math.round(cy*d));
    if (!reduced && o.born != null) ctx.globalAlpha *= clamp((now-o.born)/320,0,1);
    if (o.dissolve != null) ctx.globalAlpha *= 1-clamp(o.dissolve,0,1);
    for(let i=0;i<3;i++) {
      ctx.fillStyle = col(tone,1-i*.2);
      ctx.fillRect(start+i*strip,start,strip,side);
    }
    ctx.restore();
  }
  function drawRock(cx, cy, tx, ty, it, now, o = {}) {
    if (!it.fe) return mineralSquare(cx, cy, tx, ty, now, o);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(ty, tx));
    const seed = hashStr(it.id);
    const G = FE_G;
    for (let i = 0; i < G.length; i++) {
      let ch = G[i]; const th = hash01(seed + i * 3.1) * 0.6;
      if (o.born != null) { const q = (now - o.born) / 420; if (q < 1) { if (q < th) continue; if (q < th + 0.32) ch = garbChar(seed + i, now); } }
      if (o.dissolve != null) { if (o.dissolve > th + 0.35) continue; if (o.dissolve > th) ch = garbChar(seed + i, now); }
      const tone = o.sel ? 'gold' : i === 2 ? 'yellow' : 'orange';
      glyphPx(ch, (i - 2) * S.cw, 0, col(tone, i === 2 ? 1 : 0.8));
    }
    ctx.restore();
  }
  // 名稱用亂碼轉換出現
  function drawLabel(text, cx, cy, now, t0) {
    const cs = cells(text), W = cs.reduce((a, c) => a + c.w, 0), p = (now - t0) / 320;
    let x = cx - W * S.cw / 2;
    cs.forEach((c, i) => {
      let ch = c.ch;
      if (!reduced && p < hash01(i * 7.7 + 3) * 0.55 + 0.3) ch = garbChar(i * 13 + 5, now);
      if (ch !== ' ') glyphPx(ch, x + (ch === c.ch ? c.w : 1) * S.cw / 2, cy, col('hi', 1));
      x += c.w * S.cw;
    });
  }
  // 物件在螢幕上的位置與朝向。法線永遠朝上（直的輸送帶朝左）
  // 垂直輸送帶上的東西：維持正立，掛在帶子的「表面」那一側：
  // 往下流（例如 右 → 下 的轉角）表面轉到右邊；往上流就在左邊。
  const VSHIFT = { battery: 1, rock: 3.5, sub: 4 };
  function itemGeo(it, geo) {
    let tx = 1, ty = 0;
    const G = it.belt && geo.get(it.belt);
    if (G && Math.abs(G.x1 - G.x0) < 0.3) {
      // 電池橫躺在左邊（字是正的），不會從上下的轉軸戳出去
      const sd = G.r > 0 ? -1 : 1;
      if (it.kind === 'battery') { const ax = sx(it.x) + sd * 0.6 * S.cw, ay = sy(it.y) + 0.5 * S.chh; return { ax, ay, nx: sd, ny: 0, tx: 0, ty: 1, cx: ax, cy: ay }; }
      const ax = sx(it.x) + sd * (VSHIFT[it.kind] || 4) * S.cw, ay = sy(it.y) + (it.kind === 'battery' ? 0 : it.kind === 'rock' ? 0.5 : 0.55) * S.chh;
      return { ax, ay, nx: 0, ny: -1, tx: 1, ty: 0, cx: ax, cy: ay - 0.55 * S.chh };
    }
    if (G) { const dx = (G.x1 - G.x0) * S.cw, dy = (G.y1 - G.y0) * S.chh, l = Math.hypot(dx, dy) || 1; tx = dx / l; ty = dy / l; }
    let nx = ty, ny = -tx;
    if (ny > 1e-6 || (Math.abs(ny) <= 1e-6 && nx > 0)) { nx = -nx; ny = -ny; }
    const lift = G ? 0.5 * S.chh : 0;
    const ax = sx(it.x) + nx * lift, ay = sy(it.y) + ny * lift;
    return { ax, ay, nx, ny, tx, ty, cx: ax + nx * 0.55 * S.chh, cy: ay + ny * 0.55 * S.chh };
  }
  function geoMap() {
    const s = st(), pw = sim.power(s), m = new Map();
    for (const b of s.parts) if (b.type === 'belt') { const G = sim.geo(s, b, pw); if (G) m.set(b.id, G); }
    return { pw, m };
  }

  /* ---------- 零件外觀 ---------- */
  function line(x0, y0, x1, y1) {
    const pts = []; let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), ix = x0 < x1 ? 1 : -1, iy = y0 < y1 ? 1 : -1, err = dx + dy, x = x0, y = y0;
    for (let n = 0; n < 2000; n++) { pts.push([x, y]); if (x === x1 && y === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x += ix; } if (e2 <= dx) { err += dx; y += iy; } }
    return pts;
  }
  function beltCells(b, G, now) {
    const s = st(), A = sim.byId(s, G.a0), B = sim.byId(s, G.a1), L = [];
    const pts = line(A.x, A.y, B.x, B.y);
    const ang = Math.atan2((B.y - A.y) * S.chh, (B.x - A.x) * S.cw) * 180 / Math.PI;
    const base = Math.abs(ang) <= 22.5 ? '=' : Math.abs(ang) >= 67.5 ? '|' : ang > 0 ? '\\' : '/';
    const vert = Math.abs(ang) >= 67.5;
    // 箭頭看實際流向（P0/P1 只照 x 排，陡的斜帶 P1 可能在下面）
    const fdx = (G.x1 - G.x0) * G.r, fdy = (G.y1 - G.y0) * G.r;
    const chev = vert ? (fdy < 0 ? '^' : 'v') : (fdx > 0 ? '>' : '<');
    const n = pts.length - 1, sh = Math.floor(now / 1000 * store.state.settings.beltSpeed * (G.k || 1) * G.r * n / G.L);
    for (let i = 1; i < n; i++) {
      const [x, y] = pts[i];
      if (G.r && ((i - sh) % 4 + 4) % 4 === 0) L.push({ x, y, ch: chev, tone: 'blue', k: 0.95, main: false, w: 1 });
      else L.push({ x, y, ch: base, tone: 'text', k: 0.7, main: true, w: 1 });
    }
    return L;
  }
  // 時鐘現在要顯示什麼：連接了就同步那顆電池正在跑的時間，沒連接就是倒數
  function clockState(p, nowMs = Date.now()) {
    if (p.link) {
      // 同步：標籤只寫任務名稱（藍色和連線已經看得出是同步）
      const t = store.task(p.link), so = t && slotOf(t.id), name = t ? t.title : '?';
      if (!so) return { sec: null, tone: 'rain', label: name, run: false };
      const sl = so.sl, run = sl.state === 'active' && !!sl.startedAt;
      return { sec: run ? Math.floor((nowMs - sl.startedAt) / 1000) : 0, tone: run ? 'blue' : 'text', label: name, run, since: run ? sl.startedAt : null, so };
    }
    const rem = p.state === 'run' ? Math.max(0, (p.endAt - nowMs) / 1000) : p.state === 'done' ? 0 : p.state === 'pause' ? p.remain : p.dur;
    const urgent = p.state === 'run' && rem <= 10;
    return {
      sec: Math.ceil(rem - 1e-6), count: true, frac: rem / p.dur, run: p.state === 'run', done: p.state === 'done', paused: p.state === 'pause', urgent, endAt: p.endAt,
      tone: p.state === 'done' ? 'gold' : urgent ? 'yellow' : p.state === 'run' ? 'hi' : 'text',
      label: `倒數 ${Math.round(p.dur / 60)} 分${p.state === 'pause' ? ' · 暫停' : ''}`
    };
  }
  // 時鐘外觀（七段數字、翻牌動畫、外框）在 js/clockface.js；這裡只負責算出要顯示的狀態
  const clockCells = (p, now, add) => WS.clockface.render(add, p.x, p.y, clockState(p), p.id, hashStr(p.id), now);
  // 升降機：兩條輸送帶之間的井道。兩側是軌道，中間的箭頭往運送方向一格一格流動，
  // 平台平常停在接貨那一端微微發亮；載著東西時跟著東西走，兩端冒火花。
  function liftCells(p, now, add, gm) {
    const { T, B } = sim.liftBelts(st(), p, gm ? gm.m : null);
    if (!T || !B) { add(p.x, p.y, '[', 'text', 0.8, true); add(p.x + 1, p.y, '^', 'blue', 1, true); add(p.x + 2, p.y, ']', 'text', 0.8, true); return; }
    const up = p.dir !== 'down', x0 = p.x, x1 = p.x + p.w - 1, bad = !liftSpan(p);
    const carry = st().items.filter(i => i.lift && i.lift.e === p.id);
    const row = (G, x) => Math.round(sim.yAt(G, x + 0.5) - 0.5);
    const ph = reduced ? 0 : Math.floor(now / 150 * sim.liftMul(st(), p)), busy = carry.length > 0;
    for (let x = x0; x <= x1; x++) {
      const yt = row(T, x), yb = row(B, x), rail = x === x0 || x === x1;
      for (let y = yt + 1; y < yb; y++) {
        if (rail) { add(x, y, '|', bad ? 'yellow' : 'text', 0.6, true); continue; }
        if ((x - x0) % 2 === 1 && ((up ? y + ph : y - ph) % 3 + 3) % 3 === 0) add(x, y, up ? '^' : 'v', bad ? 'yellow' : 'blue', busy ? 0.75 : 0.32);
      }
      // 軌道兩端直接疊在上下兩條輸送帶上（[ 和 ] 夾住帶子），看起來井道是從帶子到帶子
      if (rail) { const ch = x === x0 ? '[' : ']'; add(x, yt, ch, bad ? 'yellow' : 'text', 0.8, true); add(x, yb, ch, bad ? 'yellow' : 'text', 0.8, true); }
    }
    // 平台：平常就疊在接貨那條輸送帶上（東西走到正中間就被托起來）
    const plat = y => {
      for (let x = x0; x <= x1; x++) {
        const end = x === x0 || x === x1;
        add(x, y, end ? (x === x0 ? '[' : ']') : '=', busy ? 'hi' : 'blue', busy ? 1 : 0.55 + 0.2 * Math.sin(now / 380), true);
      }
      if (busy && !reduced) { add(x0 - 1, y, garbChar(x0 * 3 + y, now), 'blue', 0.7); add(x1 + 1, y, garbChar(x1 * 5 + y, now), 'blue', 0.7); }
    };
    const mx = Math.floor((x0 + x1) / 2), yt = row(T, mx), yb = row(B, mx), home = up ? yb : yt;
    if (busy) for (const it of carry) plat(Math.floor(it.y));
    else if (p._rt > 0 && p._rdur) {
      // 空平台回程
      const k = 1 - p._rt / p._rdur, q = k * k * (3 - 2 * k);
      plat(Math.floor(p._ry0 + (p._ry1 - p._ry0) * q));
    } else plat(home);
  }
  // 箱子：上面是漏斗形的開口，裡面一個字一個東西；東西多了箱子往上、往兩邊長大
  const BOX_G = { battery: '#', sub: '@', rock: 'o', cube: '&' };
  // 箱子開關：開著就一個一個放出去，關著就留在裡面；沒設定過的話，疊在派發點上或裝了篩選器的算開著
  const boxOpen = p => (p.gate ? p.gate === 'open' : !!(sim.boxOutlet(st(), p) || boxFilter(p)));
  function rowAt(add, x, y, chars, tone, k = 1, main = true) {
    for (const ch of chars) { if (ch !== ' ') add(x, y, ch, tone, k, main); x++; }
  }

  function boxCells(p, now, add) {
    const op = boxOpen(p), s = st(), its = s.items.filter(i => i.box === p.id).sort((a, b) => a.bt - b.bt), n = its.length, G = sim.boxGeo(p, n);
    if (p._lv == null) p._lv = G.L;
    if (G.L !== p._lv) { S.boxFx[p.id] = { t: now, up: G.L > p._lv }; if (G.L > p._lv) { fire('box:grow', { p }); ripple(p.x + 0.5, G.top + 1, 'pout'); } p._lv = G.L; }
    const fx = S.boxFx[p.id], fp = fx ? (now - fx.t) / 420 : 9;
    const B = [];
    const edge = (x, y, ch, tone = 'steel') => B.push(add(x, y, ch, tone, 1, true));
    for (let x = G.left; x <= G.right; x++) {
      if (x === G.left) edge(x, G.top, '┌');
      else if (x === G.right) edge(x, G.top, '┐');
      else if (x === G.left + 1) edge(x, G.top, '\\', 'hi');
      else if (x === G.right - 1) edge(x, G.top, '/', 'hi');
      edge(x, G.bottom, x === G.left ? '└' : x === G.right ? '┘' : '─', op ? 'mint' : 'steel');
    }
    for (let y = G.top + 1; y < G.bottom; y++) { edge(G.left, y, '│'); edge(G.right, y, '│'); }
    // 數量寫在箱底中間
    const count = String(n), left = p.x - Math.floor(count.length / 2);
    rowAt(add, left, G.bottom, count, n >= sim.BOX_MAX ? 'yellow' : 'hi');
    its.forEach((it, j) => {
      const r = Math.floor(j / G.per), c = j % G.per, y = G.bottom - 1 - r; if (y <= G.top) return;
      const t = it.task && store.task(it.task), rust = it.kind !== 'rock' && rustOf(t);
      add(G.left + 1 + c * 2, y, it.fe ? '+' : BOX_G[it.kind] || '?', it.fe ? 'hi' : rust ? 'brown' : it.kind === 'battery' ? (store.full(t) ? 'mint' : 'hi') : it.kind === 'sub' ? 'blue' : it.kind === 'cube' ? 'glow' : 'mineral', 0.95);
    });
    // 出口：疊在派發點上就從派發點出去，不畫自己的
    if (!sim.boxOutlet(s, p)) {
      const ot = op ? 'mint' : 'graphite', ok = 1, om = p.out === 'left' ? add(G.left - 1, G.bottom, '<', ot, ok, true) : p.out === 'right' ? add(G.right + 1, G.bottom, '>', ot, ok, true) : add(p.x, G.bottom + 1, 'v', ot, ok * 0.9, true);
      om.keep = true;
    }
    // 剛變大：外框整圈亂碼閃一下、四個角外面冒火花
    if (fp < 1 && !reduced) {
      B.forEach((c, i) => { if (hash01(i * 7.3 + Math.floor(now / 50)) < 0.85 * (1 - fp)) c.ch = garbChar(i * 13 + p.x, now); });
      if (fx.up) for (const [x, y] of [[G.left - 1, G.top - 1], [G.right + 1, G.top - 1], [G.left - 1, G.bottom + 1], [G.right + 1, G.bottom + 1]]) add(x, y, garbChar(x * 3 + y, now), 'hi', 0.8 * (1 - fp));
    }
    const pulse = S.boxFx[p.id + 'o'], pp = pulse ? (now - pulse) / 300 : 9;
    if (pp < 1 && !reduced) add(p.x, G.top + 1, garbChar(p.x * 5, now), 'hi', 0.9);
  }
  // 加速模塊：[2x] [16x] [.5x]；有接上而且在轉的時候，兩側照倍率冒藍色火花
  const mulText = m => (m === 0.5 ? '.5' : String(m)) + 'x';
  function boostHost(p) {
    const s = st();
    if (p.lift) { const e = sim.byId(s, p.lift); return e ? { kind: 'lift', e, on: true } : null; }
    if (p.gen) { const g = sim.byId(s, p.gen); return g ? { kind: 'gen', g, on: !g.off } : null; }
    if (p.claw) { const c = sim.byId(s, p.claw); return c ? { kind: 'claw', c, on: !!c._st && c._st !== 'idle' } : null; }
    const m = sim.partAt(s, 'motor', p.x, p.y - 1);
    return m ? { kind: 'motor', m, on: !!m.dir && !!sim.partAt(s, 'axle', m.x, m.y - 1) } : null;
  }
  function boostCells(p, now, add) {
    const t = '[' + mulText(p.mul) + ']', x0 = p.x - Math.floor((t.length - 1) / 2), h = boostHost(p), on = h && h.on;
    for (let j = 0; j < t.length; j++) {
      const br = j === 0 || j === t.length - 1;
      add(x0 + j, p.y, t[j], !h ? 'yellow' : br ? (on ? 'blue' : 'text') : (p.mul < 1 ? 'rain' : 'hi'), br ? 0.85 : 1, true);
    }
    if (on && !reduced) {
      const per = Math.max(60, 420 / p.mul), ph = Math.floor(now / per);
      if (ph % 2 === 0) add(ph % 4 === 0 ? x0 - 1 : x0 + t.length, p.y, garbChar(ph * 7 + p.x, now), 'blue', 0.7);
    }
  }
  // 生成器：11×3 的機器，左邊轉輪＋正在做的東西，右邊是放加速模塊的槽；出口跟派發點一樣可以轉
  const GEN_W = 11, GEN_MS = 2400, GEN_CAP = 120, GEN_FB_CAP = 30;
  const genBoost = p => st().parts.find(q => q.type === 'boost' && q.gen === p.id);
  const genEvery = p => { const b = genBoost(p); return GEN_MS / (b ? b.mul : 1); };
  const genBoostPos = g => ({ x: g.x + 7, y: g.y + 1 });
  function genCells(p, now, add) {
    const x = p.x, y = p.y, on = !p.off, fx = S.genFx[p.id], q = fx ? now - fx : 9999, edge = on ? 'text' : 'rain';
    add(x, y, '/', edge, 0.85, true); add(x + GEN_W - 1, y, '\\', edge, 0.85, true);
    add(x, y + 2, '\\', edge, 0.85, true); add(x + GEN_W - 1, y + 2, '/', edge, 0.85, true);
    for (let i = 1; i < GEN_W - 1; i++) { add(x + i, y, '=', edge, 0.7, true); add(x + i, y + 2, '=', edge, 0.7, true); }
    add(x, y + 1, '|', edge, 0.85, true); add(x + GEN_W - 1, y + 1, '|', edge, 0.85, true);
    // 轉輪：越快轉越快；停止時是 -
    const every = genEvery(p), k = on ? Math.min(1, (now - (p._gt || now)) / every) : 0;
    add(x + 2, y + 1, on && !reduced ? '|/-\\'[Math.floor(now / Math.max(40, every / 8)) % 4] : '-', on ? 'blue' : 'rain', 0.9, true);
    // 正在做的石頭：. → : → o，做好的瞬間亂碼一下
    add(x + 3, y + 1, q < 160 && !reduced ? garbChar(x * 7, now) : k < 0.34 ? '.' : k < 0.67 ? ':' : p.make === 'fb' ? 'n' : 'o', q < 160 ? 'yellow' : p.make === 'fb' ? 'green' : 'brown', on ? 0.95 : 0.5, true);
    if (!btnIn(p)) add(x + 5, y, '.', 'rain', 0.5);
    if (!genBoost(p)) { add(x + 6, y + 1, '[', 'rain', 0.6, true); add(x + 8, y + 1, ']', 'rain', 0.6, true); }
    const om = p.out === 'left' ? add(x - 1, y + 1, '<', 'hi', 1, true) : p.out === 'right' ? add(x + GEN_W, y + 1, '>', 'hi', 1, true) : add(x + 5, y + 2, 'v', 'hi', 0.95, true);
    om.keep = true;
    if (q < 160 && !reduced) { const ex = p.out === 'left' ? [x - 2, y + 1] : p.out === 'right' ? [x + GEN_W + 1, y + 1] : [x + 5, y + 3]; add(ex[0], ex[1], garbChar(x * 3 + 1, now), 'yellow', 0.8); }
  }
  function genExit(p) {
    return p.out === 'left' ? { x: p.x - 3, y: p.y + 1.5, vx: -6 } : p.out === 'right' ? { x: p.x + GEN_W + 3, y: p.y + 1.5, vx: 6 } : { x: p.x + 5.5, y: p.y + 3.5, vx: 0 };
  }
  let genSnd = 0;
  // 收到訊號（按鈕、監測器）：生成一個，或切換開始／停止
  function genSignal(p, now) {
    if (p.rxm !== 'flip') { genMake(p, now); return; }
    if (p.off) delete p.off; else p.off = true;
    p._gt = now; S.born[p.id] = now; store.dirty(); say(`${pname(p)} ${p.off ? '停止' : '開始'}`);
  }
  function tickGens(now) {
    const s = st(); let rocks = -1;
    for (const p of s.parts) if (p.type === 'gen') {
      if (p.off) { p._gt = now; continue; }
      if (p._gt == null) p._gt = now;
      if (now - p._gt < genEvery(p)) continue;
      if (p.make === 'fb') { p._gt = now; genMake(p, now); continue; }
      if (rocks < 0) rocks = s.items.filter(i => i.kind === 'rock').length;
      p._full = rocks >= GEN_CAP; p._gt = now;
      if (p._full) continue;
      genMake(p, now); rocks++;
    }
  }
  function genMake(p, now) {
    const s = st();
    if (p.make === 'fb') {   // 假電池：跟工具列的假電池一樣，只是從生成器出來、不會自動選取
      if (s.items.filter(isFake).length >= GEN_FB_CAP) { p._full = true; return; }
      p._full = false; const E = genExit(p), it = makeFake(E.x, E.y); it.vx = E.vx; it._tp = 0.2;
      S.genFx[p.id] = now; if (now - genSnd > 350) { genSnd = now; fire('gen:make', { it, p }); }
      return;
    }
    if (s.items.filter(i => i.kind === 'rock').length >= GEN_CAP) { p._full = true; return; }
    const E = genExit(p), it = { id: store.itemId(), kind: 'rock', ...(p.make === 'fe' ? { fe: true } : {}), task: null, sub: null, x: E.x, y: E.y, vx: E.vx, vy: 0, belt: null, s: null, ejected: null, _tp: 0.2 };
    s.items.push(it); S.born[it.id] = now; S.genFx[p.id] = now; store.dirty();
    if (now - genSnd > 350) { genSnd = now; fire('gen:make', { it, p }); }
  }
  /* ---------- 火箭炮、按鈕、監測器、效果（煙花）：純粹好看，不會真的破壞任何東西 ---------- */
  const RK_W = 7, FX_W = 5, MON_W = 7, ASP = sim.ASPECT;
  S.rockets = []; S.blasts = []; S.pfx = []; S.shells = []; S.sigs = []; S.btnFx = {}; S.rkFx = {}; S.monFx = {}; S.fxFx = {}; S.aim = null; S.broken = {};
  // 按鈕槽：火箭炮砲座正中間、效果生成器底座正中間
  const btnSlot = h => (h.type === 'rocket' ? { x: h.x + 3, y: h.y } : h.type === 'fx' ? { x: h.x + 2, y: h.y + 1 } : h.type === 'gen' ? { x: h.x + 5, y: h.y } : null);
  const hostOf = b => { const h = b.host && sim.byId(st(), b.host); return h && btnSlot(h) ? h : null; };
  const btnIn = h => st().parts.find(q => q.type === 'button' && q.host === h.id);
  const angCh = a => { const d = (((a * 180) / Math.PI) % 180 + 180) % 180; return d < 22.5 || d >= 157.5 ? '-' : d < 67.5 ? '\\' : d < 112.5 ? '|' : '/'; };
  const headCh = a => ['>', '\\', 'v', '/', '<', '\\', '^', '/'][Math.round(((((a * 180) / Math.PI) % 360) + 360) % 360 / 45) % 8];
  // 砲管從按鈕正上方那格開始，往瞄準的方向一格一格伸出去
  const rkBase = p => ({ x: p.x + 3.5, y: p.y - 0.5 });
  const rkTarget = p => ({ x: (p.tx ?? p.x + 24) + 0.5, y: (p.ty ?? p.y - 8) + 0.5 });
  const arcH = dist => 3 + dist * 0.2;
  function rkStep(a) { const dx = Math.cos(a), dy = Math.sin(a) / ASP, m = Math.max(Math.abs(dx), Math.abs(dy)) || 1; return { x: dx / m, y: dy / m }; }
  function rkAim(p) {
    if (p.mode === 'pos') { const B = rkBase(p), T = rkTarget(p), dx = T.x - B.x, dy = T.y - B.y; return Math.atan2((dy - 4 * arcH(Math.hypot(dx, dy * ASP))) * ASP, dx); }
    return p.ang ?? -Math.PI / 3;
  }
  // 往下打的時候砲管放平
  function barrelAng(p) { const a = rkAim(p); return Math.sin(a) > 0 ? (Math.cos(a) >= 0 ? 0 : Math.PI) : a; }
  function rkMuzzle(p) { const B = rkBase(p), k = rkStep(barrelAng(p)); return { x: B.x + k.x * 3, y: B.y + k.y * 3 }; }
  function rocketCells(p, now, add) {
    const q = S.rkFx[p.id] ? now - S.rkFx[p.id] : 9999, armed = !!btnIn(p);
    [['/', 0], ['=', 1], ['(', 2], [')', 4], ['=', 5], ['\\', 6]].forEach(([ch, i]) => add(p.x + i, p.y, ch, i === 2 || i === 4 ? (armed ? 'text' : 'yellow') : 'text', 0.9, true));
    if (!armed) add(p.x + 3, p.y, '.', 'yellow', 0.6, true);
    add(p.x, p.y + 1, '[', 'text', 0.8, true); for (let i = 1; i < RK_W - 1; i++) add(p.x + i, p.y + 1, '=', 'text', 0.65, true); add(p.x + RK_W - 1, p.y + 1, ']', 'text', 0.8, true);
    const a = barrelAng(p), B = rkBase(p), k = rkStep(a), ch = angCh(a), len = q < 140 && !reduced ? 2 : 3;
    for (let j = 0; j < len; j++) add(Math.floor(B.x + k.x * j), Math.floor(B.y + k.y * j), ch, 'orange', 0.95, true);
    if (q < 160 && !reduced) { const M = rkMuzzle(p); add(Math.floor(M.x), Math.floor(M.y), garbChar(p.x * 3, now), 'yellow', 1); }
  }
  function fxCells(p, now, add) {
    const q = S.fxFx[p.id] ? now - S.fxFx[p.id] : 9999, hot = q < 260 && !reduced;
    if (p.mode === 'snd') { add(p.x + 1, p.y, '~', 'blue', 0.85, true); add(p.x + 2, p.y, hot ? garbChar(p.x * 5, now) : '♪', hot ? 'hi' : 'blue', 1, true); add(p.x + 3, p.y, '~', 'blue', 0.85, true); }
    else { add(p.x + 1, p.y, '/', 'orange', 0.9, true); add(p.x + 2, p.y, hot ? garbChar(p.x * 5, now) : '*', hot ? 'yellow' : 'orange', 1, true); add(p.x + 3, p.y, '\\', 'orange', 0.9, true); }
    add(p.x, p.y + 1, '[', 'text', 0.85, true); add(p.x + 1, p.y + 1, '(', 'text', 0.8, true); add(p.x + 3, p.y + 1, ')', 'text', 0.8, true); add(p.x + 4, p.y + 1, ']', 'text', 0.85, true);
    if (!btnIn(p)) add(p.x + 2, p.y + 1, '.', 'rain', 0.6, true);
  }
  function monCells(p, now, add) {
    const q = S.monFx[p.id] ? now - S.monFx[p.id] : 9999, sig = q < 600, c = (p.link && sim.byId(st(), p.link)) || (p.det && sim.byId(st(), p.det)), W = '_.-^-._', ph = reduced ? 0 : Math.floor(now / (c ? 140 : 400));
    for (const [r, l, m] of [[0, '+', '-'], [2, '+', '-']]) { add(p.x, p.y + r, l, 'text', 0.85, true); for (let i = 1; i < MON_W - 1; i++) if (!(r === 2 && i === 3)) add(p.x + i, p.y + r, m, 'text', 0.65, true); add(p.x + MON_W - 1, p.y + r, l, 'text', 0.85, true); }
    add(p.x, p.y + 1, '|', 'text', 0.85, true); add(p.x + MON_W - 1, p.y + 1, '|', 'text', 0.85, true);
    for (let i = 1; i < MON_W - 1; i++) add(p.x + i, p.y + 1, sig ? (reduced || (Math.floor(now / 80) + i) % 2 ? '!' : garbChar(i * 7 + p.x, now)) : c ? W[(i + ph) % W.length] : '-', sig ? 'yellow' : c ? 'blue' : 'rain', c || sig ? 0.95 : 0.5, true);
    add(p.x + 3, p.y + 2, sig ? '*' : c ? 'o' : '?', sig || !c ? 'yellow' : 'green', 1, true);
  }
  function btnCells(p, now, add) {
    const down = S.btnFx[p.id] && now - S.btnFx[p.id] < 160;
    if (!hostOf(p)) { add(p.x - 1, p.y, '(', 'text', 0.85, true); add(p.x + 1, p.y, ')', 'text', 0.85, true); }
    add(p.x, p.y, down ? '@' : 'o', down ? 'hi' : 'red', 1, true);
  }
  function snapButton(b) {
    const s = st(); let best = null, bd = 2.6;
    for (const h of s.parts) { const P = btnSlot(h); if (!P || s.parts.some(q => q.type === 'button' && q !== b && q.host === h.id)) continue; const d = Math.hypot(b.x - P.x, (b.y - P.y) * 1.5); if (d < bd) { bd = d; best = { ...P, host: h.id }; } }
    delete b.host; if (best) { b.x = best.x; b.y = best.y; b.host = best.host; }
  }
  function pressButton(b) {
    S.btnFx[b.id] = performance.now(); fire('btn:press', { p: b });
    const h = hostOf(b);
    if (!h) { say('按鈕要放在火箭炮、效果生成器或生成器上面才有作用（右鍵刪除）'); return; }
    if (h.type === 'rocket') fireRocket(h); else if (h.type === 'fx') triggerFx(h); else if (h.type === 'gen') genSignal(h, performance.now());
  }
  // 瞄準把手：位置模式是那個 X；方向模式是射線上的 @
  function aimHandle(p) {
    if (p.mode === 'pos') return rkTarget(p);
    const M = rkMuzzle(p), a = p.ang ?? -Math.PI / 3;
    return { x: M.x + Math.cos(a) * 12, y: M.y + (Math.sin(a) * 12) / ASP };
  }
  function aimHandleAt(c) {
    const p = S.sel && S.sel.kind === 'part' && sim.byId(st(), S.sel.id);
    if (!p || p.type !== 'rocket') return null;
    const H = aimHandle(p); return Math.abs(c.x - H.x) < 1.3 && Math.abs(c.y - H.y) < 0.9 ? p : null;
  }
  function setAim(p, c, quiet) {
    const g = st().grid;
    if (p.mode === 'pos') { p.tx = clamp(Math.floor(c.x), 0, g.cols - 1); p.ty = clamp(Math.floor(c.y), 0, g.rows - 4); if (!quiet) say(`${pname(p)} 轟炸位置 (${p.tx}, ${p.ty})`); }
    else { const B = rkBase(p); p.ang = Math.atan2((c.y - B.y) * ASP, c.x - B.x); if (!quiet) say(`${pname(p)} 往 ${Math.round((-p.ang * 180) / Math.PI)}° 方向直射`); }
    store.dirty(); if (!quiet) fire('ui:toggle', { on: true });
  }
  // 瞄準預覽：位置是虛線拋物線＋ X；方向是一條虛線射到邊界
  const isSelId = id => !!(S.sel && S.sel.id === id);
  function drawAim(p, m, now) {
    const M = rkMuzzle(p), g = st().grid;
    if (p.mode === 'pos') {
      const T = m ? { x: Math.floor(m.x) + 0.5, y: Math.floor(m.y) + 0.5 } : rkTarget(p), h = arcH(Math.hypot(T.x - M.x, (T.y - M.y) * ASP));
      for (let i = 2; i < 40; i += 2) { const k = i / 40; put(Math.floor(M.x + (T.x - M.x) * k), Math.floor(M.y + (T.y - M.y) * k - h * 4 * k * (1 - k)), '·', 'red', 0.45, 1, false); }
      put(Math.floor(T.x), Math.floor(T.y), reduced || Math.floor(now / 300) % 2 ? 'X' : 'x', 'red', 1, 1, false);
      if (!m && isSelId(p.id)) { put(Math.floor(T.x) - 1, Math.floor(T.y), '[', 'red', 0.7, 1, false); put(Math.floor(T.x) + 1, Math.floor(T.y), ']', 'red', 0.7, 1, false); }
    } else {
      const B = rkBase(p), a = m ? Math.atan2((m.y - B.y) * ASP, m.x - B.x) : p.ang ?? -Math.PI / 3, v = { x: Math.cos(a), y: Math.sin(a) / ASP };
      for (let d = 2; d < 400; d += 2) { const x = M.x + v.x * d, y = M.y + v.y * d; if (x < 0 || x > g.cols || y < 0 || y > g.rows - 3) break; put(Math.floor(x), Math.floor(y), '·', 'red', 0.4, 1, false); }
      // 選中的時候射線上有一個可以拖的把手
      if (!m && isSelId(p.id)) { const H = aimHandle(p); put(Math.floor(H.x), Math.floor(H.y), '@', 'red', 1, 1, false); }
    }
  }
  function fireRocket(p) {
    const now = performance.now(), M = rkMuzzle(p);
    S.rkFx[p.id] = now; fire('rk:fire', { p });
    if (S.rockets.length > 16) S.rockets.shift();
    const R0 = partRect(p), touch = q => { const r = partRect(q); return r && r.x1 >= R0.x0 - 1 && r.x0 <= R0.x1 + 1 && r.y1 >= R0.y0 - 1 && r.y0 <= R0.y1 + 1; };
    const skip = [p.id, ...st().parts.filter(q => (q.type === 'button' && q.host === p.id) || (q.type !== 'belt' && q !== p && touch(q))).map(q => q.id)];
    if (p.mode === 'pos') {
      const T = rkTarget(p), dist = Math.hypot(T.x - M.x, (T.y - M.y) * ASP);
      S.rockets.push({ kind: 'arc', x0: M.x, y0: M.y, x1: T.x, y1: T.y, h: arcH(dist), t0: now, dur: reduced ? 0 : clamp(600 + dist * 16, 700, 2200), x: M.x, y: M.y, px: M.x, py: M.y, sm: 0, skip });
    } else {
      const a = p.ang ?? -Math.PI / 3, v = 42;
      S.rockets.push({ kind: 'ray', x: M.x, y: M.y, px: M.x, py: M.y, vx: Math.cos(a) * v, vy: (Math.sin(a) * v) / ASP, t0: now, sm: 0, skip });
    }
  }
  function particle(o) { if (S.pfx.length > 1400) S.pfx.splice(0, 200); S.pfx.push({ t0: performance.now(), vx: 0, vy: 0, g: 0, drag: 0, k: 1, ...o }); }
  function stepRockets(now, dt) {
    const g = st().grid;
    for (const r of S.rockets) {
      r.px = r.x; r.py = r.y;
      if (r.kind === 'arc') {
        const k = r.dur ? Math.min(1, (now - r.t0) / r.dur) : 1;
        const nx = r.x0 + (r.x1 - r.x0) * k, ny = r.y0 + (r.y1 - r.y0) * k - r.h * 4 * k * (1 - k);
        // 半路撞到零件、輸送帶、東西就提前爆炸
        const hit = r.dur ? sweepHit(r.x, r.y, nx, ny, r.skip) : null;
        if (hit) { r.dead = true; r.x = hit.x; r.y = hit.y; blast(hit.x, hit.y); }
        else { r.x = nx; r.y = ny; if (k >= 1) { r.dead = true; blast(r.x1, r.y1); } }
      } else {
        let n = reduced ? 600 : 1; const sdt = reduced ? 0.02 : dt;
        while (n-- > 0 && !r.dead) {
          const nx = r.x + r.vx * sdt, ny = r.y + r.vy * sdt, hit = sweepHit(r.x, r.y, nx, ny, r.skip);
          if (hit) { r.dead = true; r.x = hit.x; r.y = hit.y; blast(hit.x, hit.y); }
          else if (nx < 0 || nx > g.cols || ny < 0 || ny > g.rows - 3 || now - r.t0 > 5000) { r.dead = true; blast(clamp(r.x, 0.5, g.cols - 0.5), clamp(r.y, 0.5, g.rows - 3.5)); }
          else { r.x = nx; r.y = ny; }
        }
      }
      if (!reduced && !r.dead && now - r.sm > 25) { r.sm = now; particle({ x: r.px + (Math.random() - 0.5) * 0.6, y: r.py + (Math.random() - 0.5) * 0.4, vy: -0.6 - Math.random() * 0.6, vx: (Math.random() - 0.5) * 0.8, life: 700 + Math.random() * 500, chs: 'oo:..', tone: 'rain', k: 0.55 }); }
    }
    S.rockets = S.rockets.filter(r => !r.dead);
  }
  // 火箭有沒有碰到東西：零件的範圍、輸送帶那條線、場上的電池／石頭／子任務
  function rkHit(x, y, skip) {
    const s = st(), ix = Math.floor(x), iy = Math.floor(y);
    for (const p of s.parts) {
      if (skip.includes(p.id)) continue;
      if (p.type === 'belt') {
        const G = sim.geo(s, p, null); if (!G) continue;
        const dx = G.x1 - G.x0, dy = G.y1 - G.y0, l2 = dx * dx + dy * dy || 1, f = clamp(((x - G.x0) * dx + (y - G.y0) * dy) / l2, 0, 1);
        if (Math.hypot(x - G.x0 - dx * f, (y - G.y0 - dy * f) * ASP) < 0.75) return true;
        continue;
      }
      const r = partRect(p); if (r && ix >= r.x0 && ix <= r.x1 && iy >= r.y0 && iy <= r.y1) return true;
    }
    for (const it of s.items) if (!it.box && !it.wait && Math.abs(x - it.x) < 1.6 && Math.abs(y - it.y) < 0.8) return true;
    return false;
  }
  // 從 (x0,y0) 飛到 (x1,y1) 中間每半格檢查一次，回傳第一個撞到的點
  function sweepHit(x0, y0, x1, y1, skip) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, (y1 - y0) * ASP) / 0.5));
    for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (rkHit(x, y, skip)) return { x, y }; }
    return null;
  }
  // 被炸到的零件整個壞掉（碎片散開、往下掉），3 秒後亂碼一下修好。只是畫面，資料完全沒動
  function breakParts(b) {
    const s = st(), R = b.r * 0.8, now = performance.now();
    for (const p of s.parts) {
      let d;
      if (p.type === 'belt') {
        const G = sim.geo(s, p, null); if (!G) continue;
        const dx = G.x1 - G.x0, dy = G.y1 - G.y0, l2 = dx * dx + dy * dy || 1, f = clamp(((b.x - G.x0) * dx + (b.y - G.y0) * dy) / l2, 0, 1);
        d = Math.hypot(b.x - G.x0 - dx * f, (b.y - G.y0 - dy * f) * ASP);
      } else {
        const r = partRect(p); if (!r) continue;
        const dx = Math.max(r.x0 - b.x, 0, b.x - (r.x1 + 1)), dy = Math.max(r.y0 - b.y, 0, b.y - (r.y1 + 1));
        d = Math.hypot(dx, dy * ASP);
      }
      if (d < R) S.broken[p.id] = { t0: now, seed: Math.floor(Math.random() * 9999), cx: b.x };
    }
  }
  const BROKE = '#%&*;:,.~/\\';
  function emitBroken(L, br, now) {
    const age = now - br.t0, FIX = 2600;
    S.noDmg = true;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], h = hash01(br.seed + i * 7.31);
      if (age > FIX) {   // 修好：一格一格從亂碼變回原本的字
        const ok = hash01(br.seed + i * 3.3) < (age - FIX) / 400;
        put(c.x, c.y, ok ? c.ch : garbChar(br.seed + i, now), ok ? c.tone : 'yellow', ok ? c.k : 0.9, c.w);
        continue;
      }
      if (h < 0.25) continue;   // 有些碎片不見了
      const fall = reduced ? 0 : Math.min(1, age / 350) * (0.3 + 1.5 * hash01(br.seed + i * 2.1));
      const dx = reduced ? 0 : Math.round((hash01(br.seed + i * 5.7) - 0.5) * 2.4 + Math.sign(c.x + 0.5 - br.cx) * Math.min(1, age / 300) * 0.8);
      put(c.x + dx, c.y + Math.round(fall), BROKE[Math.floor(hash01(br.seed + i * 1.9) * BROKE.length)], h < 0.5 ? 'red' : 'brown', 0.55 + 0.35 * h, 1);
    }
    // 壞掉的地方偶爾冒火花
    if (!reduced && age < FIX && Math.floor(now / 120) % 4 === 0 && L.length) { const c = L[Math.floor(hash01(br.seed + Math.floor(now / 480)) * L.length)]; put(c.x, c.y - 1, garbChar(br.seed, now), 'yellow', 0.9, 1, false); }
    S.noDmg = false;
  }
  function blast(x, y) {
    const now = performance.now();
    S.blasts.push({ x, y, t0: now, r: 7, seed: Math.floor(Math.random() * 9999) });
    breakParts(S.blasts[S.blasts.length - 1]);
    if (S.blasts.length > 8) S.blasts.shift();
    fire('rk:boom', { x, y });
    if (reduced) return;
    for (let i = 0; i < 18; i++) { const a = Math.random() * Math.PI * 2, v = 8 + Math.random() * 14; particle({ x, y, vx: Math.cos(a) * v, vy: (Math.sin(a) * v) / ASP - 4, g: 22, drag: 1.2, life: 600 + Math.random() * 700, chs: '#%*;,.', tone: Math.random() < 0.5 ? 'brown' : 'rain', k: 0.9 }); }
    for (let i = 0; i < 12; i++) { const a = Math.random() * Math.PI * 2, v = 14 + Math.random() * 16; particle({ x, y, vx: Math.cos(a) * v, vy: (Math.sin(a) * v) / ASP, drag: 3.5, life: 300 + Math.random() * 300, chs: '*+.', tone: Math.random() < 0.5 ? 'yellow' : 'orange', k: 1 }); }
    for (let i = 0; i < 8; i++) particle({ x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 2, vy: -1.2 - Math.random(), vx: (Math.random() - 0.5) * 1.5, life: 1600 + Math.random() * 1200, chs: '@Oo:..', tone: 'rain', k: 0.5, t0: now + 150 + Math.random() * 300 });
  }
  // 炸爛：爆炸範圍裡的每一格，在 3 秒內各自挑一個時間恢復原樣
  function dmgAt(b, x, y, age) {
    if (age > 3000) return null;
    const d = Math.hypot(x + 0.5 - b.x, (y + 0.5 - b.y) * ASP); if (d >= b.r) return null;
    const sev = 1 - d / b.r, key = x * 73.1 + y * 191.7 + b.seed;
    if (hash01(key) > 0.3 + sev * 0.9) return null;
    return age < 3000 * (0.4 + 0.6 * hash01(key + 3.3)) * (0.5 + 0.5 * sev) ? { sev, key } : null;
  }
  // 畫任何一個字之前：在爆炸範圍裡就換成碎掉的字、往旁邊歪一點（旋轉過的電池也算得到正確的格子）
  function dmgPx(cx, cy) {
    const m = ctx.getTransform(), px = (m.a * cx + m.c * cy + m.e) / S.dpr, py = (m.b * cx + m.d * cy + m.f) / S.dpr;
    const x = Math.floor((px - S.ox) / S.cw + cam().x), y = Math.floor((py - S.oy) / S.chh + cam().y), now = S.fnow || performance.now();
    for (const b of S.blasts) {
      const D = dmgAt(b, x, y, now - b.t0); if (!D) continue;
      const fl = !reduced && hash01(D.key + Math.floor(now / 90)) < 0.12;
      return {
        ch: fl ? garbChar(Math.floor(D.key), now) : '#%&*;:,.~'[Math.floor(hash01(D.key + 1.7) * 9)],
        color: col(D.sev > 0.55 && now - b.t0 < 1400 ? 'red' : 'brown', 0.5 + 0.35 * D.sev),
        dx: reduced ? 0 : (hash01(D.key + 5.1) - 0.5) * S.cw * 1.4 * D.sev, dy: reduced ? 0 : (hash01(D.key + 7.7) - 0.5) * S.chh * 0.7 * D.sev
      };
    }
    return null;
  }
  function drawBlasts(now) {
    for (const b of S.blasts) {
      const age = now - b.t0;
      if (age > 3000) { b.dead = true; continue; }
      if (!reduced && age < 450) {
        const rr = b.r * ease(age / 450) + 0.5;
        for (let y = Math.floor(b.y - rr / ASP) - 1; y <= b.y + rr / ASP + 1; y++) for (let x = Math.floor(b.x - rr) - 1; x <= b.x + rr + 1; x++) {
          const d = Math.hypot(x + 0.5 - b.x, (y + 0.5 - b.y) * ASP);
          if (d > rr) continue;
          if (d > rr - 1.8) put(x, y, '@#%&*'[Math.abs(x * 3 + y * 7 + Math.floor(now / 50)) % 5], (x + y) % 3 ? 'orange' : 'yellow', 1, 1, false);
          else if (age < 160) put(x, y, '#', 'hi', 0.9, 1, false);
        }
      }
      // 地上的碎屑：跟零件一樣一格一格恢復
      for (let y = Math.floor(b.y - b.r / ASP); y <= b.y + b.r / ASP; y++) for (let x = Math.floor(b.x - b.r); x <= b.x + b.r; x++) {
        if (hash01(x * 5.3 + y * 9.1 + b.seed) > 0.22 || !dmgAt(b, x, y, age)) continue;
        put(x, y, ",.`':"[Math.floor(hash01(x * 2.9 + y + b.seed) * 5)], 'brown', 0.55, 1, false);
      }
    }
    S.blasts = S.blasts.filter(b => !b.dead);
  }
  // 煙花：一次三發，往上衝、到最高點炸開成一圈星星，掉下來的時候變成亂碼消失
  const FW_TONES = ['yellow', 'red', 'blue', 'green', 'orange', 'hi'];
  const fwTone = () => FW_TONES[Math.floor(Math.random() * FW_TONES.length)];
  // 效果生成器的音效：叮 咚 嗶 鈴 音階（每響一次往上走一個音），音高 低／中／高
  const FX_SND = [['ding', '叮'], ['dong', '咚'], ['beep', '嗶'], ['bell', '鈴'], ['scale', '音階']];
  const FX_PITCH = [[-12, '低'], [0, '中'], [12, '高']];
  const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
  S.notes = [];
  function playTone(snd, shift, x, y, step) {
    const now = performance.now();
    const sh = (shift || 0) + (snd === 'scale' ? SCALE[(step || 0) % SCALE.length] : 0);
    fire('fx:sound', { snd: snd === 'scale' ? 'ding' : snd, shift: sh });
    S.notes.push({ x, y, t0: now, ch: snd === 'dong' ? 'o' : snd === 'beep' ? '!' : (step || 0) % 2 ? '♫' : '♪', tone: snd === 'scale' ? FW_TONES[(step || 0) % FW_TONES.length] : 'blue' });
    if (S.notes.length > 40) S.notes.splice(0, S.notes.length - 40);
  }
  // 音符：一格一格往上飄，最後變亂碼消失
  function drawNotes(now) {
    for (const n of S.notes) {
      const q = now - n.t0; if (q > 900) { n.dead = true; continue; }
      if (reduced) { if (q < 500) put(Math.floor(n.x), Math.floor(n.y), n.ch, n.tone, 0.95, 1, false); continue; }
      const up = Math.min(4, Math.floor(q / 150)), ch = q > 700 ? garbChar(Math.floor(n.x * 7 + n.t0), now) : n.ch;
      put(Math.floor(n.x + (up % 2 ? 0.5 : 0)), Math.floor(n.y) - up, ch, n.tone, 0.95, 1, false);
    }
    S.notes = S.notes.filter(n => !n.dead);
  }
  function triggerFx(p) {
    const now = performance.now(); S.fxFx[p.id] = now;
    if (p.mode === 'snd') { p._step = (p._step || 0) + 1; playTone(p.snd || 'ding', p.pitch || 0, p.x + 2, p.y - 1, p._step - 1); return; }
    for (let i = 0; i < 3; i++) S.shells.push({ x: p.x + 2.5, y: p.y - 0.2, vx: (Math.random() - 0.5) * 6 + (i - 1) * 2.5, vy: -(19 + Math.random() * 6), t0: now + i * 260, tone: fwTone(), sm: 0, snd: false });
    if (S.shells.length > 30) S.shells.splice(0, S.shells.length - 30);
  }
  function stepShells(now, dt) {
    for (const s of S.shells) {
      if (now < s.t0) continue;
      if (!s.snd) { s.snd = true; fire('fw:up', {}); }
      if (reduced) { burst(s.x, s.y - 10, s.tone); s.dead = true; continue; }
      s.vy += 20 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (now - s.sm > 30) { s.sm = now; particle({ x: s.x, y: s.y + 0.4, vy: 0.5, life: 380, chs: ":'.", tone: 'yellow', k: 0.7 }); }
      if (s.vy > -3) { s.dead = true; burst(s.x, s.y, s.tone); }
    }
    S.shells = S.shells.filter(s => !s.dead);
  }
  function burst(x, y, tone) {
    fire('fw:pop', {});
    const n = 30, tone2 = fwTone();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2, v = 11 + Math.random() * 5;
      if (reduced) particle({ x: x + Math.cos(a) * 6, y: y + (Math.sin(a) * 6) / ASP, life: 1200, chs: '*', tone, k: 1 });
      else particle({ x, y, vx: Math.cos(a) * v, vy: (Math.sin(a) * v) / ASP, g: 5, drag: 1.6, life: 1100 + Math.random() * 600, chs: '*+:.', tone: i % 4 ? tone : tone2, k: 1, flash: true, end: q => { if (Math.random() < 0.35) particle({ x: q.x, y: q.y, life: 220, chs: '·', tone: 'hi', k: 0.8 }); } });
    }
  }
  function drawPfx(now, dt) {
    const arr = S.pfx; S.pfx = [];
    for (const q of arr) {
      const age = now - q.t0; if (age < 0) { S.pfx.push(q); continue; }
      if (age > q.life) { if (q.end) q.end(q); continue; }
      S.pfx.push(q);
      const dr = Math.exp(-q.drag * dt); q.vx *= dr; q.vy *= dr; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      const f = age / q.life, ch = !reduced && f > 0.75 && hash01(q.x * 7 + Math.floor(now / 60)) < 0.4 ? garbChar(Math.floor(q.x * 13 + q.y * 3), now) : q.chs[Math.min(q.chs.length - 1, Math.floor(f * q.chs.length))];
      put(Math.floor(q.x), Math.floor(q.y), ch, q.flash && f < 0.08 ? 'hi' : q.tone, q.k * (1 - f * 0.3), 1, false);
    }
  }
  // 監測器：綁定的充電座發生事情，就送訊號給貼著它的零件（目前只有效果會收）
  function neighborsOf(m, type) {
    const R = partRect(m); if (!R) return [];
    return st().parts.filter(q => q !== m && q.type === type && (r => r && r.x1 >= R.x0 - 1 && r.x0 <= R.x1 + 1 && r.y1 >= R.y0 - 1 && r.y0 <= R.y1 + 1)(partRect(q)));
  }
  // 收得到訊號的零件；每個零件收到之後 0.5 秒內不會再動（避免接成迴圈一直觸發）
  const RX = ['frame', 'beacon', 'pad', 'claw', 'fx', 'rocket', 'box', 'gen', 'motor', 'clock', 'portal', 'catapult', 'boost', 'lift'];
  const rxLabel = q => (q.type === 'box' && q.rxm === 'flip' ? '開／關' : q.type === 'gen' && q.rxm === 'flip' ? '開始／停止' : RX_L[q.type]);
  const RX_L = { frame: '退出方塊', beacon: '退出電池', pad: '擋住／放行', claw: '跑一輪', fx: '放煙花／音效', rocket: '發射', box: '放出一個', gen: '生成一個', motor: '開／停', clock: '開始倒數', portal: '開／關', catapult: '開／關', boost: '加速 2 秒', lift: '換方向' };
  const receivers = m => RX.flatMap(t => neighborsOf(m, t));
  const entryOf = q => (q.type === 'portal' && q.color !== 'blue') || (q.type === 'catapult' && q.role === 'T') ? sim.byId(st(), q.pair) || q : q;
  const isOff = p => !!(p.off || ((p.type === 'portal' || p.type === 'catapult') && (sim.byId(st(), p.pair) || {}).off));
  function receive(q, m, now) {
    if (now - (S.rxAt[q.id] || 0) < 500) return false;
    S.rxAt[q.id] = now; S.rxFx[q.id] = now;
    if (q.type === 'fx') triggerFx(q);
    else if (q.type === 'rocket') fireRocket(q);
    else if (q.type === 'box') { if (q.rxm === 'flip') { q.gate = boxOpen(q) ? 'shut' : 'open'; q._drain = false; say(`${pname(q)} ${q.gate === 'open' ? '打開' : '關上'}`); } else boxRelease(q); }
    else if (q.type === 'pad') q.off = !q.off;
    else if (q.type === 'beacon') { if (!beaconEject(q)) return false; }
    else if (q.type === 'frame') { if (!frameEject(q)) return false; }
    else if (q.type === 'gen') genSignal(q, now);
    else if (q.type === 'motor') { if (q.dir) { q._last = q.dir; setDir(q, 0); } else setDir(q, q._last || 1); }
    else if (q.type === 'clock') { if (q.link) return false; q.endAt = Date.now() + q.dur * 1000; q.state = 'run'; fire('clock:start', { p: q }); }
    else if (q.type === 'portal' || q.type === 'catapult') { const e = entryOf(q); e.off = !e.off; say(`${pname(e)} ${e.off ? '關閉' : '打開'}`); }
    else if (q.type === 'boost') q._burst = now + 2000;
    else if (q.type === 'lift') q.dir = q.dir === 'down' ? 'up' : 'down';
    else if (q.type === 'claw') { if (q.mode === 'off' || !clawStart(q)) return false; }
    store.dirty(); return true;
  }
  function monSignal(m, only) {
    const now = performance.now(); S.monFx[m.id] = now; S.monN[m.id] = (S.monN[m.id] || 0) + 1; fire('mon:signal', { p: m });
    for (const t of progOf(m)) S.txFx[t.id] = now;
    for (const q of receivers(m)) {
      if (only && !(only === 'fx' ? q.type === 'fx' && q.mode !== 'snd' : only === 'fxsnd' ? q.type === 'fx' && q.mode === 'snd' : only === 'fxall' ? q.type === 'fx' : q.type === only)) continue;
      const r = partRect(q); if (receive(q, m, now)) S.sigs.push({ x0: m.x + 3, y0: m.y + 1, x1: Math.round((r.x0 + r.x1) / 2), y1: r.y0, t0: now });
    }
  }
  // 監測器能看著的零件，和每一種的「什麼時候送訊號」
  const WHEN = {
    charger: [['full', '充滿時'], ['step', '每完成一格'], ['dock', '放入電池時']],
    box: [['in', '東西進來'], ['out', '東西出去'], ['n', '滿 N 個時']],
    clock: [['alarm', '時間到']],
    filt: [['hit', '符合的出去'], ['all', '每個出去']],
    outlet: [['out', '派出時']],
    stand: [['in', '插上電池時']],
    claw: [['grab', '夾起時'], ['drop', '放下時']],
    pad: [['in', '東西停上來時']],
    beacon: [['empty', '沒電時'], ['in', '裝上電池時'], ['out', '電池拿走時']],
    comb: [['in', '插上電池時'], ['make', '合成方塊時']],
    frame: [['in', '放進方塊時'], ['empty', '脈波結束時']],
  };
  const whenLabel = (c, w) => ((WHEN[c && c.type] || []).find(x => x[0] === w) || [0, ''])[1];
  const whenOf = (m, c) => (c && WHEN[c.type] && WHEN[c.type].some(w => w[0] === m.when) ? m.when : c && WHEN[c.type] ? WHEN[c.type][0][0] : 'full');
  function bindMonitor(m, c) { m.link = c.id; m.when = whenOf({}, c); S.born[m.id] = performance.now(); store.dirty(); fire('clock:link', { p: m }); say(`${pname(m)} 看著 ${pname(c)}：${whenLabel(c, m.when)}送訊號`); }
  function monEvent(c, kinds, test) { if (!c) return; for (const m of st().parts) if (m.type === 'monitor' && m.link === c.id && kinds.includes(whenOf(m, c)) && (!test || test(m))) monSignal(m); }
  WS.on('charger:dock', d => { if (d && d.c) monEvent(d.c, ['dock']); });
  WS.on('sub:done', d => { if (d && d.task) monEvent((slotOf(d.task.id) || {}).c, ['step']); });
  WS.on('task:full', d => { if (d && d.task) monEvent((slotOf(d.task.id) || {}).c, ['step', 'full']); });
  WS.on('box:in', d => { if (!d || !d.p) return; monEvent(d.p, ['in']); const n = sim.boxCount(st(), d.p); monEvent(d.p, ['n'], m => n === (m.n || 5)); });
  WS.on('box:out', d => { if (d && d.p) monEvent(d.p, ['out']); });
  WS.on('clock:alarm', d => { if (d && d.p) monEvent(d.p, ['alarm']); });
  WS.on('filt:pass', d => { if (d && d.p) monEvent(d.p, d.ok ? ['hit', 'all'] : ['all']); });
  WS.on('item:dispatch', d => { if (d && d.outlet) monEvent(d.outlet, ['out']); });
  WS.on('stand:in', d => { if (d && d.p) monEvent(d.p, ['in']); });
  WS.on('comb:in', d => { if (d && d.p) monEvent(d.p, ['in']); });
  WS.on('comb:make', d => { if (d && d.p) monEvent(d.p, ['make']); });
  WS.on('frame:in', d => { if (d && d.p) monEvent(d.p, ['in']); });
  WS.on('frame:empty', d => { if (d && d.p) monEvent(d.p, ['empty']); });
  WS.on('beacon:empty', d => { if (d && d.p) monEvent(d.p, ['empty']); });
  WS.on('beacon:in', d => { if (d && d.p) monEvent(d.p, ['in']); });
  WS.on('beacon:out', d => { if (d && d.p) monEvent(d.p, ['out']); });
  WS.on('pad:in', d => { if (d && d.p) monEvent(d.p, ['in']); });
  WS.on('claw:grab', d => { if (d && d.p) monEvent(d.p, ['grab']); });
  WS.on('claw:drop', d => { if (d && d.p) monEvent(d.p, ['drop']); });
  // 貼著監測器的文字可以顯示它看著的東西：{石頭} {電池} {子任務} {名單} ...
  function monVars(m) {
    const s = st(), V = { 訊號: S.monN[m.id] || 0 };
    const d = m.det && sim.byId(s, m.det); if (d) { V.通過 = V.數 = S.detN[d.id] || 0; V.最後 = V.名 = S.detName[d.id] || '-'; }
    let src = m.link && sim.byId(s, m.link), its = [];
    if (src && src.type === 'filt') src = src.box && sim.byId(s, src.box);
    if (src && src.type === 'box') its = s.items.filter(i => i.box === src.id);
    else if (src && src.type === 'stand') its = s.items.filter(i => i.stand === src.id);
    else if (src && src.type === 'charger') for (const sl of src.slots) if (sl) { its.push({ kind: 'battery', task: sl.task }); if (sl.sub) its.push({ kind: 'sub', task: sl.task, sub: sl.sub }); }
    else if (src && src.type === 'clock') V.時間 = fmt((src.state === 'run' ? Math.max(0, src.endAt - Date.now()) / 1000 : src.state === 'pause' ? src.remain : src.state === 'done' ? 0 : src.dur) * 1000);
    const k = it => itemKind(it), cnt = f => its.filter(f).length;
    V.石頭 = cnt(i => k(i) === 'rock'); V.假能量塊 = cnt(i => k(i) === 'fe'); V.電池 = cnt(i => k(i) === 'battery'); V.假電池 = cnt(i => k(i) === 'fbat'); V.子任務 = cnt(i => i.kind === 'sub');
    V.總數 = V.數量 = its.length;
    V.名單 = its.filter(i => i.kind === 'battery').map(itemName).join('、') || '-';
    V.子任務名單 = its.filter(i => i.kind === 'sub').map(itemName).join('、') || '-';
    return V;
  }
  const fillVars = (ln, V) => ln.replace(/\{([^{}]+)\}/g, (m0, k) => (k in V ? String(V[k]) : m0));

  /* ---------- 東西是什麼：篩選器、程式文字共用 ---------- */
  const isFake = it => it.kind === 'battery' && !!(store.task(it.task) || {}).fake;
  const itemKind = it => (it.kind === 'rock' && it.fe ? 'fe' : isFake(it) ? 'fbat' : it.kind);
  const FILT_K = [['any', '任何'], ['battery', '電池'], ['sub', '子任務'], ['rock', '石頭'], ['fe', '假能量塊'], ['fbat', '假電池'], ['rust', '生鏽'], ['full', '充滿'], ['ach', '已完成'], ['cube', '脈波方塊']];
  const FILT_G = { any: '*', battery: '#', sub: '@', rock: 'o', fe: '+', fbat: 'b', rust: '%', full: '=', ach: 'v', cube: '&' };
  function kindMatch(it, k) {
    const ik = itemKind(it), t = it.task && store.task(it.task);
    if (k === 'any') return true;
    if (k === 'battery') return it.kind === 'battery';
    if (k === 'rust') return it.kind === 'battery' && rustOf(t) > 0;
    if (k === 'full') return it.kind === 'battery' && !!t && store.full(t);
    if (k === 'ach') return it.kind === 'battery' && !!t && !!t.achievedAt;
    return ik === k;
  }

  /* ---------- 假電池、假能量塊：測試用。假電池收任何假能量塊，在充電座上照插槽順序充（先充滿 1 再換 2） ---------- */
  function addFakeBattery(x, y) {
    const it = makeFake(x, y); S.sel = { kind: 'item', id: it.id };
    say(`${store.task(it.task).title}：丟進充電座，再餵假能量塊就會充電`);
  }
  function makeFake(x, y) {
    const n = 1 + Math.max(0, ...store.state.tasks.filter(t => t.fake).map(t => parseInt(String(t.title).replace(/^\D+/, ''), 10) || 0));
    const now = new Date().toISOString(), id = 'tkf' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const t = { id, title: `假電池 ${n}`, pri: 0, auto: false, due: null, createdAt: now, done: false, achievedAt: null, spent: 0, fake: true,
      subs: Array.from({ length: 10 }, (_, i) => ({ id: id + 's' + i, title: `能量 ${i + 1}`, pri: 0, done: false, doneAt: null, spent: 0 })) };
    store.state.tasks.push(t);
    const it = { id: store.itemId(), kind: 'battery', task: id, sub: null, x, y, vx: 0, vy: 0, belt: null, s: null, ejected: null };
    st().items.push(it); S.born[it.id] = performance.now(); store.dirty();
    return it;
  }
  function feedFake(c, it) {
    for (let i = 0; i < c.slots.length; i++) {
      const sl = c.slots[i], t = sl && store.task(sl.task);
      if (!t || !t.fake || store.full(t)) continue;
      const sb = t.subs.find(x => !x.done); if (!sb) continue;
      removeItem(it); S.slotFx[c.id + i] = performance.now(); finishSub(t, sb, c, i);
      return;
    }
    ejectSpec(c, 'rock', null, null, it); say('這個充電座上沒有要充電的假電池', 'warn');
  }
  // 沒在場上、也不在充電座上的假電池（掉出場外、被收掉）就整個拿掉
  function tickFakes() {
    const T = store.state.tasks, gone = T.filter(t => t.fake && batteryWhere(t) === 'home');
    if (gone.length) { store.state.tasks = T.filter(t => !gone.includes(t)); store.dirty(); }
  }

  /* ---------- 篩選器：裝在箱子下面，東西照「符不符合」從不同的出口出去（也可以不輸出、留在箱子裡） ---------- */
  const FILT_W = 5, FILT_OUT = { left: '左', down: '下', right: '右', none: '不輸出' };
  const boxFilter = b => st().parts.find(f => f.type === 'filt' && f.box === b.id);
  const filtSlot = b => ({ x: b.x - 2, y: b.y + 1 });
  function filtCells(p, now, add) {
    const b = (p.box && sim.byId(st(), p.box)) || (p.claw && sim.byId(st(), p.claw)), q = S.filtFx[p.id] ? now - S.filtFx[p.id] : 9999, hot = q < 300;
    const yes = p.yes || 'left', no = p.no || 'right', tone = d => (p.claw ? null : yes === d ? 'green' : no === d ? 'red' : null);
    add(p.x, p.y, '[', b ? 'text' : 'yellow', 0.85, true); add(p.x + 1, p.y, '=', 'text', 0.7, true);
    add(p.x + 2, p.y, hot && !reduced ? garbChar(p.x * 7, now) : FILT_G[p.kind || 'battery'], hot ? (S.filtHit === p.id ? 'green' : 'red') : 'gold', 1, true);
    add(p.x + 3, p.y, '=', 'text', 0.7, true); add(p.x + 4, p.y, ']', b ? 'text' : 'yellow', 0.85, true);
    if (tone('left')) add(p.x - 1, p.y, '<', tone('left'), 0.9, true).keep = true;
    if (tone('right')) add(p.x + 5, p.y, '>', tone('right'), 0.9, true).keep = true;
    if (tone('down')) add(p.x + 2, p.y + 1, 'v', tone('down'), 0.9, true).keep = true;
  }
  function snapFilter(f) {
    const s = st(); let best = null, bd = 3.2;
    for (const b of s.parts) {
      if (b.type !== 'box' || sim.boxOutlet(s, b) || s.parts.some(q => q.type === 'filt' && q !== f && q.box === b.id)) continue;   // 疊在派發點上的箱子：那個位置是派發點
      const P = filtSlot(b), d = Math.hypot(f.x - P.x, (f.y - P.y) * 1.5); if (d < bd) { bd = d; best = { ...P, box: b.id }; }
    }
    for (const c of s.parts) {
      if (c.type !== 'claw' || !c.rail || s.parts.some(q => q.type === 'filt' && q !== f && q.claw === c.id)) continue;
      const P = { x: clawX(c) - 1, y: c.y - 1 }, d = Math.hypot(f.x - P.x, (f.y - P.y) * 1.5); if (d < bd) { bd = d; best = { ...P, claw: c.id }; }
    }
    delete f.box; delete f.claw; if (best) { f.x = best.x; f.y = best.y; if (best.box) f.box = best.box; else f.claw = best.claw; }
  }
  // 篩選器決定這個東西往哪邊出去；null 就是留在箱子裡
  function filtRoute(f, it) { const ok = kindMatch(it, f.kind || 'battery'), d = ok ? f.yes || 'left' : f.no || 'right'; return d === 'none' ? null : { d, ok }; }

  /* ---------- 成就燈塔：電池碰到就自己裝進去，燈塔亮起來，電池的「燈塔電量」慢慢用完 ----------
     燈塔電量（it.pow，0～1）跟任務進度無關；放在展示架上會慢慢充回來 */
  const BC_W = 9, BC_H = 14, BC_BARS = 8, BC_DUR = [30, 60, 300, 1800], STAND_RECHARGE = 20;
  const powOf = it => (it.pow == null ? 1 : it.pow);
  const beaconItem = p => st().items.find(i => i.beacon === p.id) || null;
  const durText = sec => (sec < 60 ? `${Math.ceil(sec)} 秒` : sec < 3600 ? `${Math.floor(sec / 60)} 分${Math.round(sec % 60) ? ' ' + Math.round(sec % 60) + ' 秒' : ''}` : `${(sec / 3600).toFixed(1)} 小時`);
  function beaconCells(p, now, add) {
    const it = beaconItem(p), pw = it ? powOf(it) : 0;
    const x = p.x, y = p.y, lit = pw > 0;
    const metal = lit ? 'enamel' : 'steel', lens = lit ? 'glow' : 'graphite';
    const beam = reduced ? 1 : .76 + .24 * Math.sin(now / (pw < .2 ? 160 : 450));
    if (lit) {
      rowAt(add, x + 1, y, '\\  │  /', lens, (.55 + .45 * pw) * beam, false);
      for (const d of [-1,1]) for (let i = 3; i <= 4; i++)
        add(x+4+d*i,y+1,i===3?'═':'─',lens,(i===3 ? .93 : .73)*beam,false);
    }
    rowAt(add,x+2,y+1,'▐[ ]▌',lens);
    add(x+4,y+1,lit ? '✦' : 'o',lit?'hi':'rain',lit?1:.5,true);
    rowAt(add,x+2,y+2,'▀█▄█▀',lens,.95);
    rowAt(add,x+1,y+3,'▄█▀▀▀█▄',metal);
    // x+4 的電池艙留空。原版 drawBattery 會在物件層畫入完整的 13 個字元。
    for (let r=4; r<=11; r++) {
      const flare = r >= 10;
      add(x+(flare?1:2),y+r,'▌','steel',.96,true);
      add(x+(flare?7:6),y+r,'▐','steel',.96,true);
      if (flare) rowAt(add,x+2,y+r,'/   \\',metal,.83);
      if (!it && r%3===1) add(x+4,y+r,'·','rain',.45);
    }
    rowAt(add,x+1,y+12,'█▀▀▀▀▀█',metal);
    rowAt(add,x+1,y+13,'▀═[ ]═▀','steel');
    add(x+4,y+13,lit?'▪':it?'!':'·',lit?'glow':it?'yellow':'rain',1,true);
    if (it && (S.hover === p.id || isSelId(p.id))) {
      const task = store.task(it.task);
      if (task) addText(add,x+4.5,y+BC_H,short(task.title,14),'gold',.8);
    }
  }
  function beaconInstall(p, it, now) {
    delete it.stand; delete it.box; delete it.bt; delete it.fly; delete it._nb;
    it.beacon = p.id; it.belt = null; it.s = null; it.vx = it.vy = 0; it.x = p.x + 4.5; it.y = p.y + BC_H - 2.6;
    ripple(p.x + 4.5, p.y + 1, 'full'); fire('beacon:in', { p, it }); store.dirty();
  }
  function beaconEject(p) {
    const it = beaconItem(p); if (!it) return false;
    const R = p.out === 'left' ? -1 : 1; delete it.beacon;
    it.x = p.x + 4.5 + R * 5; it.y = p.y + BC_H - 2.6; it.vx = R * 5; it.vy = -6; it._nb = p.id;
    fire('beacon:out', { p, it }); store.dirty(); return true;
  }
  function tickBeacons(now) {
    const s = st(), dt = Math.min(0.25, (now - (S.bcT || now)) / 1000); S.bcT = now;
    for (const it of s.items) {
      if (it.beacon) { const p = sim.byId(s, it.beacon); if (!p || p.type !== 'beacon') { delete it.beacon; it.vy = 0; continue; } it.x = p.x + 4.5; it.y = p.y + BC_H - 2.6; it.vx = it.vy = 0; it.belt = null; }
      else if (it.stand && it.pow != null) { it.pow = Math.min(1, it.pow + dt / STAND_RECHARGE); if (it.pow >= 1) delete it.pow; }
    }
    for (const p of s.parts) if (p.type === 'beacon') {
      const cur = beaconItem(p);
      if (cur && powOf(cur) > 0) { const was = powOf(cur); cur.pow = Math.max(0, was - dt / (p.dur || 60)); if (cur.pow <= 0 && was > 0) { fire('beacon:empty', { p, it: cur }); say(`${pname(p)} 沒電了`, 'warn'); store.dirty(); } }
      // 電池碰到燈塔：空的就裝上；裡面那顆沒電了就換掉（舊的彈出去）
      for (const it of s.items) {
        if (it.kind !== 'battery' || it.beacon || it.box || it.claw || it.stand || it.lift || it._held || it.wait > 0) continue;
        const B = sim.body(it, null), hit = B.x1 >= p.x + 1.5 && B.x0 <= p.x + 7.5 && B.y1 >= p.y && B.y0 <= p.y + BC_H - 1;
        if (it._nb === p.id) { if (!hit) delete it._nb; continue; }
        if (!hit || powOf(it) <= 0) continue;
        const old = beaconItem(p);
        if (old && powOf(old) > 0) continue;
        if (old) beaconEject(p);
        beaconInstall(p, it, now); break;
      }
    }
  }

  /* ---------- 成就統計：脈波框架觸發次數、方塊帶進來的任務時間、框架運行時間、合成的方塊數；各自可以重置 ---------- */
  const STAT_K = [['pulses', '脈波框架觸發次數', v => `${v} 次`], ['taskMs', '脈波方塊帶進來的任務時間', v => durLong(v)], ['runMs', '脈波框架運行時間', v => durLong(v)], ['cubes', '合成的脈波方塊', v => `${v} 個`]];
  function stats() { const s = store.state; if (!s.stats) s.stats = { pulses: 0, taskMs: 0, runMs: 0, cubes: 0, since: {} }; if (!s.stats.since) s.stats.since = {}; return s.stats; }
  function durLong(ms) { const m = Math.floor(ms / 60000), h = Math.floor(m / 60); return h ? `${h} 小時 ${m % 60} 分` : m ? `${m} 分 ${Math.floor(ms / 1000) % 60} 秒` : `${Math.floor(ms / 1000)} 秒`; }
  const taskMs = t => (t ? (t.spent || 0) + t.subs.reduce((a, sb) => a + (sb.spent || 0), 0) : 0);
  function renderStats(ul) {
    const ss = stats();
    for (const [k, label, f] of STAT_K) {
      const li = mk('li', 'task stat', null, { stat: k }), row = mk('div', 'strow');
      const ask = S.statAsk === k && performance.now() - S.statAskT < 3000;
      row.append(mk('span', 'sl', label), mk('span', 'sv', f(ss[k] || 0)), mk('button', 'sr' + (ask ? ' ask' : ''), ask ? '確定重置？' : '重置', { act: 'sreset', k }));
      li.append(row); li.append(mk('div', 'ss', ss.since[k] ? `從 ${ss.since[k].slice(0, 10)} 起` : '從頭開始'));
      ul.append(li);
    }
  }
  // 掉出場外的脈波方塊：暫放在「完成」最上面，按「派送」再從派發點出來
  const lostCubes = () => store.state.lost || (store.state.lost = []);
  function loseCube(it) {
    removeItem(it, false);
    lostCubes().unshift({ id: it.id, cube: it.cube || { ms: 0, n: 0, titles: [] }, ...(powOf(it) < 1 ? { pow: powOf(it) } : {}), at: new Date().toISOString() });
    fire('item:void', { it }); say('脈波方塊掉出場外了：暫放在「完成」最上面', 'warn'); store.dirty();
  }
  function sendCube(id) {
    const L = lostCubes(), c = L.find(x => x.id === id); if (!c) return;
    const os = outlets(), o = os[0];
    let x, y, vx = 0;
    if (o) { const E = sim.outletExit(o, false); x = E.x + Math.sign(E.vx) * 4; y = E.y + (E.vx ? 1.5 : 4); vx = E.vx; }
    else { const g = st().grid, cam = st().camera; x = clamp(Math.round(cam.cx || g.cols / 2), 5, g.cols - 5); y = 4; }
    const it = { id: store.itemId(), kind: 'cube', task: null, sub: null, x, y, vx, vy: 0, belt: null, s: null, ejected: null, cube: c.cube, ...(c.pow != null ? { pow: c.pow } : {}) };
    st().items.push(it); store.state.lost = L.filter(x => x !== c);
    const now = performance.now(); S.born[it.id] = now; if (o) S.pulse = { id: o.id, t: now };
    fire('item:dispatch', { it, outlet: o }); say(o ? `脈波方塊從派發點 ${o.label} 出發` : '脈波方塊放回場上了', 'ok'); store.dirty();
  }
  function renderLost(ul) {
    for (const c of lostCubes()) {
      const li = mk('li', 'task lost', null, { cube: c.id }), row = mk('div', 'strow');
      const pw = c.pow != null ? c.pow : 1;
      row.append(mk('span', 'cg', pw > 0 ? '[&&&]' : '[...]'), mk('span', 'sl', `脈波方塊 · ${c.cube.n} 個任務${pw < 1 ? ` · 剩 ${Math.round(pw * 100)}%` : ''}`), mk('span', 'sv', durLong(c.cube.ms || 0)), mk('button', 'br sm', '派送', { act: 'cubeout', k: c.id }));
      li.title = (c.cube.titles || []).join('、'); li.append(row); ul.append(li);
    }
  }
  // 畫文字（中文佔兩格），cx 是中心
  function addText(add, cx, y, text, tone, k) { const cs = cells(text), w = cs.reduce((a, q) => a + q.w, 0); let x = Math.round(cx - w / 2); for (const q of cs) { add(x, y, q.ch, tone, k, false, q.w); x += q.w; } }

  /* ---------- 脈波方塊：7×4 的大方塊，帶著 5 個任務的時間 ---------- */
  // 以實際像素量正方形，避開字型的上下留白及半形字寬差異。
  function squareAt(x, y, width, height) {
    const d = S.dpr, side = Math.floor(Math.min(width*S.cw, height*S.chh)*d);
    return {left:Math.round(sx(x)*d-side/2), top:Math.round(sy(y)*d-side/2), side};
  }

  // 同一像素尺寸共用 ▓ 的網點，讓每格只需填色一次。
  const pulsePatterns = new Map();
  function pulsePattern(dot) {
    if (!pulsePatterns.has(dot)) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = dot*2;
      const g = tile.getContext('2d');
      g.fillStyle = col('mint',1);
      g.fillRect(0,0,dot,dot);
      g.fillRect(dot,dot,dot,dot);
      pulsePatterns.set(dot,ctx.createPattern(tile,'repeat'));
    }
    return pulsePatterns.get(dot);
  }

  // 外形用裝置像素校正，能量圖案維持五欄、三列等寬字元。
  function drawCube(cx, cy, it, now, o = {}) {
    const pw = powOf(it), birth = o.born ? Math.min(1, (now-o.born)/600) : 1;
    const {left,top,side} = squareAt(cx,cy,7,4);
    if(side<3) return;
    const live=pw>0, ink=o.sel?'hi':live?'violet':'steel';
    const phase=reduced?0:now*.00064;
    const hair=Math.max(1,Math.round(side/88));
    const gap=Math.max(hair+1,Math.round(side*.037));
    ctx.save();
    ctx.setTransform(1,0,0,1,left,top);
    ctx.fillStyle=BGS;
    ctx.fillRect(0,0,side,side);
    // 有缺口的雙框。外圈四角各留一格，讓細線在低倍率下仍然分明。
    const line=(inset,cut,k)=>{
      const a=inset+cut, b=side-inset-hair, span=side-2*a;
      ctx.fillStyle=col(ink,k);
      ctx.fillRect(a,inset,span,hair); ctx.fillRect(a,b,span,hair);
      ctx.fillRect(inset,a,hair,span); ctx.fillRect(b,a,hair,span);
    };
    line(0,gap,live?1:.55);
    line(gap,0,live ? .72:.35);
    const cw=side/8, ch=side/4.5;
    const x0=(side-cw*5)/2, y0=(side-ch*3)/2;
    for(let j=0;j<3;j++)for(let i=0;i<5;i++){
      const x=Math.round(x0+cw*i), y=Math.round(y0+ch*j);
      const w=Math.round(x0+cw*(i+1))-x, h=Math.round(y0+ch*(j+1))-y;
      const f=.5+.5*Math.sin(2*Math.PI*((i-2)*.17+(j-1)*.23-phase));
      const charged=i<5*pw, forming=!reduced&&birth<1&&hash01(i*3.1+j*7.3)>birth;
      const rank=charged?Math.min(3,Math.floor(f*4)):0;
      const glyph=forming?garbChar(i*5+j,now):'·=▓█'[rank];
      const tone=forming?'hi':!charged?'graphite':['amethyst','violet','mint','enamel'][rank];
      ctx.fillStyle=col(tone,1);
      if(glyph==='█') ctx.fillRect(x,y,w,h);
      else if(glyph==='▓'){
          ctx.fillStyle=pulsePattern(Math.max(1,Math.round(side/54)));
          ctx.fillRect(x,y,w,h);
      }else{
        ctx.save(); ctx.translate(x+w/2,y+h/2);
        ctx.scale(w/S.cw,h/S.chh);
        glyphPx(glyph,0,0,col(tone,charged?1:.6),false);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /* ---------- 電池組合器：已完成的電池碰到就插進 5 個槽，湊滿 5 個合成脈波方塊 ---------- */
  const CB_W = 23, CB_H = 10, CB_N = 5, FUSE_MS = 2600;
  const combSlotX = (p, k) => p.x + 3 + k * 4;
  const combItems = p => { const a = []; for (const it of st().items) if (it.comb === p.id) a[it.ci] = it; return a; };
  const combCount = p => st().items.filter(i => i.comb === p.id).length;
  function combCells(p, now, add) {
    const n = combCount(p), x = p.x, y = p.y, fu = p._fuse ? Math.min(1, (now - p._fuse) / FUSE_MS) : -1;
    const glow = fu >= 0 || n >= 2 ? 'gold' : 'text', gk = fu >= 0 ? 0.95 : 0.55 + n * 0.08;
    let i = 0;
    const jit = j => !reduced && ((fu >= 0 && fu < 0.92 && hash01(j * 3.7 + Math.floor(now / 60)) < 0.12 + fu * 0.45) || (n === 4 && fu < 0 && hash01(j * 5.1 + Math.floor(now / 90)) < 0.07));
    const edge = (ex, ey, ch) => { const g = jit(i++); add(ex, ey, g ? garbChar(i * 7 + x, now) : ch, g ? 'hi' : glow, gk, true); };
    edge(x, y, '/'); for (let c = 1; c < CB_W - 1; c++) edge(x + c, y, '='); edge(x + CB_W - 1, y, '\\');
    for (let r = 1; r < CB_H - 1; r++) { edge(x, y + r, '|'); edge(x + CB_W - 1, y + r, '|'); }
    edge(x, y + CB_H - 1, '\\'); for (let c = 1; c < CB_W - 1; c++) edge(x + c, y + CB_H - 1, '='); edge(x + CB_W - 1, y + CB_H - 1, '/');
    for (let k = 1; k < CB_N; k++) for (let r = 2; r < CB_H - 2; r += 2) add(x + 1 + k * 4, y + r, ':', 'rain', 0.3);
    const its = combItems(p), ks = [0, 1, 2, 3, 4].filter(k => its[k]);
    // 有電池的槽之間，底座有能量流過
    if (ks.length >= 2 && fu < 0) { const a = combSlotX(p, ks[0]), b = combSlotX(p, ks[ks.length - 1]); for (let c = a; c <= b; c++) { const w = (((c - now / 110) % 4) + 4) % 4; add(c, y + CB_H - 1, w < 1 ? '~' : '=', 'blue', w < 1 ? 0.95 : 0.5, true); } }
    for (let k = 0; k < CB_N; k++) add(combSlotX(p, k), y + CB_H - 1, its[k] ? 'O' : 'o', its[k] ? 'gold' : 'rain', its[k] ? 1 : 0.45, true);
    if (fu < 0) for (let k = 0; k < CB_N; k++) if (!its[k]) add(combSlotX(p, k), y + 5, '.', 'rain', 0.3);
    // 上面的數量：3 個以上開始冒火花，4 個會閃
    const lab = fu >= 0 ? (reduced || Math.floor(now / 120) % 2 ? '>>>  <<<' : ' >>  << ') : `[ ${n}/${CB_N} ]`;
    addText(add, x + CB_W / 2, y, lab, fu >= 0 || n === 4 ? 'hi' : 'gold', n === 4 && fu < 0 && !reduced ? 0.6 + 0.4 * Math.sin(now / 150) : 0.95);
    if (n >= 3 && fu < 0 && !reduced) for (const k of ks) { const ph = Math.floor(now / 140) + k * 5; if (hash01(ph * 1.7) < 0.3 + (n - 3) * 0.25) add(combSlotX(p, k) + (hash01(ph) < 0.5 ? -1 : 1), y - 1, garbChar(ph, now), 'gold', 0.6); }
    // 合成：能量往中間收、電池滑到中間、中間長出方塊、最後一圈閃光
    if (fu >= 0 && !reduced) {
      const cx = x + 11;
      if (fu < 0.45) for (const k of ks) { const sxk = combSlotX(p, k), d = cx - sxk, m = Math.abs(d); for (let q = 1; q < m; q++) { const xx = sxk + Math.sign(d) * q, w = (q / m + fu * 4) % 1; if (w < 0.35) add(xx, y + 4, d > 0 ? '>' : '<', 'blue', 0.9); } }
      if (fu >= 0.55) {
        const g = Math.min(1, (fu - 0.55) / 0.35), hw = Math.round(1 + g * 2.5), hh = Math.round(g * 1.6);
        for (let c = -hw; c <= hw; c++) for (const r of [-hh - 1, hh]) add(cx + c, y + 5 + r, hash01(c * 3 + r + Math.floor(now / 50)) < 1 - g ? garbChar(c + r * 9, now) : r < 0 ? '-' : '-', 'hi', 0.95);
        for (let r = -hh; r < hh; r++) for (const c of [-hw, hw]) add(cx + c, y + 5 + r, '|', 'hi', 0.95);
      }
      if (fu > 0.86) { const r = (fu - 0.86) / 0.14 * 8; for (let a = 0; a < 16; a++) { const an = a / 16 * Math.PI * 2; add(Math.round(cx + Math.cos(an) * r * 2), Math.round(y + 5 + Math.sin(an) * r), '*', 'gold', 1 - (fu - 0.86) / 0.14); } }
    }
    const out = p.out || 'down', ot = n ? 'hi' : 'text';
    if (out === 'left') add(x - 1, y + CB_H - 1, '<', ot, 0.8, true); else if (out === 'right') add(x + CB_W, y + CB_H - 1, '>', ot, 0.8, true); else add(x + 11, y + CB_H, 'v', ot, 0.8, true);
  }
  // 槽裡的電池跟合成時滑到中間的電池（畫在物件那一層）
  function drawCombs(now) {
    for (const p of st().parts) if (p.type === 'comb') {
      const fu = p._fuse ? Math.min(1, (now - p._fuse) / FUSE_MS) : -1;
      combItems(p).forEach((it, k) => {
        if (!it) return;
        let x = combSlotX(p, k) + 0.5, kk = 1;
        if (fu >= 0.3) { const g = Math.min(1, (fu - 0.3) / 0.3), e = g * g * (3 - 2 * g); x += (p.x + 11.5 - x) * e; kk = Math.max(0, 1 - Math.max(0, fu - 0.5) / 0.12); }
        if (kk <= 0) return;
        drawBattery(sx(x), sy(p.y + CB_H - 1.6), 0, -1, store.task(it.task), now, { seed: hashStr(it.id), k: kk, sel: isSelId(it.id) });
      });
    }
  }
  function tickCombs(now) {
    const s = st();
    for (const p of s.parts) if (p.type === 'comb') {
      for (const it of s.items) if (it.comb === p.id) { it.x = combSlotX(p, it.ci) + 0.5; it.y = p.y + CB_H - 1.6; it.vx = it.vy = 0; it.belt = null; it.s = null; }
      if (p._fuse) { if (now - p._fuse >= FUSE_MS) combFinish(p, now); continue; }
      const its = combItems(p);
      if (its.filter(Boolean).length >= CB_N) { p._fuse = reduced ? now - FUSE_MS + 300 : now; fire('comb:fuse', { p }); continue; }
      for (const it of s.items) {
        if (it._held && it.ejected === p.id) it.ejected = null;
        if (it.kind !== 'battery' || it.comb || it.beacon || it.box || it.claw || it.stand || it.lift || it._held || it.wait > 0) continue;
        const t = store.task(it.task); if (!t || !t.achievedAt || t.fake || t.fusedAt) continue;
        const B = sim.body(it, null), hit = B.x1 >= p.x && B.x0 <= p.x + CB_W - 1 && B.y1 >= p.y - 0.5 && B.y0 <= p.y + CB_H - 1;
        // 退出時電池上半截還在槽裡，離開後才允許同一台再次吸入。
        if (it.ejected === p.id) { if (!hit) it.ejected = null; continue; }
        if (!hit) continue;
        const k = [0, 1, 2, 3, 4].find(q => !its[q]); if (k == null) break;
        delete it.fly; delete it.stand; it.comb = p.id; it.ci = k; its[k] = it;
        fire('comb:in', { p, it }); store.dirty();
      }
    }
  }
  function combFinish(p, now) {
    const its = combItems(p).filter(Boolean); p._fuse = null;
    if (its.length < CB_N) return;
    let ms = 0; const titles = [];
    for (const it of its) { const t = store.task(it.task); ms += taskMs(t); if (t) { titles.push(t.title); t.fusedAt = new Date().toISOString(); } removeItem(it, false); }
    const out = p.out || 'down', cx = p.x + CB_W / 2;
    const cube = { id: store.itemId(), kind: 'cube', task: null, sub: null, x: out === 'left' ? p.x - 4.5 : out === 'right' ? p.x + CB_W + 4.5 : cx, y: out === 'down' ? p.y + CB_H + 4 : p.y + CB_H - 1, vx: out === 'left' ? -5 : out === 'right' ? 5 : 0, vy: 0, belt: null, s: null, ejected: null, cube: { ms, n: titles.length, titles } };
    st().items.push(cube); S.born[cube.id] = now;
    stats().cubes++;
    ripple(cx, p.y + 5, 'full'); fire('comb:make', { p, it: cube }); say(`合成脈波方塊：${titles.length} 個任務 · ${durLong(ms)}`, 'ok'); store.dirty();
  }
  function combEject(p) {
    const its = combItems(p).filter(Boolean); if (!its.length || p._fuse) return false;
    // 手動退出只走底部中央，左右出口仍留給合成的方塊。和充電座一樣每半秒放一顆。
    const now = performance.now();
    its.forEach((it, j) => {
      delete it.comb; delete it.ci;
      Object.assign(it, { x: p.x + CB_W / 2, y: p.y + CB_H + 0.6, vx: 0, vy: 0, belt: null, s: null, ejected: p.id, wait: j * 0.5 });
      S.born[it.id] = now + it.wait * 1000;
    });
    store.dirty(); return true;
  }

  /* ---------- 脈波框架：放進脈波方塊，能量用完之前一直發出脈波 ---------- */
  const FR_W = 17, FR_H = 9, FR_RATE = [[60, '1 小時 → 1 分'], [6, '1 小時 → 10 分'], [1, '跟任務一樣長']];
  const frameCube = p => st().items.find(i => i.frame === p.id) || null;
  const cubeDur = (it, p) => Math.max(30, (it.cube ? it.cube.ms : 0) / 1000 / (p.rate || 60));
  // 方框的角扣、雙線與光點以同一個正方形為基準。格座標仍供選取、吸附和預覽使用。
  function frameCells(p, now, add) {
    const it = frameCube(p), run = !!it && powOf(it)>0;
    const x=p.x, y=p.y, cx=x+FR_W/2, cy=y+FR_H/2;
    const {left,top,side:n}=squareAt(cx,cy,FR_W,FR_H);
    const rim=run?'amethyst':'steel', clasp=run?'violet':it?'graphite':'enamel';
    const led=run?'mint':'steel';
    const hair=Math.max(1,Math.round(n/150)), gap=Math.max(hair+1,Math.round(n*.019));
    const arm=Math.round(n*.157), thick=Math.round(n*.057), rail=Math.round(n*.291);
    const mid=n/2, sec=reduced?0:now/1000;
    const mark=(i,j,glyph,tone,k,px,py,w,h,main=true)=>{
      const c=add(x+i,y+j,glyph,tone,k,main);
      c.tile=[left+Math.round(px),top+Math.round(py),w,h];
      c.baseGlyph=glyph;
      return c;
    };
    for(const v of [0,1]){
      const Y=(size,pad=0)=>v?n-size-pad:pad;
      const row=v*8;
      for(const u of [0,1]){
        const X=(size,pad=0)=>u?n-size-pad:pad;
        const col0=u*16;
        for(const pad of [0,gap]){
          mark(col0,row+1-2*v,'║',rim,.85,X(hair,pad),arm,hair,n-2*arm);
          mark(u?14:2,row,'═',rim,.95,X(rail-arm,arm),Y(hair,pad),rail-arm,hair);
        }
        mark(col0,row,'█',clasp,1,X(arm),Y(thick),arm,thick);
        mark(col0,row+1-2*v,'█',clasp,1,X(thick),Y(arm-thick,thick),thick,arm-thick);
        const bar=Math.round(n*.065);
        mark(u?12:4,row,'─',led,.87,X(bar,rail),Y(hair,Math.round(gap/2)),bar,hair);
        const dot=Math.max(2,Math.round(n*.019));
        mark(u?10:6,row,'▪',led,.96,X(dot,Math.round(n*.39)),Y(dot,0),dot,dot);
        const a=Math.round(n*.053),w=Math.max(1,Math.round(n*.011)),b=Math.round(n*.18);
        mark(u?14:2,v?6:2,'+',run?'enamel':'steel',.96,X(a,b-a/2),Y(w,b-w/2),a,w);
        mark(u?14:2,v?6:2,'+',run?'enamel':'steel',.96,X(w,b-w/2),Y(a,b-a/2),w,a);
      }
      const radius=Math.max(2,Math.round(n*.025));
      const jewel=mark(8,row,'◆',led,run ? .92+.08*Math.sin(sec*4):.7,mid-radius,Y(2*radius),2*radius,2*radius);
      jewel.diamond=true;
      const bar=Math.round(n*.33), w=Math.max(1,Math.round(n*.014));
      mark(v?13:3,4,'┃',run?'mint':'graphite',run ? .84+.15*Math.cos(sec*5):.5,Y(w,Math.round(n*.18)),mid-bar/2,w,bar);
    }
    if(!it) rowAt(add,x+4,y+4,'[       ]','rain',.48,false);
    if(run&&!reduced){
      // 三道方形脈波。連續外移，逐圈淡出，不用亂碼蓋過中央的能量圖案。
      const dot=Math.max(1,Math.round(n/76));
      for(let i=0;i<3;i++){
        const f=(sec*.62+i/3)%1, outer=Math.round(n*(.56+f*.31)), a=(1-f)*.78;
        for(const sign of [-1,1]){
          const pos=mid+sign*outer-dot/2;
          for(let j=-6;j<=6;j++){
            const q=mid+j*n/10-dot/2;
            mark(8+j,sign>0?9:-1,'·',i===1?'violet':'mint',a,q,pos,dot,dot,false);
            if(Math.abs(j)<5) for(const t of [-1,1])
              mark(sign>0?18:-2,j+4,':','violet',a,pos,q+t*n/43,dot,dot,false);
          }
        }
      }
    }
    if(it) addText(add,cx,y+FR_H+(run&&!reduced?4:0),run?'脈波 '+fmt(powOf(it)*cubeDur(it,p)*1000):'能量用完',run?'gold':'text',run ? .9:.5);
  }
  function frameInstall(p, it, now) {
    delete it.box; delete it.bt; delete it.fly; delete it._nf;
    it.frame = p.id; it.belt = null; it.s = null; it.vx = it.vy = 0; it.x = p.x + FR_W / 2; it.y = p.y + 6.5;
    const ss = stats(); ss.pulses++;
    if (it.cube && !it.cube.used) { it.cube.used = true; ss.taskMs += it.cube.ms || 0; }
    ripple(p.x + FR_W / 2, p.y + 4, 'full'); fire('frame:in', { p, it }); say(`${pname(p)}：脈波開始（${durText(powOf(it) * cubeDur(it, p))}）`, 'ok'); store.dirty();
  }
  function frameEject(p) {
    const it = frameCube(p); if (!it) return false;
    const R = p.out === 'left' ? -1 : 1; delete it.frame;
    it.x = p.x + FR_W / 2 + R * 13; it.y = p.y + FR_H - 1; it.vx = R * 5; it.vy = -6; it._nf = p.id;
    fire('frame:out', { p, it }); store.dirty(); return true;
  }
  function tickFrames(now) {
    const s = st(), dt = Math.min(0.25, (now - (S.frT || now)) / 1000); S.frT = now;
    for (const it of s.items) if (it.frame) { const p = sim.byId(s, it.frame); if (!p || p.type !== 'frame') { delete it.frame; it.vy = 0; continue; } it.x = p.x + FR_W / 2; it.y = p.y + 6.5; it.vx = it.vy = 0; it.belt = null; it.s = null; }
    for (const p of s.parts) if (p.type === 'frame') {
      const cur = frameCube(p);
      if (cur && powOf(cur) > 0) {
        const was = powOf(cur), ss = stats(), before = Math.floor(ss.runMs / 1000);
        cur.pow = Math.max(0, was - dt / cubeDur(cur, p)); ss.runMs += dt * 1000;
        if (Math.floor(ss.runMs / 1000) !== before) store.dirty();
        if (cur.pow <= 0) { fire('frame:empty', { p, it: cur }); say(`${pname(p)}：脈波結束`, 'warn'); store.dirty(); }
      }
      for (const it of s.items) {
        if (it.kind !== 'cube' || it.frame || it.box || it.claw || it.lift || it._held || it.wait > 0) continue;
        const B = sim.body(it, null), hit = B.x1 >= p.x && B.x0 <= p.x + FR_W - 1 && B.y1 >= p.y && B.y0 <= p.y + FR_H - 1;
        if (it._nf === p.id) { if (!hit) delete it._nf; continue; }
        if (!hit || powOf(it) <= 0) continue;
        if (cur && powOf(cur) > 0) continue;
        if (cur) frameEject(p);
        frameInstall(p, it, now); break;
      }
    }
  }

  /* ---------- 夾取平臺：貼在輸送帶上，東西走到中間就停住等夾子夾走，後面的排隊 ---------- */
  const PAD_W = 7;
  function padGeo(p) {
    const s = st(), b = p.belt && sim.byId(s, p.belt), G = b && sim.geo(s, b, null); if (!G || Math.abs(G.x1 - G.x0) < 0.3) return null;
    const cx = p.x + PAD_W / 2; if (cx < Math.min(G.x0, G.x1) || cx > Math.max(G.x0, G.x1)) return null;
    const y = Math.round(sim.yAt(G, cx) - 0.5) + 1; if (!Number.isFinite(y)) return null;
    return { G, y, cs: (cx - G.x0) / (G.x1 - G.x0) * G.L };
  }
  const padItem = p => (p._it && st().items.find(i => i.id === p._it && i.belt === p.belt)) || null;
  function padCells(p, now, add) {
    const on = !!p.belt, it = on && padItem(p);
    const tone = !on ? 'yellow' : p.off ? 'text' : it ? 'gold' : 'orange', k = p.off ? 0.45 : 0.9;
    for (let i = 0; i < PAD_W; i++) add(p.x + i, p.y, i === 0 ? '[' : i === PAD_W - 1 ? ']' : p.off ? '-' : '=', tone, k, true);
  }
  function snapPad(p) {
    const s = st(); let best = null, bd = 2.5;
    for (const b of s.parts) if (b.type === 'belt') {
      const P = padGeo({ ...p, belt: b.id }); if (!P) continue;
      const d = Math.abs(P.y - p.y); if (d < bd) { bd = d; best = { b, y: P.y }; }
    }
    if (best) { p.belt = best.b.id; p.y = best.y; } else delete p.belt;
  }
  function tickPads() {
    for (const p of st().parts) if (p.type === 'pad') {
      if (p.belt) { const P = padGeo(p); if (!P) { delete p.belt; p._it = null; store.dirty(); continue; } if (p.y !== P.y) p.y = P.y;
        const it = p.off ? null : st().items.find(i => i.belt === p.belt && !i.claw && Math.abs(i.s - P.cs) < 0.05);
        if (it && p._it !== it.id) fire('pad:in', { p, it });
        p._it = it ? it.id : null;
      } else p._it = null;
    }
  }

  /* ---------- 平臺 <------->：兩端可以拉長；夾子的輪子夾在平臺上，自己沿著平臺跑 ---------- */
  const RAIL_MIN = 5, RAIL_MAX = 160, CLAW_W = 3, CLAW_LMAX = 34;
  const railOf = c => (c.rail && sim.byId(st(), c.rail)) || null;
  const railRange = R => ({ lo: R.x + 1, hi: R.x + R.w - 1 - CLAW_W });
  const clawX = c => Math.round(c._cx ?? c.x);
  const clawL = c => Math.max(1, Math.round(c._L ?? 1));
  const clawFilter = c => st().parts.find(f => f.type === 'filt' && f.claw === c.id);
  function railCells(p, now, add) {
    const skip = new Set();
    for (const c of st().parts) if (c.type === 'claw' && c.rail === p.id) for (let i = 0; i < CLAW_W; i++) skip.add(clawX(c) + i);
    const d = S.drag && S.drag.kind === 'railw' && S.drag.p === p ? S.drag.side : null, hv = !d && S.hover === p.id && S.mouse ? railEdge(p, S.mouse) : null, hot = d || hv;
    for (let i = 0; i < p.w; i++) {
      const x = p.x + i; if (skip.has(x)) continue;
      const end = i === 0 || i === p.w - 1, lit = (hot === 'l' && i <= 1) || (hot === 'r' && i >= p.w - 2);
      add(x, p.y, i === 0 ? '<' : i === p.w - 1 ? '>' : '-', lit ? 'gold' : 'text', lit ? 1 : end ? 0.9 : 0.7, true);
    }
  }
  // 平臺好點一點：上下各多一列都算點到
  const railHit = (p, c) => Math.abs(c.y - (p.y + 0.5)) < 1.1 && c.x >= p.x - 1 && c.x < p.x + p.w + 1;
  // 兩端各兩格：不用先選取，直接拖就改長度
  function railEdge(p, c) {
    if (p.type !== 'rail' || !railHit(p, c)) return null;
    const x = Math.floor(c.x); return x <= p.x + 1 ? 'l' : x >= p.x + p.w - 2 ? 'r' : null;
  }
  function clawCells(p, now, add) {
    const R = railOf(p), x = clawX(p), y = R ? R.y : p.y, L = clawL(p), held = !!p._it, moving = p._st === 'go';
    const wh = moving && !reduced ? (Math.floor((p._cx || 0) * 2) % 2 ? 'O' : 'o') : 'o';
    add(x, y, wh, R ? 'text' : 'yellow', 0.9, true); add(x + 1, y, '=', 'text', 0.8, true); add(x + 2, y, wh, R ? 'text' : 'yellow', 0.9, true);
    for (let r = 1; r < L + 1; r++) add(x + 1, y + r, '|', 'rain', 0.7, true);
    const hy = y + 1 + L;
    if (held) { add(x, hy, '>', 'orange', 1, true); add(x + 1, hy, '-', 'orange', 0.9, true); add(x + 2, hy, '<', 'orange', 1, true); }
    else { add(x, hy, '/', 'orange', 0.95, true); add(x + 2, hy, '\\', 'orange', 0.95, true); }
    // 選取中：平臺上方標出夾的位置、放的位置；兩個字可以直接拖
    if (R && (isSelId(p.id) || (S.clawPick && S.clawPick.id === p.id))) {
      const d = S.drag && S.drag.kind === 'clawmk' && S.drag.p === p ? S.drag.which : null;
      // 投影線：從平臺往下畫到會夾到／放到的地方，最後一格是 v；放的位置下面沒有可以放的地方就畫到夾子搆不到為止、顏色變暗
      for (const w of ['a', 'b']) {
        const cx = p[w] + 1, h = floorHit(cx + 0.5, R.y + 1.5), lim = R.y + 1 + CLAW_LMAX, end = Math.min(Math.ceil(h.y) - 1, lim), good = w === 'a' || h.ok;
        const tone = w === 'a' ? 'green' : 'gold', ropeEnd = clawX(p) === p[w] ? R.y + 1 + L : -1;
        for (let r = R.y + 1; r <= end; r++) {
          if (r <= ropeEnd) continue;
          add(cx, r, r === end && h.y <= lim + 1 ? 'v' : ':', good ? tone : 'text', r === end ? (good ? 0.85 : 0.4) : (good ? 0.4 : 0.22));
        }
      }
      for (const w of ['a', 'b']) { const P = clawMarkPos(p, w); add(P.x + 0.5, P.y, w === 'a' ? '夾' : '放', w === 'a' ? 'green' : 'gold', d === w ? 1 : 0.9, false, 2); if (d === w) { add(P.x - 0.5, P.y, '<', 'hi', 0.8); add(P.x + 3, P.y, '>', 'hi', 0.8); } }
    }
  }
  function snapClaw(p) {
    const s = st(); let best = null, bd = 3;
    for (const R of s.parts) if (R.type === 'rail') {
      const dy = Math.abs(p.y - R.y); if (dy > 2) continue;
      const { lo, hi } = railRange(R); if (hi < lo || p.x + 1 < R.x - 1 || p.x + 1 > R.x + R.w) continue;
      if (dy < bd) { bd = dy; best = R; }
    }
    if (!best) { delete p.rail; p._cx = p.x; return; }
    const { lo, hi } = railRange(best);
    p.rail = best.id; p.y = best.y; p.x = clamp(p.x, lo, hi); p._cx = p.x; p._rx = best.x;
    if (p.a == null) p.a = lo; if (p.b == null) p.b = hi;
    p.a = clamp(p.a, lo, hi); p.b = clamp(p.b, lo, hi);
  }
  // 往下最先碰到的東西：y 是高度；ok 表示可以把東西放在上面（輸送帶、箱子、展示架、充電座、輸送帶上的東西）
  function floorHit(x, y0, skipIt) {
    const s = st(); let best = s.grid.rows + 4, ok = false;
    const at = (y, good) => { if (y < best) { best = y; ok = good; } };
    for (const b of s.parts) if (b.type === 'belt') {
      const G = sim.geo(s, b, null); if (!G) continue;
      if (x < Math.min(G.x0, G.x1) || x > Math.max(G.x0, G.x1)) continue;
      const yb = sim.yAt(G, x); if (yb != null && yb - 0.5 >= y0 - 0.05) at(yb - 0.5, true);
    }
    for (const q of s.parts) {
      if (q.type === 'rail') { if (x >= q.x && x < q.x + q.w && q.y >= y0 - 0.05) at(q.y, true); continue; }   // 平臺上面可以放東西
      if (['belt', 'claw', 'text', 'det', 'axle', 'lift', 'portal', 'catapult', 'pad'].includes(q.type) || ((q.type === 'filt' || q.type === 'boost') && q.claw)) continue;
      if (q.type === 'box') { const G = sim.boxGeo(q, sim.boxCount(s, q)); if (x >= G.left && x <= G.right + 1 && G.top >= y0 - 0.05) at(G.top, true); continue; }
      if (q.type === 'beacon') { if (x >= q.x + 1 && x < q.x + BC_W - 1 && q.y + 1 >= y0 - 0.05) at(q.y + 1, true); continue; }
      const r = partRect(q); if (r && x >= r.x0 && x < r.x1 + 1 && r.y0 >= y0 - 0.05) at(r.y0, q.type === 'stand' || q.type === 'charger' || q.type === 'comb' || q.type === 'frame');
    }
    for (const it of s.items) {
      if (it === skipIt || it.box || it.claw || it.beacon || it.comb || it.frame || it.lift || it.fly) continue;
      const B = sim.body(it, null); if (x >= B.x0 && x <= B.x1 && B.y0 >= y0 - 0.05) at(B.y0, !!(it.belt || it.stand || it.rest));
    }
    return { y: best, ok };
  }
  const floorAt = (x, y0, skipIt) => floorHit(x, y0, skipIt).y;
  // 夾得到的東西：正下方、頂端在夾頭下面
  function clawTarget(p, x, y0) {
    let best = null, by = Infinity;
    for (const it of st().items) {
      if (it.box || it.claw || it.beacon || it.comb || it.frame || it.lift || it.fly || it._held) continue;
      const B = sim.body(it, null); if (x < B.x0 - 0.2 || x > B.x1 + 0.2 || B.y0 < y0 - 0.6) continue;
      if (B.y0 < by) { by = B.y0; best = it; }
    }
    return best ? { it: best, top: by } : null;
  }
  const clawOk = p => { const f = clawFilter(p); return it => !f || kindMatch(it, f.kind || 'battery'); };
  // 從 y0 往下：最上面那個東西符合篩選器就夾它；下面是箱子就從箱子裡拿最早放進去的符合的
  function clawFind(p, hx, y0) {
    const s = st(), R = railOf(p); if (!R) return null;
    const tg = clawTarget(p, hx, y0), fl = Math.min(floorAt(hx, y0), tg ? tg.top : Infinity), ok = clawOk(p);
    if (fl - R.y - 1 > CLAW_LMAX) return null;
    if (tg && Math.abs(tg.top - fl) < 0.3) return ok(tg.it) ? { it: tg.it, top: fl } : null;
    const box = s.parts.find(b => b.type === 'box' && (G => hx >= G.left && hx <= G.right + 1 && Math.abs(G.top - fl) < 0.3)(sim.boxGeo(b, sim.boxCount(s, b))));
    if (box) { const it = s.items.filter(i => i.box === box.id).sort((a, b) => a.bt - b.bt).find(ok); if (it) return { it, box, top: fl }; }
    // 燈塔：只拿沒電的電池（亮著的不動）
    const bc = s.parts.find(b => b.type === 'beacon' && hx >= b.x + 1 && hx < b.x + BC_W - 1 && Math.abs(b.y + 1 - fl) < 0.3);
    if (bc) { const it = beaconItem(bc); if (it && powOf(it) <= 0 && ok(it)) return { it, beacon: bc, top: fl }; }
    // 脈波框架：只拿能量用完的方塊
    const fr = s.parts.find(b => b.type === 'frame' && hx >= b.x && hx <= b.x + FR_W && Math.abs(b.y - fl) < 0.3);
    if (fr) { const it = frameCube(fr); if (it && powOf(it) <= 0 && ok(it)) return { it, frame: fr, top: fl }; }
    return null;
  }
  const clawBoost = c => st().parts.find(q => q.type === 'boost' && q.claw === c.id);
  const clawMul = c => { const b = clawBoost(c); return b ? b.mul * (b._burst > performance.now() ? 2 : 1) : 1; };
  const clawBoostPos = c => ({ x: clawX(c) + 1, y: c.y - 1 - (clawFilter(c) ? 1 : 0) });
  // 夾／放兩個字的位置：夾子停在那裡、上面又裝了東西，字就往上排
  function clawMarkPos(p, w) {
    const R = railOf(p), v = p[w] ?? clawX(p), n = (clawFilter(p) ? 1 : 0) + (clawBoost(p) ? 1 : 0);
    return { x: v, y: R.y - 1 - (Math.abs(clawX(p) - v) <= 3 ? n : 0) };
  }
  function clawMarkAt(c) {
    const p = S.sel && S.sel.kind === 'part' && sim.byId(st(), S.sel.id); if (!p || p.type !== 'claw' || !railOf(p)) return null;
    for (const w of ['a', 'b']) { const P = clawMarkPos(p, w); if (Math.floor(c.y) === P.y && c.x >= P.x + 0.3 && c.x <= P.x + 2.7) return { p, which: w }; }
    return null;
  }
  // 設定夾／放的位置：不能跟另一個在同一點（至少差兩格）
  function setClawMark(p, w, cx) {
    const R = railOf(p); if (!R) return false;
    const { lo, hi } = railRange(R), o = p[w === 'a' ? 'b' : 'a'];
    let v = clamp(Math.round(cx - 1.5), lo, Math.max(lo, hi));
    if (o != null && hi - lo >= 2 && Math.abs(v - o) < 2) { v = v >= o ? o + 2 : o - 2; if (v < lo || v > hi) v = v < lo ? o + 2 : o - 2; if (v < lo || v > hi) return false; }
    if (p[w] === v) return false;
    p[w] = v; store.dirty(); return true;
  }
  const heldTop = it => it.y - sim.body({ ...it, belt: null }, null).y0;
  const heldBot = it => sim.body({ ...it, belt: null }, null).y1 - it.y;
  function clawGo(p, x, then) { p._st = 'go'; p._goal = x; p._then = then; }
  // 跑一輪：夾的位置下面有東西可以夾才出發，不然留在原地
  function clawStart(p) {
    if (p._st && p._st !== 'idle') return false; const R = railOf(p); if (!R) return false;
    if (p._it) { clawGo(p, p.b, 'drop'); return true; }
    if (!clawFind(p, p.a + 1.5, R.y + 2)) return false;
    clawGo(p, p.a, 'down'); fire('claw:start', { p }); return true;
  }
  function clawGrab(p, it) {
    delete it.box; delete it.bt; delete it.stand; delete it.beacon; delete it.frame;
    it.claw = p.id; it.belt = null; it.s = null; it.vx = it.vy = 0; p._it = it.id; store.dirty(); fire('claw:grab', { p, it });
  }
  function clawRelease(p) {
    const it = st().items.find(i => i.id === p._it); p._it = null;
    if (it) { delete it.claw; it.vx = it.vy = 0; fire('claw:drop', { p, it }); }
    store.dirty();
  }
  function tickClaws(now) {
    const s = st(), dt = Math.min(0.05, (now - (S.clawT || now)) / 1000); S.clawT = now;
    for (const p of s.parts) {
      if (p.type !== 'claw') continue;
      const R = railOf(p);
      if (!R) { if (p._it) clawRelease(p); continue; }
      if (S.drag && S.drag.p === p && S.drag.kind !== 'clawmk') { p._cx = p.x; continue; }
      if (p._cx == null) p._cx = p.x; if (p._L == null) p._L = 1; if (!p._st) p._st = 'idle';
      // 平臺被拖走或改長度：夾子跟著走、不能超出平臺
      if (p._rx != null && p._rx !== R.x) { const d = R.x - p._rx; p._cx += d; if (p.a != null) p.a += d; if (p.b != null) p.b += d; if (p._goal != null) p._goal += d; }
      p._rx = R.x; p.y = R.y;
      const { lo, hi } = railRange(R), top = Math.max(lo, hi);
      p.a = clamp(p.a ?? lo, lo, top); p.b = clamp(p.b ?? hi, lo, top); p._cx = clamp(p._cx, lo, top);
      if (hi - lo >= 2 && Math.abs(p.a - p.b) < 2) p.b = p.a + 2 <= hi ? p.a + 2 : p.a - 2;
      let held = p._it ? s.items.find(i => i.id === p._it && i.claw === p.id) : null;
      if (p._it && !held) { p._it = null; if (p._st === 'down' || p._st === 'drop') p._st = 'up'; }
      const k = clawMul(p), hx = p._cx + 1.5, headY = () => R.y + 1 + p._L, rope = 8 * k * dt;
      if (p._st === 'idle') {
        p._L = Math.max(1, p._L - rope);
        if (p.mode !== 'sig' && p.mode !== 'off' && now >= (p._wait || 0) && p._L <= 1) { p._wait = now + 150; clawStart(p); }
      } else if (p._st === 'go') {
        const d = p._goal - p._cx, v = 10 * k * dt;
        if (Math.abs(d) <= v) { p._cx = p._goal; p._st = p._then; if (p._st === 'idle') p._wait = now + 300; }
        else p._cx += Math.sign(d) * v;
      } else if (p._st === 'drop') {
        // 到了放的位置：下面有可以放的地方（輸送帶、箱子…）才往下放，不然在原本的高度直接鬆開
        if (!held) p._st = 'up';
        else {
          const bot = headY() + heldTop(held) + heldBot(held), h = floorHit(hx, bot - 0.3, held);
          if (h.ok && h.y - 0.4 - bot + p._L <= CLAW_LMAX) p._st = 'down';
          else { clawRelease(p); held = null; p._st = 'up'; }
        }
      } else if (p._st === 'down') {
        const hy = headY();
        if (held) {
          const bot = hy + heldTop(held) + heldBot(held), fl = floorAt(hx, bot - 0.3, held);
          if (bot + rope >= fl - 0.4 || p._L >= CLAW_LMAX) { p._L += Math.max(0, Math.min(rope, fl - 0.4 - bot)); clawRelease(p); held = null; p._st = 'up'; }
          else p._L += rope;
        } else {
          const tg = clawTarget(p, hx, hy), fl = Math.min(floorAt(hx, hy), tg ? tg.top : Infinity);
          if (hy + rope >= fl - 0.05 || p._L >= CLAW_LMAX) {
            p._L = Math.max(1, Math.min(p._L + rope, fl - R.y - 1));
            const f = clawFind(p, hx, hy - 0.5);
            if (f) { if (f.beacon) { delete f.it.beacon; fire('beacon:out', { p: f.beacon, it: f.it }); } clawGrab(p, f.it); if (f.box) { S.boxFx[f.box.id + 'o'] = now; fire('box:out', { it: f.it, p: f.box }); } }
            else p._fail = true;
            p._st = 'up';
          } else p._L += rope;
        }
      } else if (p._st === 'up') {
        p._L -= rope;
        if (p._L <= 1) {
          p._L = 1;
          if (held) clawGo(p, p.b, 'drop');
          else { p._st = 'idle'; p._wait = now + (p._fail ? 800 : 300); p._fail = false; }
        }
      }
      p.x = clawX(p);
      if (held) { held.x = hx; held.y = R.y + 1 + p._L + heldTop(held); held.vx = held.vy = 0; held.belt = null; }
    }
  }

  /* ---------- 展示架：插座＋柱子＋底座，電池插在上面；底座對齊並排會拼成一整排，高度可以調 ---------- */
  const STAND_W = 5, STAND_HMAX = 24;
  const standH = p => clamp(p.h ?? 2, 0, STAND_HMAX);
  const standFoot = p => p.y + standH(p) + 1;
  const standItem = p => st().items.find(i => i.stand === p.id);
  const standNb = (p, side) => st().parts.find(q => q.type === 'stand' && q !== p && standFoot(q) === standFoot(p) && (side < 0 ? q.x + STAND_W === p.x : q.x === p.x + STAND_W));
  function standCells(p, now, add) {
    const h = standH(p), it = standItem(p), L = standNb(p, -1), R = standNb(p, 1);
    const hot = S.standFx[p.id] && now - S.standFx[p.id] < 320;
    const x=p.x,y=p.y;
    rowAt(add,x,y,'[═ ═]','enamel');
    add(x+2,y,it && hot && !reduced ? garbChar(x*7,now) : it ? '╧' : 'o', it ? (hot ? 'yellow' : 'enamel') : 'rain', it ? 1 : .6,true);
    for(let j=1;j<=h;j++) rowAt(add,x+1,y+j,'│ │','steel');
    rowAt(add,x,y+h+1,(L?'═':'╱')+'═══'+(R?'═':'╲'),'steel');
  }
  // 插著的電池固定在插座上；沒插東西的展示架接住掉下來的電池
  function tickStands(now) {
    const s = st(), stands = s.parts.filter(p => p.type === 'stand');
    for (const it of s.items) if (it.stand) {
      const p = sim.byId(s, it.stand);
      if (!p || p.type !== 'stand') { delete it.stand; it.vy = 0; continue; }
      it.x = p.x + 2.5; it.y = p.y + 0.35; it.vx = it.vy = 0; it.belt = null; it.s = null;
    }
    for (const p of stands) {
      if (standItem(p)) continue;
      const cx = p.x + 2.5;
      const it = s.items.find(i => (i.kind === 'battery' || i.kind === 'fbat') && !i.stand && !i.claw && !i.beacon && !i.box && !i.belt && !i._held && !i.lift && !i.fly && !(i.wait > 0) && i.vy >= 0 && Math.abs(i.x - cx) < 2.2 && i.y >= p.y - 1.2 && i.y <= p.y + 1.6);
      if (it) { it.stand = p.id; it.x = cx; it.y = p.y + 0.35; it.vx = it.vy = 0; S.standFx[p.id] = now; fire('stand:in', { p, it }); store.dirty(); }
    }
  }
  function snapStand(p) {
    const s = st(); let best = null, bd = 2.6;
    for (const q of s.parts) {
      if (q.type !== 'stand' || q === p) continue;
      const fq = standFoot(q); if (Math.abs(standFoot(p) - fq) > 2) continue;
      for (const nx of [q.x + STAND_W, q.x - STAND_W]) { const d = Math.abs(p.x - nx); if (d < bd && !s.parts.some(o => o.type === 'stand' && o !== p && o !== q && o.x === nx && standFoot(o) === fq)) { bd = d; best = { x: nx, f: fq }; } }
    }
    if (best) { p.x = best.x; p.y = best.f - standH(p) - 1; }
  }
  function standHeight(p, h) {
    const f = standFoot(p); p.h = clamp(h, 0, STAND_HMAX); p.y = f - p.h - 1;
    const y0 = p.y; clampPart(p); if (p.y !== y0) p.h = clamp(f - p.y - 1, 0, STAND_HMAX);
    store.dirty();
  }
  // 選取中的展示架：上下拖插座那一列是調高度（底座不動）
  function standEdge(p, c) { return p.type === 'stand' && isSelId(p.id) && Math.floor(c.y) === p.y && c.x >= p.x && c.x < p.x + STAND_W ? 'h' : null; }

  /* ---------- 派發點：派出已完成的電池（不算自動派發、也不歸智能模式管） ---------- */
  function achHome() {
    return store.state.tasks.filter(t => t.achievedAt && batteryWhere(t) === 'home').sort((a, b) => (a.achievedAt < b.achievedAt ? -1 : 1));
  }
  function tickAchOut(now) {
    for (const o of st().parts) {
      if (o.type !== 'outlet' || !o.ach || now - (o._at || 0) < 900) continue;
      o._at = now;
      // 每一輪每顆只派一次：掉回倉庫的不會一直被重新派出來
      const sent = o._sent || (o._sent = new Set()), t = achHome().find(x => !sent.has(x.id) && !x.fusedAt);
      if (!t) { o.ach = false; o._sent = null; store.dirty(); say(`派發點 ${o.label}：已完成的電池都派出來了`, 'ok'); continue; }
      const r = sim.spawn('battery', t.id, null, o.id); if (!r) continue;
      sent.add(t.id);
      spawnFx(r); store.log('dispatch', t.id); store.dirty();
    }
  }

  /* ---------- 通量偵測模塊：[ ] 框住一段路，東西穿過去就通知接在上面的監測器 ---------- */
  const DET_MIN = 3, DET_MAX = 40;
  const detLen = p => clamp(p.w || 7, DET_MIN, DET_MAX);
  const detMon = p => st().parts.find(m => m.type === 'monitor' && m.det === p.id);
  // 偵測範圍（格，浮點）：橫的上下各多抓一點，斜的輸送帶、立著的電池也抓得到
  function detZone(p) {
    const n = detLen(p);
    return p.rot ? { x0: p.x - 0.8, x1: p.x + 1.8, y0: p.y, y1: p.y + n } : { x0: p.x, x1: p.x + n, y0: p.y - 0.6, y1: p.y + 1.6 };
  }
  // 監測器接上去的位置：橫的在正上方（監測器底下的接點對準中間），直的貼在右邊
  function detSlot(d) {
    const n = detLen(d);
    return d.rot ? { x: d.x + 1, y: d.y + Math.floor((n - 1) / 2) - 1 } : { x: d.x + Math.floor((n - 1) / 2) - 3, y: d.y - 3 };
  }
  function detCells(p, now, add) {
    const n = detLen(p), q = S.detFx[p.id] ? now - S.detFx[p.id] : 9999, hot = q < 360, busy = S.detIn[p.id] && S.detIn[p.id].size, m = detMon(p);
    const edge = hot ? 'yellow' : m ? 'blue' : 'text';
    for (let i = 0; i < n; i++) {
      const x = p.rot ? p.x : p.x + i, y = p.rot ? p.y + i : p.y;
      if (i === 0 || i === n - 1) { add(x, y, p.rot ? '=' : i === 0 ? '[' : ']', edge, 0.9, true); continue; }
      if (hot) add(x, y, !reduced && q < 160 && (i + Math.floor(now / 50)) % 3 === 0 ? garbChar(i * 7 + p.x, now) : p.rot ? '|' : '-', 'yellow', 0.9, true);
      else if (busy) add(x, y, p.rot ? '|' : '-', 'blue', 0.7, true);
      else if (i % 2 === 0 || n <= 4) add(x, y, p.rot ? ':' : '.', 'rain', 0.5, true);
    }
  }
  // 東西有沒有在範圍裡：畫出來的範圍重疊就算；跑太快一格跳過去的，用上一幀到這一幀的連線補抓
  function segInRect(x0, y0, x1, y1, Z) {
    for (let k = 0; k <= 8; k++) { const x = x0 + (x1 - x0) * k / 8, y = y0 + (y1 - y0) * k / 8; if (x >= Z.x0 && x <= Z.x1 && y >= Z.y0 && y <= Z.y1) return true; }
    return false;
  }
  function tickDetectors(now) {
    const s = st(), dets = s.parts.filter(p => p.type === 'det');
    if (!dets.length) { S.detLast = {}; return; }
    const geo = geoMap().m, bodies = s.items.filter(it => !it.box && !(it.wait > 0)).map(it => ({ it, b: sim.body(it, geo) }));
    for (const p of dets) {
      const Z = detZone(p), prev = S.detIn[p.id] || new Set(), cur = new Set();
      for (const { it, b } of bodies) {
        let hit = b.x1 > Z.x0 && b.x0 < Z.x1 && b.y1 > Z.y0 && b.y0 < Z.y1;
        if (!hit) { const L = S.detLast[it.id]; if (L && Math.hypot(b.cx - L.x, b.cy - L.y) < 30) hit = segInRect(L.x, L.y, b.cx, b.cy, Z) && !prev.has(it.id); }
        if (!hit) continue;
        cur.add(it.id);
        if (!prev.has(it.id)) detPass(p, it, now);
      }
      S.detIn[p.id] = cur;
    }
    S.detLast = {}; for (const { it, b } of bodies) S.detLast[it.id] = { x: b.cx, y: b.cy };
  }
  function detPass(p, it, now) {
    S.detFx[p.id] = now; S.detN[p.id] = (S.detN[p.id] || 0) + 1; S.detName[p.id] = itemName(it); fire('det:pass', { p, it });
    const m = detMon(p); if (m) monPass(m, it);
  }
  function snapMonitor(m) {
    const s = st(); let best = null, bd = 3.6;
    for (const d of s.parts) {
      if (d.type !== 'det' || s.parts.some(q => q.type === 'monitor' && q !== m && q.det === d.id)) continue;
      const P = detSlot(d), dd = Math.hypot(m.x - P.x, (m.y - P.y) * 1.5); if (dd < bd) { bd = dd; best = { ...P, det: d.id }; }
    }
    delete m.det; if (best) { m.x = best.x; m.y = best.y; m.det = best.det; }
  }
  function detResize(p, n, keepEnd) {
    n = clamp(n, DET_MIN, DET_MAX); const o = detLen(p);
    if (keepEnd) { if (p.rot) p.y += o - n; else p.x += o - n; }
    p.w = n; clampPart(p); syncAttached(); store.dirty();
  }
  function rotateDet(p) {
    const n = detLen(p), h = (n - 1) / 2;
    if (p.rot) { const cy = p.y + h; p.rot = 0; p.x = Math.round(p.x - h); p.y = Math.round(cy); }
    else { const cx = p.x + h; p.rot = 1; p.x = Math.round(cx); p.y = Math.round(p.y - h); }
    clampPart(p); syncAttached(); S.born[p.id] = performance.now(); store.dirty(); fire('portal:rotate', { p });
    say(`${pname(p)} 轉成${p.rot ? '直' : '橫'}的`);
  }
  // 選取中的檢測機：拖兩端是調長度
  function detEdge(p, c) {
    if (p.type !== 'det' || !isSelId(p.id)) return null;
    const n = detLen(p);
    if (p.rot) { if (Math.abs(c.x - (p.x + 0.5)) > 1.2) return null; if (Math.abs(c.y - (p.y + 0.5)) < 0.7) return 'a'; if (Math.abs(c.y - (p.y + n - 0.5)) < 0.7) return 'b'; return null; }
    if (Math.abs(c.y - (p.y + 0.5)) > 0.9) return null;
    if (Math.abs(c.x - (p.x + 0.5)) < 0.9) return 'a'; if (Math.abs(c.x - (p.x + n - 0.5)) < 0.9) return 'b'; return null;
  }
  // 接在一起的東西跟著走：檢測機上的監測器、監測器旁邊的程式文字
  function syncAttached() {
    const s = st();
    for (const f of s.parts) if (f.type === 'filt' && f.claw) {
      const c = sim.byId(s, f.claw); if (!c || c.type !== 'claw' || !c.rail) { delete f.claw; continue; }
      f.x = clawX(c) - 1; f.y = c.y - 1;
    }
    for (const f of s.parts) if (f.type === 'filt' && f.box) {
      const b = sim.byId(s, f.box); if (!b || b.type !== 'box') { delete f.box; continue; }
      const P = filtSlot(b); if (P.x !== f.x || P.y !== f.y) { f.x = P.x; f.y = P.y; store.dirty(); }
    }
    for (const m of s.parts) if (m.type === 'monitor' && m.det) {
      const d = sim.byId(s, m.det); if (!d || d.type !== 'det') { delete m.det; continue; }
      const P = detSlot(d); if (P.x !== m.x || P.y !== m.y) { m.x = P.x; m.y = P.y; store.dirty(); }
    }
    for (const t of s.parts) if (t.type === 'text' && t.mon) {
      const m = sim.byId(s, t.mon); if (!m || m.type !== 'monitor') { delete t.mon; delete t.dx; delete t.dy; continue; }
      const x = m.x + (t.dx || 0), y = m.y + (t.dy || 0); if (x !== t.x || y !== t.y) { t.x = x; t.y = y; store.dirty(); }
    }
  }
  // 文字貼著監測器（左右空一格以內、上下貼著）就接上去，變成那台監測器的程式
  function textMonitor(t) {
    const R = partRect(t); if (!R) return null;
    return st().parts.find(m => m.type === 'monitor' && (r => r.x1 >= R.x0 - 2 && r.x0 <= R.x1 + 2 && r.y1 >= R.y0 - 1 && r.y0 <= R.y1 + 1)(partRect(m))) || null;
  }
  function attachText(t, m) {
    if (m) { t.mon = m.id; t.dx = t.x - m.x; t.dy = t.y - m.y; } else { delete t.mon; delete t.dx; delete t.dy; }
  }
  const progOf = m => st().parts.filter(t => t.type === 'text' && t.mon === m.id);

  /* ---------- 程式文字：一行一條「條件 → 動作」 ---------- */
  const PROG_HELP = '程式寫法：文字貼著監測器放，一行一條「條件 → 動作」，從上往下找第一條符合的\n' +
    '顯示：沒有 → 的行可以寫 {石頭} {電池} {子任務} {假能量塊} {總數} {名單} {子任務名單} {時間} {訊號} {通過} {最後}，會換成監測器看著的東西\n條件：任何／電池／石頭／子任務／假電池／假能量塊／生鏽／已完成／充滿／"名字裡的字"／x3（每 3 個才一次）\n' +
    '動作：訊號／煙花／音效／發射／說 一句話（{名} 換成東西的名字、{數} 是第幾個）／忽略\n' +
    '聲音：叮／咚／嗶／鈴／音階（每次往上一個音），後面可加 高、低，直接在監測器這裡響\n' +
    '例：石頭 x3 → 發射\n例：任何 → 音階\n例："CMPT" → 煙花, 說 {名} 過去了\n沒有 → 的行只是備註；沒寫程式時，每個東西通過都送訊號';
  const ARROW = /\s*(?:→|->|=>|⇒|＞|>)\s*/;
  const ANY_W = new Set(['任何', '全部', '所有', '東西', '*']), KIND_W = { 電池: 'battery', 任務: 'battery', 石頭: 'rock', 子任務: 'sub', 假能量塊: 'fe', 假能量: 'fe', 假電池: 'fbat', 生鏽: 'rust', 已完成: 'ach' }, FULL_W = new Set(['充滿', '滿', '已充滿']);
  const ACT_W = { 訊號: 'sig', 送訊號: 'sig', signal: 'sig', 煙花: 'fx', 效果: 'fxall', 效果生成器: 'fxall', 音效: 'snd', 聲音: 'snd', 發射: 'rk', 火箭: 'rk', 火箭炮: 'rk', 忽略: 'none', 停: 'none', 無: 'none', 不要: 'none' };
  const progCache = new Map();
  function parseProg(text) {
    if (progCache.has(text)) return progCache.get(text);
    const out = String(text || '').split('\n').map((ln, line) => {
      const raw = ln.trim();
      if (!raw || raw.startsWith('#') || raw.startsWith('//')) return { line, kind: 'note' };
      const m = raw.match(ARROW); if (!m) return { line, kind: 'note' };
      let L = raw.slice(0, m.index), R = raw.slice(m.index + m[0].length);
      const r = { line, kind: 'rule', any: false, kinds: [], full: false, names: [], every: 1, acts: [], at: m.index, alen: m[0].length };
      L = L.replace(/["“”「『']([^"“”」』']+)["“”」』']/g, (_, q) => { r.names.push(q.toLowerCase()); return ' '; });
      L = L.replace(/每\s*(\d+)\s*個?|[x×*]\s*(\d+)/gi, (_, a, b) => { r.every = clamp(parseInt(a || b, 10) || 1, 1, 999); return ' '; });
      for (const w of L.split(/[\s,，、]+/).filter(Boolean)) {
        if (ANY_W.has(w)) r.any = true; else if (KIND_W[w]) r.kinds.push(KIND_W[w]); else if (FULL_W.has(w)) r.full = true; else r.names.push(w.toLowerCase());
      }
      for (const seg of R.split(/[,，、+]/).map(x => x.trim()).filter(Boolean)) {
        const say_ = seg.match(/^(?:說|提示|say)\s*(.*)$/i);
        if (say_) { r.acts.push({ k: 'say', msg: say_[1] }); continue; }
        const tn = seg.match(/^(叮|咚|嗶|鈴|音階)\s*(高|低)?$/);
        if (tn) { r.acts.push({ k: 'tone', snd: { 叮: 'ding', 咚: 'dong', 嗶: 'beep', 鈴: 'bell', 音階: 'scale' }[tn[1]], shift: tn[2] === '高' ? 12 : tn[2] === '低' ? -12 : 0 }); continue; }
        const k = ACT_W[seg]; if (!k) return { line, kind: 'bad', at: m.index, alen: m[0].length };
        r.acts.push({ k });
      }
      if (!r.acts.length) return { line, kind: 'bad', at: m.index, alen: m[0].length };
      return r;
    });
    if (progCache.size > 200) progCache.clear();
    progCache.set(text, out); return out;
  }
  function itemName(it) {
    const t = it.task && store.task(it.task);
    if (it.kind === 'rock') return it.fe ? '假能量塊' : '石頭';
    if (it.kind === 'cube') return '脈波方塊';
    if (it.kind === 'sub') { const sb = t && t.subs.find(x => x.id === it.sub); return sb ? sb.title : '子任務'; }
    return t ? t.title : '電池';
  }
  function condMatch(r, it) {
    if (r.kinds.length && !r.kinds.every(k => kindMatch(it, k))) return false;
    if (r.full) { const t = it.kind === 'battery' && it.task && store.task(it.task); if (!t || !store.full(t)) return false; }
    if (r.names.length) { const nm = (itemName(it) + ' ' + (it.kind === 'sub' && it.task && store.task(it.task) ? store.task(it.task).title : '')).toLowerCase(); if (!r.names.every(w => nm.includes(w))) return false; }
    return true;
  }
  function monPass(m, it) {
    const rules = [];
    for (const t of progOf(m)) for (const r of parseProg(t.text)) if (r.kind === 'rule') rules.push({ r, t });
    if (!rules.length) { monSignal(m); return; }   // 沒寫程式：每個東西通過都送訊號
    for (const { r, t } of rules) {
      if (!condMatch(r, it)) continue;
      const key = t.id + ':' + r.line, n = (S.ruleN[key] || 0) + 1; S.ruleN[key] = n;
      if (r.every > 1 && n % r.every) continue;
      S.ruleFx[key] = performance.now();
      const fill = msg => (msg || '{名}').replace(/\{名\}/g, itemName(it)).replace(/\{數\}/g, String(n));
      for (const a of r.acts) {
        if (a.k === 'sig') monSignal(m); else if (a.k === 'fx') monSignal(m, 'fx'); else if (a.k === 'rk') monSignal(m, 'rocket');
        else if (a.k === 'snd') monSignal(m, 'fxsnd'); else if (a.k === 'fxall') monSignal(m, 'fxall');
        else if (a.k === 'tone') playTone(a.snd, a.shift, m.x + 3, m.y - 1, n - 1);
        else if (a.k === 'say') say(fill(a.msg));
      }
      return;
    }
  }
  function progCells(p, now, add) {
    const tone = p.color || 'hi', P = parseProg(p.text), m = sim.byId(st(), p.mon), V = m ? monVars(m) : null, tq = S.txFx[p.id] ? now - S.txFx[p.id] : 9999;
    p.text.split('\n').forEach((ln0, r) => {
      const R0 = P[r] || { kind: 'note' }, disp = R0.kind === 'note' && V && /\{[^{}]+\}/.test(ln0);
      // 顯示行：{石頭} 這種換成數字，用文字的顏色畫；收到訊號時閃一下
      const ln = disp ? fillVars(ln0, V) : ln0, R = disp ? { kind: 'show' } : R0;
      const q = disp ? tq : S.ruleFx[p.id + ':' + r] ? now - S.ruleFx[p.id + ':' + r] : 9999, hot = q < 520;
      let x = 0, ci = 0;
      const lead = ln.length - ln.trimStart().length;
      for (const c of cells(ln)) {
        if (c.ch !== ' ') {
          const inArrow = R.at != null && ci >= lead + R.at && ci < lead + R.at + R.alen;
          let ch = c.ch, tn = R.kind === 'note' ? 'rain' : R.kind === 'bad' ? 'yellow' : inArrow ? 'blue' : tone, k = R.kind === 'note' ? 0.6 : 0.92;
          if (hot) { tn = 'yellow'; k = 1; if (!reduced && q < 200 && hash01(ci * 13 + r + Math.floor(now / 50)) < 0.35) ch = garbChar(ci * 7 + r, now); }
          add(p.x + x, p.y + r, ch, tn, k, true, c.w);
        }
        x += c.w; ci += c.ch.length;
      }
      if (R.kind === 'bad') add(p.x + x + 1, p.y + r, '?', 'red', 1, true);
    });
  }
  function drawBoomLayer(now, dt) {
    S.noDmg = true;
    stepRockets(now, dt); stepShells(now, dt);
    drawBlasts(now);
    for (const g of S.sigs) {
      const f = (now - g.t0) / 320; if (f >= 1) { g.dead = true; continue; }
      const pts = line(g.x0, g.y0, g.x1, g.y1), j = Math.floor(f * pts.length);
      for (let i = Math.max(0, j - 2); i <= j && i < pts.length; i++) put(pts[i][0], pts[i][1], i === j ? '*' : '·', 'yellow', 1, 1, false);
    }
    S.sigs = S.sigs.filter(g => !g.dead);
    drawPfx(now, dt);
    for (const r of S.rockets) if (r.x !== r.px || r.y !== r.py) {
      const a = Math.atan2((r.y - r.py) * ASP, r.x - r.px), k = rkStep(a);
      put(Math.floor(r.x - k.x), Math.floor(r.y - k.y), reduced ? '*' : garbChar(Math.floor(now / 40), now), 'orange', 1, 1, false);
      put(Math.floor(r.x), Math.floor(r.y), headCh(a), 'hi', 1, 1, false);
    }
    for (const s of S.shells) if (now >= s.t0) put(Math.floor(s.x), Math.floor(s.y), '^', 'hi', 1, 1, false);
    S.noDmg = false;
  }
  // 彈射器：發射台是一個杯子＋彈簧，落點是 [v]；發射的瞬間杯子先壓下再彈起來
  function catCells(p, now, add, gm) {
    const C = sim.portalCenter(st(), p, gm ? gm.m : null), cx = Math.floor(C.x), cy = Math.floor(C.y), onBelt = !!C.G;
    const fx = S.catFx[p.id], q = fx ? now - fx : 9999;
    if (p.role === 'L') {
      const stage = reduced ? 0 : q < 110 ? 1 : q < 340 ? 2 : 0;   // 0 平常、1 壓下、2 彈起
      // 憑空：杯子在 cy、彈簧 cy+1、底座 cy+2；貼在輸送帶：底座壓在帶子上（cy），彈簧 cy-1、杯子 cy-2
      const base = onBelt ? cy : cy + 2, cupY = base - 2, dy = stage === 1 ? 1 : stage === 2 ? -1 : 0, tone = stage ? 'hi' : 'yellow';
      add(cx - 1, cupY + dy, '\\', tone, 1, true); add(cx, cupY + dy, '_', tone, 1, true); add(cx + 1, cupY + dy, '/', tone, 1, true);
      const spring = stage === 2 ? '|' : stage === 1 ? '=' : 'Z';
      add(cx, base - 1, spring, stage ? 'yellow' : 'text', 0.9, true);
      if (stage === 2) add(cx, base - 2, '|', 'yellow', 0.9, true);
      for (const [dx, ch] of [[-1, '['], [0, '='], [1, ']']]) add(cx + dx, base, ch, onBelt ? 'yellow' : 'text', onBelt ? 0.9 : 0.75, true);
      if (stage === 2) { add(cx - 2, cupY - 1, garbChar(cx * 3, now), 'yellow', 0.8); add(cx + 2, cupY - 1, garbChar(cx * 5, now), 'yellow', 0.8); }
    } else {
      const y = onBelt ? cy - 1 : cy, hit = q < 380 && !reduced;
      add(cx - 1, y, '[', 'text', 0.8, true);
      add(cx, y, hit ? garbChar(cx * 7, now) : 'v', hit ? 'hi' : 'yellow', 0.6 + 0.35 * (0.5 + 0.5 * Math.sin(now / 300)), true);
      add(cx + 1, y, ']', 'text', 0.8, true);
    }
  }
  // 拋物線：選取或停在彈射器上時，用點畫出會飛的路線
  function catPath(a, b, gm) {
    const s = st(), A = sim.portalCenter(s, a, gm ? gm.m : null), B = sim.portalCenter(s, b, gm ? gm.m : null);
    const x0 = A.x, y0 = A.G ? A.y - 2.5 : A.y - 0.5, x1 = B.x, y1 = B.G ? B.y : B.y - 0.5, dist = Math.hypot(x1 - x0, (y1 - y0) * sim.ASPECT), h = 3 + dist * 0.16;
    const pts = []; for (let i = 1; i < 40; i++) { const k = i / 40; pts.push([Math.floor(x0 + (x1 - x0) * k), Math.floor(y0 + (y1 - y0) * k - h * 4 * k * (1 - k))]); }
    return pts;
  }
  // 改寫現有邊框的字形，保留位置與陣列順序，讓石頭干擾特效仍命中相同的格子。
  function chargerShell(p, border, add) {
    const n = slotCount(p);
    const contacts = n ? Array.from({length:n}, (_,i)=>slotX(p,i)-p.x) : [3,8,13];

    for (const c of border) {
      if (!c.main || c.keep) continue;
      const x=c.x-p.x, y=c.y-p.y;
      if (y===0) {

        c.ch=x===0?'╔':x===16?'╗':contacts.includes(x)?' ':'═';
      } else if (y===8) {
        c.ch=x===0?'╚':x===16?'╝':n && contacts.includes(x-1)?']':n && contacts.includes(x+1)?'[':'═';
      } else c.ch=y===2 || y===6 ? (x?'▐':'▌') : y===4?'#':'║';
      c.tone = y===0 || y===4 ? 'enamel' : 'steel'; c.k=.95;
    }
    for (let x=2;x<16;x+=2) if(!contacts.includes(x)) add(p.x+x,p.y,'═','enamel',.95);
    for (const center of contacts) {
      const x = p.x+center;
      for (const d of [-1,1]) {
        for(let y=1; y<7; y++) add(x+2*d,p.y+y,'│','steel',.53);
        add(x+2*d,p.y+7,d<0?'└':'┘','steel',.8);
      }
      if (!n) {
        for(let y=2;y<=6;y+=2) add(x,p.y+y,'·','rain',.5);
        add(x,p.y+7,'▬','steel',.7);
      }
    }
  }

  function partCells(p, now, gm) {
    const s = st(), L = [];
    const add = (x, y, ch, tone, k, main = false, w = 1) => { const c = { x, y, ch, tone, k, main, w }; L.push(c); return c; };
    if (p.type === 'box') { boxCells(p, now, add); return L; }
    if (p.type === 'boost') { boostCells(p, now, add); return L; }
    if (p.type === 'gen') { genCells(p, now, add); return L; }
    if (p.type === 'rocket') { rocketCells(p, now, add); return L; }
    if (p.type === 'fx') { fxCells(p, now, add); return L; }
    if (p.type === 'monitor') { monCells(p, now, add); return L; }
    if (p.type === 'det') { detCells(p, now, add); return L; }
    if (p.type === 'stand') { standCells(p, now, add); return L; }
    if (p.type === 'filt') { filtCells(p, now, add); return L; }
    if (p.type === 'rail') { railCells(p, now, add); return L; }
    if (p.type === 'pad') { padCells(p, now, add); return L; }
    if (p.type === 'beacon') { beaconCells(p, now, add); return L; }
    if (p.type === 'comb') { combCells(p, now, add); return L; }
    if (p.type === 'frame') { frameCells(p, now, add); return L; }
    if (p.type === 'claw') { clawCells(p, now, add); return L; }
    if (p.type === 'button') { btnCells(p, now, add); return L; }
    if (p.type === 'catapult') { catCells(p, now, add, gm); return L; }
    if (p.type === 'clock') { clockCells(p, now, add); return L; }
    if (p.type === 'lift') { liftCells(p, now, add, gm); return L; }
    if (p.type === 'text') {
      if (S.edit && S.edit.id === p.id) return L;   // 正在打字：畫面交給輸入框
      if (p.frame) {   // 加框：外面空一格，角是 +
        const z = textSize(p), L0 = p.x - 2, R0 = p.x + z.w + 1, T0 = p.y - 1, B0 = p.y + z.h, ft = p.color || 'hi';
        for (let x = L0; x <= R0; x++) { const e = x === L0 || x === R0; add(x, T0, e ? '+' : '-', ft, 0.6, true); add(x, B0, e ? '+' : '-', ft, 0.6, true); }
        for (let y = T0 + 1; y < B0; y++) { add(L0, y, '|', ft, 0.6, true); add(R0, y, '|', ft, 0.6, true); }
      }
      if (p.mon && sim.byId(st(), p.mon)) { progCells(p, now, add); return L; }
      const tone = p.color || 'hi';
      p.text.split('\n').forEach((ln, r) => { let x = 0; for (const q of cells(ln)) { if (q.ch !== ' ') add(p.x + x, p.y + r, q.ch, tone, tone === 'rain' ? 0.75 : 0.92, true, q.w); x += q.w; } });
      return L;
    }
    if (p.type === 'axle') {
      const r = gm ? gm.pw.rot.get(p.id) || 0 : 0;
      add(p.x, p.y, r ? '|/-\\'[((Math.floor(now / 90) * r) % 4 + 4) % 4] : 'O', 'brown', 1, true);
    } else if (p.type === 'motor') {
      const on = !!sim.partAt(s, 'axle', p.x, p.y - 1), k = on ? 0.95 : 0.5;
      add(p.x - 1, p.y, p.dir < 0 ? '<' : '[', p.dir < 0 ? 'blue' : 'text', p.dir < 0 ? 1 : k, p.dir >= 0);
      add(p.x, p.y, 'M', 'hi', k, true);
      add(p.x + 1, p.y, p.dir > 0 ? '>' : ']', p.dir > 0 ? 'blue' : 'text', p.dir > 0 ? 1 : k, p.dir <= 0);
    } else if (p.type === 'outlet') {
      // 滑鼠停在倉庫某個任務上：它要去的派發點變金色
      const ht = S.whHover && store.task(S.whHover), active = !!ht && outlets().length > 1 && outletOf(ht) === p;
      for (const [dx, ch] of [[0, '|'], [1, '='], [3, '='], [4, '|']]) add(p.x + dx, p.y, ch, 'text', 0.75, true);
      add(p.x + 2, p.y, p.label, active ? 'gold' : 'hi', 1);
      if (p.ach) add(p.x + 2, p.y - 1, reduced || Math.floor(now / 300) % 2 ? '*' : '+', 'gold', 0.9);
      const pulse = S.pulse && S.pulse.id === p.id && now - S.pulse.t < 380;
      if (p.out === 'left' || p.out === 'right') {
        const ex = p.out === 'left' ? p.x - 1 : p.x + 5;
        add(ex, p.y, pulse ? garbChar(p.x * 7, now) : p.out === 'left' ? '<' : '>', 'hi', 1, true).keep = true;   // 選取時也維持白色，看得出方向
      } else {
        add(p.x + 1, p.y + 1, '\\', 'text', 0.75, true); add(p.x + 3, p.y + 1, '/', 'text', 0.75, true);
        if (pulse) add(p.x + 2, p.y + 1, garbChar(p.x * 7, now), 'hi', 0.9);
      }
    } else if (p.type === 'portal') {
      // 藍色開口朝入口那邊、箭頭在入口外；橘色開口朝出口那邊、箭頭在出口外
      const C = sim.portalCenter(s, p, gm ? gm.m : null), cx = C.x - 0.5, cy = C.y - 0.5;
      const tone = p.color === 'blue' ? 'blue' : 'orange', d = p.dir;
      const side = (d < 2 ? -1 : 1) * (p.color === 'blue' ? 1 : -1);
      if (d % 2 === 0) {
        const sh = side < 0 ? ['\\', '|', '/'] : ['/', '|', '\\'];
        for (let k = -1; k <= 1; k++) add(cx, cy + k, sh[k + 1], tone, 0.95, true);
        add(cx + side, cy, '>v<^'[d], tone, 0.8);
      } else {
        const sh = side < 0 ? ['\\', '-', '-', '-', '/'] : ['/', '-', '-', '-', '\\'];
        for (let k = -2; k <= 2; k++) add(cx + k, cy, sh[k + 2], tone, 0.95, true);
        add(cx, cy + side, '>v<^'[d], tone, 0.8);
      }
    } else if (p.type === 'charger') {
      for (let x = 0; x < CH_W; x++) {
        const e = x === 0 || x === CH_W - 1;
        if (e || x % 2) add(p.x + x, p.y, e ? '+' : '-', 'text', 0.7, true);
        add(p.x + x, p.y + CH_H - 1, e ? '+' : '-', 'text', 0.7, true);
      }
      for (let y = 1; y < CH_H - 1; y++) { add(p.x, p.y + y, '|', 'text', 0.7, true); add(p.x + CH_W - 1, p.y + y, '|', 'text', 0.7, true); }
      for (let i = 0; i < SLOTS; i++) {
        const sl = p.slots[i];
        if (!sl) continue;   // 沒有電池的格子不顯示數字，空的充電座就是一個方框
        add(slotX(p, i), p.y + CH_H - 1, String(i + 1), 'hi', 1);
        if (sl && sl.state === 'pending') add(slotX(p, i), p.y, '?', 'gold', 1);
      }
      const om = p.out === 'left' ? add(p.x - 1, p.y + CH_H - 1, '<', 'hi', 1, true) : p.out === 'right' ? add(p.x + CH_W, p.y + CH_H - 1, '>', 'hi', 1, true) : add(p.x + 8, p.y + CH_H, 'v', 'hi', 0.9, true);
      om.keep = true;
      chargerShell(p, L, add);
      // 剛吃到石頭：外框有一半的字亂跳、變黃，持續 0.65 秒
      const nt = S.noise[p.id] != null ? now - S.noise[p.id] : Infinity;
      if (nt < 650 && !reduced) L.forEach((c, i) => { if (c.main && hash01(i * 7.3 + Math.floor(now / 45) * 1.7) < 0.5 * (1 - nt / 650) + 0.15) { c.ch = garbChar(i * 13 + p.x, now); c.tone = 'yellow'; c.k = 0.9; } });
    } else if (p.type === 'rock') {
      add(p.x + 2, p.y, '█', 'mineral', 1, true).mineral = true;
    } else if (p.type === 'fe') {
      for (let i = 0; i < FE_G.length; i++) add(p.x + i, p.y, FE_G[i], i === 2 ? 'yellow' : 'orange', 1, true);
    } else if (p.type === 'fbat') {
      for (let i = 0; i < BAT.length; i++) add(p.x + i, p.y, BAT[i], i >= 1 && i <= 10 ? 'rain' : 'text', 0.8, true);
    }
    return L;
  }
  function textSize(p) { const L = (p.text || ' ').split('\n'); return { w: Math.max(1, ...L.map(l => cells(l).reduce((a, q) => a + q.w, 0))), h: L.length }; }
  function bbox(p) {
    if (p.type === 'rocket') return { x0: p.x, x1: p.x + RK_W - 1, y: p.y };
    if (p.type === 'fx') return { x0: p.x, x1: p.x + FX_W - 1, y: p.y };
    if (p.type === 'monitor') return { x0: p.x, x1: p.x + MON_W - 1, y: p.y + 1 };
    if (p.type === 'det') { const n = detLen(p); return p.rot ? { x0: p.x, x1: p.x, y: p.y + Math.floor((n - 1) / 2) } : { x0: p.x, x1: p.x + n - 1, y: p.y }; }
    if (p.type === 'stand') return { x0: p.x, x1: p.x + STAND_W - 1, y: p.y };
    if (p.type === 'filt') return { x0: p.x, x1: p.x + FILT_W - 1, y: p.y };
    if (p.type === 'rail') return { x0: p.x, x1: p.x + p.w - 1, y: p.y };
    if (p.type === 'pad') return { x0: p.x, x1: p.x + PAD_W - 1, y: p.y };
    if (p.type === 'beacon') return { x0: p.x + 1, x1: p.x + BC_W - 2, y: p.y };
    if (p.type === 'comb') return { x0: p.x, x1: p.x + CB_W - 1, y: p.y };
    if (p.type === 'frame') return { x0: p.x, x1: p.x + FR_W - 1, y: p.y };
    if (p.type === 'claw') return { x0: clawX(p), x1: clawX(p) + CLAW_W - 1, y: p.y };
    if (p.type === 'button') return { x0: p.x - 1, x1: p.x + 1, y: p.y };
    if (p.type === 'gen') return { x0: p.x - (p.out === 'left' ? 1 : 0), x1: p.x + GEN_W - 1 + (p.out === 'right' ? 1 : 0), y: p.y + 1 };
    if (p.type === 'box') { const G = sim.boxGeo(p, sim.boxCount(st(), p)); return { x0: G.left, x1: G.right, y: Math.floor((G.top + G.bottom) / 2) }; }
    if (p.type === 'boost') { const n = mulText(p.mul).length + 2, x0 = p.x - Math.floor((n - 1) / 2); return { x0, x1: x0 + n - 1, y: p.y }; }
    if (p.type === 'catapult') { const C = sim.portalCenter(st(), p, null), cx = Math.floor(C.x), cy = Math.floor(C.y); return { x0: cx - 1, x1: cx + 1, y: p.role === 'L' ? (C.G ? cy - 1 : cy + 1) : C.G ? cy - 1 : cy }; }
    if (p.type === 'lift') { const { T, B } = sim.liftBelts(st(), p, null), mx = p.x + p.w / 2; const y = T && B ? (sim.yAt(T, mx) + sim.yAt(B, mx)) / 2 - 0.5 : p.y; return { x0: p.x, x1: p.x + p.w - 1, y }; }
    if (p.type === 'text') { const z = textSize(p); return { x0: p.x, x1: p.x + z.w - 1, y: p.y + (z.h - 1) / 2 }; }
    if (p.type === 'clock') return { x0: p.x, x1: p.x + CLK_W - 1, y: p.y + 2 };
    if (p.type === 'portal') { const C = sim.portalCenter(st(), p, null), cx = C.x - 0.5, cy = C.y - 0.5, w = p.dir % 2 ? 2 : 1; return { x0: cx - w, x1: cx + w, y: cy }; }
    if (p.type === 'motor') return { x0: p.x - 1, x1: p.x + 1, y: p.y };
    if (p.type === 'outlet') return { x0: p.x - (p.out === 'left' ? 1 : 0), x1: p.x + 4 + (p.out === 'right' ? 1 : 0), y: p.y };   // 括號包在出口箭頭外面
    if (p.type === 'charger') return { x0: p.x, x1: p.x + CH_W - 1, y: p.y + 4 };
    return { x0: p.x, x1: p.x, y: p.y };
  }
  function emit(L, id, now, sel, kMul = 1) {
    const brk = S.broken[id];
    if (brk) { if (now - brk.t0 < 3000) { emitBroken(L, brk, now); return; } delete S.broken[id]; }
    const born = S.born[id], seed = hashStr(id), hov = S.hover === id && !reduced;
    for (let i = 0; i < L.length; i++) {
      const c = L[i]; let ch = c.ch;
      if (born != null) { const p = (now - born) / 420; if (p < 1) { const th = hash01(seed + i * 3.1) * 0.6; if (p < th) continue; if (p < th + 0.32) ch = garbChar(seed + i, now); } }
      if (hov) { const t = now - S.hoverT0 - Math.hypot(c.x - S.hx, (c.y - S.hy) * 1.8) * 26; if (t > 0 && t < 140) ch = garbChar(seed + i * 7, now); }
      const sg = sel && !c.keep;   // keep：選中時也維持原樣（時鐘沒亮的段落）
      if (c.mineral) {
        mineralSquare(sx(c.x+.5), sy(c.y+.5), 1, 0, now, {sel:sg});
        continue;
      }
      if (c.tile && ch===c.baseGlyph) {
        ctx.fillStyle = col(sg?'gold':c.tone,(sg?Math.max(.9,c.k):c.k)*kMul);
        const rect = c.tile;
        const d=S.dpr;
        if (c.diamond) {
          const mx=(rect[0]+rect[2]/2)/d,my=(rect[1]+rect[3]/2)/d,r=rect[2]/(2*d);
          ctx.beginPath();ctx.moveTo(mx,my-r);ctx.lineTo(mx+r,my);ctx.lineTo(mx,my+r);ctx.lineTo(mx-r,my);ctx.closePath();ctx.fill();
        } else ctx.fillRect(rect[0]/d,rect[1]/d,rect[2]/d,rect[3]/d);
        continue;
      }
      put(c.x, c.y, ch, sg ? 'gold' : c.tone, Math.min(1, sg ? Math.max(c.k, 0.9) * kMul : c.k * kMul), c.w);
    }
  }
  function brackets(x0, x1, y, now, gold) {
    let L = x0 - 1, R = x1 + 1;
    if (!gold && !reduced) { const t = ease((now - S.hoverT0) / 160), hx = clamp(S.hx, x0, x1); L = Math.round(hx + (L - hx) * t); R = Math.round(hx + (R - hx) * t); }
    put(L, y, '[', gold ? 'gold' : 'text', gold ? 1 : 0.8);
    put(R, y, ']', gold ? 'gold' : 'text', gold ? 1 : 0.8);
  }

  /* ---------- 繪製 ---------- */
  function drawScene(now, dt) {
    const s = st(), g = s.grid, c = cam();
    ctx.save(); ctx.beginPath(); ctx.rect(S.ox, S.oy, S.vw, S.vh); ctx.clip();
    const x1 = Math.min(g.cols, Math.ceil(c.x + S.vw / S.cw)), y1 = Math.min(g.rows - 3, Math.ceil(c.y + S.vh / S.chh));
    // 工程圖紙：每 4×2 一個點、每 20×10 一個 +；偶爾有一格閃成亂碼再變回來
    for (let y = Math.max(0, Math.floor(c.y / 2) * 2); y < y1; y += 2) for (let x = Math.max(0, Math.floor(c.x / 4) * 4); x < x1; x += 4) {
      const major = x % 20 === 0 && y % 10 === 0;
      let ch = major ? '+' : '·', k = major ? 0.24 : 0.1;
      if (!reduced) {
        const ph = hash01(x * 3.7 + y * 11.3) * 2600, cyc = Math.floor((now + ph) / 2600);
        if ((now + ph) % 2600 < 280 && hash01(x * 13.1 + y * 7.7 + cyc * 3.3) < 0.012) { ch = garbChar(x * 7 + y, now); k = 0.3; }
      }
      put(x, y, ch, 'rain', k, 1, false);
    }
    // 座標刻度：上緣每 20 欄、左緣每 10 列
    for (let x = 0; x <= g.cols; x += 20) { const t = String(x); for (let j = 0; j < t.length; j++) put(x + j, -1, t[j], 'rain', 0.3, 1, false); }
    for (let y = 0; y < g.rows - 3; y += 10) { const t = String(y); for (let j = 0; j < t.length; j++) put(-1 - t.length + j, y, t[j], 'rain', 0.3, 1, false); }
    drawFlow(now, dt, Math.max(0, Math.floor(c.x)), x1);
    drawRipples(now);
    // 底部虛空
    for (let y = g.rows - 3; y < g.rows; y++) {
      const d = (y - g.rows + 4) / 4;
      for (let x = Math.max(0, Math.floor(c.x)); x < x1; x++) {
        const h = hash01(x * 31.7 + y * 7.3 + Math.floor(now / 170 + hash01(x + y * 91) * 9) * 0.37);
        if (h < 0.55 * (1 - d) + 0.06) put(x, y, garbChar(x * 97 + y * 13, now - hash01(x) * 500), 'rain', 0.3 * (1 - d) + 0.06, 1, false);
      }
    }
    // 世界邊界角
    ctx.strokeStyle = col('text', 0.3); ctx.lineWidth = 1; ctx.beginPath();
    const X0 = sx(0), Y0 = sy(0), X1 = sx(g.cols), Y1 = sy(g.rows), a = 12;
    for (const [x, y, dx, dy] of [[X0, Y0, 1, 1], [X1, Y0, -1, 1], [X0, Y1, 1, -1], [X1, Y1, -1, -1]]) { ctx.moveTo(x + dx * a, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * a); }
    ctx.stroke(); ctx.strokeStyle = BGS; ctx.lineWidth = 3;

    const gm = geoMap();
    // 選升降機的輸送帶時：已選的上端、滑鼠停著的輸送帶都亮金色
    const isSel = id => !!(S.sel && S.sel.id === id) || !!(S.multi && S.multi.has(id)) || !!(S.liftPick && (S.liftPick.top === id || (S.hover === id && (sim.byId(st(), id) || {}).type === 'belt')));
    for (const p of s.parts) if (p.type === 'clock' && p.link) {
      const C = clockState(p); if (!C.so) continue;
      const ch = C.so.c, bx = slotX(ch, C.so.i), above = p.y + CLK_H <= ch.y;
      const pts = line(p.x + 10, above ? p.y + CLK_H : p.y - 1, bx, above ? ch.y - 1 : ch.y + CH_H + 1);
      const ph = C.run && !reduced ? ((Date.now() - C.since) % 1000) / 1000 : -1, head = ph >= 0 ? Math.floor((1 - ph) * pts.length) : -9;
      pts.forEach(([x, y], j) => { const d = j - head; if (d >= 0 && d < 3) put(x, y, d ? '·' : garbChar(j * 7 + x, now), 'blue', 1 - d * 0.3, 1, false); else put(x, y, '·', C.run ? 'blue' : 'rain', C.run ? 0.35 : 0.25, 1, false); });
    }
    for (const b of s.parts) if (b.type === 'belt') { const G = gm.m.get(b.id); if (G) emit(beltCells(b, G, now), b.id, now, isSel(b.id) || !!(S.multi && S.multi.has(b.a) && S.multi.has(b.b))); }
    // 彈射器路線：選取或停在其中一個上面時才畫
    for (const m of s.parts) if (m.type === 'monitor' && (isSel(m.id) || S.hover === m.id)) {
      const c = sim.byId(s, m.link), r = c && partRect(c); if (r) for (const [x, y] of line(m.x + 3, m.y + 1, Math.round((r.x0 + r.x1) / 2), Math.round((r.y0 + r.y1) / 2))) put(x, y, '·', 'green', 0.45, 1, false);
      for (const q of receivers(m)) { const r2 = partRect(q); for (const [x, y] of line(m.x + 3, m.y + 1, Math.round((r2.x0 + r2.x1) / 2), r2.y0)) put(x, y, '·', 'blue', 0.4, 1, false); }
    }
    for (const p of s.parts) if (p.type === 'rocket' && (isSel(p.id) || S.hover === p.id || (S.aim && S.aim.id === p.id))) drawAim(p, S.aim && S.aim.id === p.id && S.mouse ? S.mouse : null, now);
    for (const a of s.parts) if (a.type === 'catapult' && a.role === 'L' && [a.id, a.pair].some(id => isSel(id) || S.hover === id)) {
      const b = sim.byId(s, a.pair); if (b) for (const [x, y] of catPath(a, b, gm)) put(x, y, '·', 'yellow', 0.45, 1, false);
    }
    for (const type of ['frame', 'comb', 'beacon', 'pad', 'lift', 'rail', 'claw', 'det', 'stand', 'filt', 'text', 'clock', 'axle', 'motor', 'gen', 'boost', 'outlet', 'box', 'charger', 'portal', 'catapult', 'monitor', 'fx', 'rocket', 'button']) for (const p of s.parts) if (p.type === type) {
      // 傳送門、彈射器：滑鼠停在其中一個（或選中它），另一個也一起亮、加括號
      const mate = (p.type === 'portal' || p.type === 'catapult') && (S.hover === p.pair || isSel(p.pair));
      const PL = partCells(p, now, gm);
      if ((p.type === 'portal' || p.type === 'catapult') && isOff(p)) for (const c of PL) { c.tone = 'rain'; c.k *= 0.5; }
      const rq = S.rxFx[p.id] != null ? now - S.rxFx[p.id] : 9999;
      if (rq < 360 && !reduced) PL.forEach((c, i) => { if (c.main && hash01(i * 5.7 + Math.floor(now / 45)) < 0.4 * (1 - rq / 360)) { c.ch = garbChar(i * 11 + p.x, now); c.tone = 'blue'; } });
      emit(PL, p.id, now, isSel(p.id), mate ? 1.4 : 1);
      if (p.type !== 'axle' && p.type !== 'button' && (isSel(p.id) || S.hover === p.id || mate)) { const b = bbox(p); brackets(b.x0, b.x1, b.y, now, isSel(p.id)); }
      if (p.type === 'axle' && isSel(p.id)) brackets(p.x, p.x, p.y, now, true);
      if (p.type === 'charger') drawSlots(p, now);
    }
    // 連接預覽
    if (S.link && S.mouse) {
      const A = sim.byId(s, S.link.from);
      if (A) { const ax = A.type === 'clock' ? A.x + 10 : A.type === 'monitor' ? A.x + 3 : A.x, ay = A.type === 'clock' ? A.y + CLK_H : A.type === 'monitor' ? A.y + 1 : A.y; for (const [x, y] of line(ax, ay, Math.floor(S.mouse.x), Math.floor(S.mouse.y)).slice(1)) put(x, y, '·', 'gold', 0.8); }
    }
    drawCombs(now);
    let hoverLabel = null;
    for (const it of s.items) {
      if (it.wait > 0 || it.box || it.comb) continue;
      if (it.fly && !reduced) {
        const F = it.fly, k = Math.min(1, F.t / F.dur);
        for (let j = 1; j <= 4; j++) { const kk = k - j * 0.035; if (kk <= 0) break; put(Math.floor(F.x0 + (F.x1 - F.x0) * kk), Math.floor(F.y0 + (F.y1 - F.y0) * kk - F.h * 4 * kk * (1 - kk)), j === 1 ? garbChar(j * 7 + hashStr(it.id), now) : '·', 'yellow', 0.8 - j * 0.15); }
      }
      const G = itemGeo(it, gm.m), sel = isSel(it.id) || (it.kind === 'battery' && it.task === S.whHover), born = S.born[it.id];
      if (it.kind === 'battery') {
        const t = store.task(it.task);
        drawBattery(G.ax, G.ay, G.nx, G.ny, t, now, { sel, born, seed: hashStr(it.id), pow: it.pow });
        if ((S.hover === it.id || sel) && t) hoverLabel = { text: t.title, x: G.ax + G.nx * (13 * S.cw + S.chh * 0.7), y: G.ay + G.ny * (13 * S.cw + S.chh * 0.7) };
      } else if (it.kind === 'cube') {
        const B = sim.body(it, gm.m); drawCube(B.cx, B.cy, it, now, { sel, born });
        if ((S.hover === it.id || sel) && it.cube) hoverLabel = { text: `脈波方塊 · ${it.cube.n} 個任務 · ${durLong(it.cube.ms)}${powOf(it) < 1 ? ` · 剩 ${Math.round(powOf(it) * 100)}%` : ''}`, x: sx(B.cx), y: sy(B.y0 - 0.8) };
      } else if (it.kind === 'rock') {
        drawRock(G.ax + G.nx * 0.5 * S.chh, G.ay + G.ny * 0.5 * S.chh, G.tx, G.ty, it, now, { sel, born });
      } else drawCapsule(G.cx, G.cy, G.tx, G.ty, it, now, { sel, born, open: S.hover === it.id || sel });
      if (!it.belt && it.vy > 10) { const cx = Math.round(it.x - 0.5), y = Math.round(it.y - (it.kind === 'battery' ? 7.5 : 1.5)); for (let j = 1; j <= 3; j++) put(cx, y - j, garbChar(cx * 13 + j, now), 'rain', 0.4 / j); }
    }
    for (const gh of S.ghosts) {
      const p = (now - gh.t0) / gh.dur;
      if (p >= 1) { gh.dead = true; continue; }
      if (gh.fall) { gh.vy = Math.min(gh.vy + 40 * dt, 30); gh.it.y += gh.vy * dt; }
      if (gh.cells) { gh.cells.forEach((c, i) => { const th = hash01(gh.seed + i * 2.3) * 0.6; if (p > th + 0.35) return; put(c.x, c.y, p > th ? garbChar(gh.seed + i, now) : c.ch, c.tone, c.k, 1); }); continue; }
      const G = itemGeo(gh.it, gm.m);
      if (gh.it.kind === 'battery') drawBattery(G.ax, G.ay, G.nx, G.ny, store.task(gh.it.task) || gh.task, now, { seed: gh.seed, dissolve: p });
      else if (gh.it.kind === 'rock') drawRock(G.ax + G.nx * 0.5 * S.chh, G.ay + G.ny * 0.5 * S.chh, G.tx, G.ty, gh.it, now, { dissolve: p });
      else drawCapsule(G.cx, G.cy, G.tx, G.ty, gh.it, now, { dissolve: p });
    }
    S.ghosts = S.ghosts.filter(g => !g.dead);
    if (S.placing && S.placing.part) {
      emit(partCells(S.placing.part, now, null), '__preview', now, true, 0.8);
      if (S.placing.part.type === 'catapult') { const o = { type: 'catapult', role: 'T', x: S.placing.part.x + 16, y: S.placing.part.y - 2 }; clampPart(o); emit(partCells(o, now, null), '__preview2', now, true, 0.5); }
      if (S.placing.part.type === 'portal') emit(partCells(mateOf(S.placing.part), now, null), '__preview2', now, true, 0.5);
    }
    drawSpots(now);
    drawNotes(now);
    // 框選中的方框：角是 +，邊是虛線
    if (S.drag && S.drag.kind === 'box' && S.drag.moved) {
      const a = S.drag.c0, b = S.drag.c1, X0 = Math.floor(Math.min(a.x, b.x)), X1 = Math.floor(Math.max(a.x, b.x)), Y0 = Math.floor(Math.min(a.y, b.y)), Y1 = Math.floor(Math.max(a.y, b.y));
      for (let x = X0; x <= X1; x++) for (const y of [Y0, Y1]) put(x, y, x === X0 || x === X1 ? '+' : x % 2 ? '-' : ' ', 'gold', 0.7, 1, false);
      for (let y = Y0 + 1; y < Y1; y++) for (const x of [X0, X1]) put(x, y, y % 2 ? '¦' : ' ', 'gold', 0.6, 1, false);
    }
    drawBoomLayer(now, dt);
    if (hoverLabel) drawLabel(short(hoverLabel.text, 30), hoverLabel.x, hoverLabel.y, now, S.hoverT0);
    ctx.restore();
  }
  function clockHint() {
    const ids = [S.hover, S.sel && S.sel.kind === 'part' ? S.sel.id : null];
    for (const id of ids) { const p = id && st().parts.find(q => q.id === id && q.type === 'clock'); if (p && p.link) return p.link; }
    return null;
  }
  function drawSlots(c, now) {
    for (let i = 0; i < SLOTS; i++) {
      const s0 = c.slots[i];
      if (s0 && s0.state === 'active' && !reduced) { const key = c.id + i; if (now - (S.rpT[key] || 0) > 1800) { S.rpT[key] = now; ripple(slotX(c, i) + 0.5, c.y + CH_H - 4, 'charge'); } }
      if (!s0) continue;   // 空位什麼都不畫
      // 電池底部離開底邊一點，才不會壓到插槽數字
      const sl = c.slots[i], ax = sx(slotX(c, i) + 0.5), ay = sy(c.y + CH_H - 1.35);
      const t = sl && store.task(sl.task);
      const fx = S.slotFx[c.id + i], hint = t && (S.whHover === t.id || clockHint() === t.id);
      if (!t) continue;
      drawBattery(ax, ay, 0, -1, t, now, { born: fx, seed: hashStr(c.id + i), sel: hint, chg: sl.state === 'active' && !store.full(t) ? i * 31 + c.x : null });
      // 4. 滑鼠停在倉庫那一列：這格的數字加金色括號
      if (hint) { put(slotX(c, i) - 1, c.y + CH_H - 1, '[', 'gold', 1); put(slotX(c, i) + 1, c.y + CH_H - 1, ']', 'gold', 1); }
    }
  }
  function drawStreaks(now) {
    for (const k of S.streaks) {
      const p = (now - k.t0) / k.dur;
      if (p < 0) continue;
      if (p >= 1) { k.dead = true; if (k.done) k.done(); continue; }
      const e = ease(p), dx = k.x1 - k.x0, dy = k.y1 - k.y0, len = Math.hypot(dx, dy) || 1;
      const hx = k.x0 + dx * e, hy = k.y0 + dy * e, step = S.chh * 0.9, trav = len * e;
      for (let j = 0; j < 9; j++) { const d = j * step; if (d > trav) break; glyphPx(garbChar(k.seed + j, now), hx - dx / len * d, hy - dy / len * d, col(j ? 'rain' : 'hi', j ? 0.75 * (1 - j / 9) : 1)); }
    }
    S.streaks = S.streaks.filter(k => !k.dead);
  }
  function draw(now, dt) {
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); S.fnow = now;
    ctx.fillStyle = BGS; ctx.fillRect(0, 0, S.W, S.H);
    ctx.font = `${S.fs}px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.strokeStyle = BGS; ctx.lineWidth = 3;
    drawScene(now, dt);
    drawStreaks(now);
  }

  /* ---------- 訊息 ---------- */
  // 左上角的通知框：亂碼出現、時間到亂碼消失，點一下也會收掉
  const toasts = $('toasts');
  function say(text, kind = 'info') {
    $('sr').textContent = text;
    if (kind === 'warn') fire('ui:warn', { text });
    const ttl = kind === 'help' ? 16000 : kind === 'warn' ? 4500 : 3200;
    const top = toasts.firstElementChild;
    let el;
    if (top && !top._out && top.dataset.t === text) { el = top; clearTimeout(el._tm); }
    else {
      el = document.createElement('div'); el.className = 'toast frame ' + kind;
      toasts.prepend(el);
      el.dataset.t = text;
      if (text.includes('\n') || reduced) el.textContent = text; else scramble(el, text, { dur: 360 });
      el.addEventListener('click', () => dropToast(el));
      while (toasts.children.length > 4) toasts.lastElementChild.remove();
    }
    el._tm = setTimeout(() => dropToast(el), ttl);
  }
  function dropToast(el) {
    if (el._out) return;
    el._out = true; el._sc = -1; clearTimeout(el._tm);
    if (reduced) { el.remove(); return; }
    const txt = [...el.dataset.t], th = txt.map((_, i) => hash01(i * 3.7 + 1) * 0.6), t0 = performance.now();
    (function step() {
      const p = (performance.now() - t0) / 320;
      if (p >= 1 || !el.isConnected) { el.remove(); return; }
      el.textContent = txt.map((c, i) => (c === '\n' ? c : p > th[i] + 0.35 ? (cells(c)[0].w > 1 ? '\u3000' : ' ') : p > th[i] ? garbChar(i * 7, performance.now()) : c)).join('');
      requestAnimationFrame(step);
    })();
  }

  /* ---------- 位置推導 ---------- */
  const chargers = () => st().parts.filter(p => p.type === 'charger');
  function slotOf(taskId) { for (const c of chargers()) { const i = c.slots.findIndex(x => x && x.task === taskId); if (i >= 0) return { c, i, sl: c.slots[i] }; } return null; }
  function batteryWhere(t) {
    const bi = st().items.find(i => i.kind === 'battery' && i.task === t.id);
    if (bi) return bi.box ? 'box' : bi.stand ? 'stand' : 'scene';
    return slotOf(t.id) ? 'slot' : 'home';
  }
  function subWhere(t, sb) {
    const si = st().items.find(i => i.kind === 'sub' && i.task === t.id && i.sub === sb.id);
    if (si) return si.box ? 'box' : 'scene';
    const so = slotOf(t.id);
    if (so && so.sl.sub === sb.id) return so.sl.state;
    return 'home';
  }

  /* ---------- 派送 ---------- */
  const outlets = () => st().parts.filter(p => p.type === 'outlet').sort((a, b) => (a.label < b.label ? -1 : 1));
  // 任務指定的派發點；沒指定或被刪掉就用第一個（字母最前面的）
  const outletOf = t => { const os = outlets(); return os.find(o => o.id === t.outlet) || os[0] || null; };
  function spawnFx(r) { const now = performance.now(); S.born[r.item.id] = now; S.pulse = { id: r.outlet.id, t: now }; fire('item:dispatch', { it: r.item, outlet: r.outlet }); }
  function dispatchBattery(t, quiet) {
    if (!t || t.achievedAt) return null;
    const w = batteryWhere(t);
    if (w !== 'home') { if (!quiet) say(`${t.title} ${w === 'slot' ? '在充電座上' : '已在場上'}`, 'warn'); return null; }
    const r = sim.spawn('battery', t.id, null, (outletOf(t) || {}).id);
    if (!r) { say('沒有派發點', 'warn'); return null; }
    spawnFx(r); store.log('dispatch', t.id);
    if (!quiet) say(`${t.title} → ${r.outlet.label}`, 'ok');
    return r.outlet;
  }
  function dispatchSub(t, sb, auto) {
    if (!t || !sb || sb.done) return null;
    if (subWhere(t, sb) !== 'home') { if (!auto) say(`${t.title} · ${sb.title} 已經出去了`, 'warn'); return null; }
    const r = sim.spawn('sub', t.id, sb.id, (outletOf(t) || {}).id);
    if (!r) { if (!auto) say('沒有派發點', 'warn'); return null; }
    spawnFx(r); store.log(auto ? 'auto' : 'dispatch', t.id, sb.id);
    say(`${auto ? '派發' : '送出'} ${t.title} · ${sb.title}`, 'ok');
    return r.outlet;
  }
  // 智能模式：離截止越近、剩下的子任務越多，派得越快（1～12 倍）
  function urgency(t, now = Date.now()) {
    if (!store.state.settings.smart || !t.due) return 1;
    const due = Date.parse(t.due), left = due - now;
    if (left <= 0) return 12;
    const span = Math.max(3600e3, due - Date.parse(t.createdAt));
    const close = clamp(1 - left / span, 0, 1);
    const n = Math.max(1, t.subs.filter(x => !x.done).length);
    const pace = store.state.settings.dispatchEvery / (left / 1000 / n);   // 要準時做完，每個子任務能分到的時間
    return clamp(Math.max(1 + 7 * close * close, pace), 1, 12);
  }
  // 誰會自動派發：智能模式開著時，有截止時間的任務一律由它接手（蓋過各任務的「自動」）；其他任務看自己的「自動」
  const autoOn = t => (store.state.settings.smart && !!t.due) || t.auto;
  // 驚嘆號越多、越接近截止累積越快；已在充電座上的再加倍
  function autoDispatch(dt, force) {
    const set = store.state.settings;
    const s = st();
    if (!s.parts.some(p => p.type === 'outlet')) return null;
    const flying = s.items.filter(i => i.kind === 'sub' && !i.box).length + (S.evict ? 1 : 0);
    if (flying >= set.maxInFlight && !force) return null;
    let best = null, bestSub = null;
    for (const t of store.state.tasks) {
      if (t.achievedAt || t.fake || (!force && !autoOn(t))) continue;
      const so = slotOf(t.id);
      if ((so && so.sl.sub) || s.items.some(i => i.kind === 'sub' && i.task === t.id)) { t._acc = 0; continue; }
      const sb = store.nextSub(t);
      if (!sb) continue;
      const w = PRI_W[sb.pri] * urgency(t) * (so ? 2 : 1);
      t._acc = (t._acc || 0) + w * dt;
      const score = force ? w * 1e6 + t._acc : t._acc;
      if ((force || t._acc >= set.dispatchEvery) && (!best || score > best._score)) { best = t; best._score = score; bestSub = sb; }
    }
    if (!best) { if (force) say('沒有可以派發的子任務', 'warn'); return null; }
    best._acc = 0;
    return dispatchSub(best, bestSub, true);
  }

  /* ---------- 場上物件的去留 ---------- */
  function removeItem(it, ghost = true, fall = false) {
    const s = st();
    s.items = s.items.filter(i => i !== it);
    if (ghost) S.ghosts.push({ it: { ...it, belt: fall ? null : it.belt }, t0: performance.now(), dur: 480, vy: fall ? Math.max(4, it.vy) : 0, fall, seed: hashStr(it.id), task: store.task(it.task) });
    store.dirty();
  }
  function streakTo(it, el, done) {
    const gm = geoMap(), G = itemGeo(it, gm.m), r = el.getBoundingClientRect();
    S.streaks.push({ x0: G.ax, y0: G.ay, x1: r.left + Math.min(r.width, 48) / 2, y1: r.top + r.height / 2, t0: performance.now() + 140, dur: 520, seed: hashStr(it.id), done });
  }
  function rowEl(taskId) { return $('whList').querySelector(`li[data-id="${CSS.escape(taskId)}"] .ttl`); }
  function achieve(it, t) {
    const tab = $('wh').querySelector('[data-tab="ach"]');
    streakTo(it, tab, () => scramble(tab, null, { origin: 0, dur: 420 }));
    ripple(it.x, Math.min(it.y, st().grid.rows - 3), 'full');
    removeItem(it, true, true);
    t.achievedAt = new Date().toISOString(); S.open.delete(t.id);
    store.log('achieve', t.id); fire('task:achieve', { task: t });
    say(`完成：${t.title}`, 'ok');
  }
  // 任務清單裡充滿的電池點兩下：直接移到完成（電池在場上就從場上收走）
  function quickAchieve(t) {
    if (!t || t.achievedAt || !store.full(t)) return false;
    const it = st().items.find(i => i.kind === 'battery' && i.task === t.id);
    if (it) { if (it.claw) { const cl = sim.byId(st(), it.claw); if (cl) cl._it = null; } achieve(it, t); return true; }
    for (const c of chargers()) { let hit = false; c.slots.forEach((x, i) => { if (x && x.task === t.id) { c.slots[i] = null; hit = true; } }); if (hit) compact(c); }
    const tab = $('wh').querySelector('[data-tab="ach"]'); scramble(tab, null, { origin: 0, dur: 420 });
    t.achievedAt = new Date().toISOString(); S.open.delete(t.id);
    store.log('achieve', t.id); store.dirty(); fire('task:achieve', { task: t });
    say(`完成：${t.title}`, 'ok'); return true;
  }
  // 完成的任務只要有東西取消勾選，就回到任務
  function revert(t) {
    if (!t.achievedAt || store.full(t)) return;
    t.achievedAt = null; S.open.add(t.id); S.tab = 'tasks';
    // 已經有同名的任務在做：回來的這個加上 (2)、(3)…，不然重新載入時會被當成重複
    const taken = n => store.state.tasks.some(x => x !== t && !x.achievedAt && store.norm(x.title) === store.norm(n));
    if (taken(t.title)) { let k = 2; while (taken(`${t.title} (${k})`)) k++; t.title = `${t.title} (${k})`; }
    store.log('revert', t.id); store.dirty(); fire('task:revert', { task: t });
    say(`${t.title} 回到任務`);
  }
  const ev = {
    void(it) {
      if (it.kind === 'cube') { loseCube(it); return; }
      if (it.kind === 'rock') { removeItem(it, true, true); fire('item:void', { it }); return; }
      const t = store.task(it.task);
      if (it.kind === 'battery' && t && t.fake) { removeItem(it, true, true); fire('item:void', { it }); store.state.tasks = store.state.tasks.filter(x => x !== t); say(`${t.title} 掉出場外`); return; }
      if (it.kind === 'battery' && t && t.achievedAt) {
        const tab = $('wh').querySelector('[data-tab="ach"]'); streakTo(it, tab, () => scramble(tab, null, { origin: 0, dur: 420 }));
        removeItem(it, true, true); fire('item:void', { it }); say(`${t.title} 回到完成`); return;
      }
      if (it.kind === 'battery' && t && store.full(t)) return achieve(it, t);
      streakTo(it, (S.tab === 'tasks' && rowEl(it.task)) || $('wh').querySelector('[data-tab="tasks"]'), () => { const r = rowEl(it.task); if (r) scramble(r, null, { origin: 0, dur: 420 }); });
      removeItem(it, true, true); fire('item:void', { it });
      store.log('void', it.task, it.sub);
      say(`${t ? t.title : '?'}${it.kind === 'sub' ? ' · ' + (store.sub(t, it.sub) || {}).title : ''} 回到倉庫`);
    },
    capture(it, c) { capture(it, c); },
    box(it, p) { fire('box:in', { it, p }); S.boxFx[p.id + 'o'] = performance.now(); },
    boxFull(it, p) { const now = performance.now(); if (now - (S.boxFx[p.id + 'w'] || 0) > 1500) { S.boxFx[p.id + 'w'] = now; fire('ui:warn'); say(`${pname(p)} 滿了（${sim.BOX_MAX} 個）`, 'warn'); } },
    catapult(it, a, b, phase) {
      const now = performance.now();
      if (phase === 'launch') { S.catFx[a.id] = now; fire('cat:launch', { it, p: a }); }
      else { S.catFx[b.id] = now; fire('cat:land', { it, p: b }); ripple(it.x, it.y, 'pout'); }
    },
    lift(it, e, phase) { fire(phase === 'start' ? 'lift:start' : 'lift:end', { it, p: e }); if (phase === 'end') { S.born[it.id] = performance.now(); ripple(it.x, it.y, 'pout'); } },
    teleport(it, a, b) {
      S.born[it.id] = performance.now(); fire('portal:warp', { it, from: a, to: b });
      const A = sim.portalCenter(st(), a, null), B = sim.portalCenter(st(), b, null);
      ripple(A.x, A.y, 'pin'); ripple(B.x, B.y, 'pout');
    }
  };

  /* ---------- 充電座 ---------- */
  function ejectSpec(c, kind, task, sub, reuse) {
    const it = reuse || { id: store.itemId(), kind, task, sub: sub || null };
    const q = st().items.filter(i => i !== it && i.ejected === c.id);
    const last = Math.max(0, ...q.map(i => i.wait || 0));
    const near = q.some(i => !(i.wait > 0) && i.y < c.y + CH_H + 9);
    const wait = q.some(i => i.wait > 0) ? last + 0.5 : near ? 0.5 : 0;
    // 出口朝下：從底部掉出來；朝左右：從側邊底部丟出去
    const side = c.out === 'left' ? -1 : c.out === 'right' ? 1 : 0;
    if (side) Object.assign(it, { x: side < 0 ? c.x - 1.5 : c.x + CH_W + 0.5, y: c.y + CH_H - 0.4, vx: side * 7, vy: 0, belt: null, s: null, ejected: c.id, wait });
    else Object.assign(it, { x: c.x + 8.5, y: c.y + CH_H + 0.6, vx: 0, vy: 0, belt: null, s: null, ejected: c.id, wait });
    if (!st().items.includes(it)) st().items.push(it);
    S.born[it.id] = performance.now() + wait * 1000;
    store.dirty();
    return it;
  }
  function install(c, i, t, subId) {
    // 沒有子任務的任務：整顆電池就是工作本身，卡片上直接可以「開始」
    c.slots[i] = { task: t.id, sub: subId || null, state: subId ? 'pending' : null, startedAt: null, at: subId || (!t.subs.length && !t.done) ? Date.now() : 0 };
    const b = st().items.find(x => x.kind === 'battery' && x.task === t.id);
    if (b) removeItem(b);
    reflow(c);
    store.log('install', t.id, subId); fire('charger:dock', { c, task: t });
    const sb = store.sub(t, subId);
    say(sb ? `${t.title} · ${sb.title} 到了` : `${t.title} 上座`, sb ? 'ok' : 'info');
  }
  function capture(it, c) {
    if (it.kind === 'rock' && it.fe) { feedFake(c, it); return; }
    if (it.kind === 'rock') {
      S.noise[c.id] = performance.now(); fire('charger:grind', { c });
      ejectSpec(c, 'rock', null, null, it);
      say('石頭刮傷了充電座！', 'warn');
      return;
    }
    const t = store.task(it.task);
    if (!t) { removeItem(it); return; }
    const so = slotOf(t.id);
    if (it.kind === 'battery' && t.achievedAt) { ejectSpec(c, 'battery', t.id, null, it); say(`${t.title} 已經完成了，不用再充電`, 'warn'); return; }
    if (it.kind === 'battery') {
      if (so) { removeItem(it); S.slotFx[so.c.id + so.i] = performance.now(); return; }
      return admit(c, t, it, null);
    }
    const sb = store.sub(t, it.sub);
    if (!sb || sb.done) { ejectSpec(c, 'sub', t.id, it.sub, it); return; }
    if (so && so.c === c) {
      if (so.sl.sub) { ejectSpec(c, 'sub', t.id, sb.id, it); say(`${t.title} 已有子任務在座上`, 'warn'); return; }
      removeItem(it);
      so.sl.sub = sb.id; so.sl.state = 'pending'; so.sl.startedAt = null; so.sl.at = Date.now();
      S.slotFx[c.id + so.i] = performance.now();
      store.log('dock', t.id, sb.id); fire('charger:dock', { c, task: t, sub: sb });
      say(`${t.title} · ${sb.title} 到了`, 'ok');
      return;
    }
    if (so) { ejectSpec(c, 'sub', t.id, sb.id, it); say(`${t.title} 在另一個充電座上`, 'warn'); return; }
    admit(c, t, it, sb.id);
  }
  // 有空位就裝；滿了而且新來的優先度比較高，就問要不要剔除一個
  function admit(c, t, it, subId) {
    const free = c.slots.findIndex(x => !x);
    if (free >= 0) { removeItem(it, false); install(c, free, t, subId); return; }
    const inc = subId ? (store.sub(t, subId) || {}).pri || 0 : store.pri(t);
    const cand = c.slots.map((x, i) => ({ i, t: store.task(x.task) })).filter(o => o.t && store.pri(o.t) < inc).map(o => o.i);
    if (!cand.length || S.evict) { ejectSpec(c, it.kind, t.id, subId, it); say('充電座滿了', 'warn'); return; }
    removeItem(it, false);
    S.evict = { c: c.id, kind: it.kind, task: t.id, sub: subId, cand };
    say(`充電座滿了：要換掉一個讓 ${t.title} 進來嗎？`, 'warn');
  }
  // keep：換掉的那格馬上有新電池進來，不要讓其他電池往前擠
  function unload(c, i, why, keep) {
    const sl = c.slots[i]; if (!sl) return;
    const t = store.task(sl.task), sb = store.sub(t, sl.sub);
    if (sb) { if (sl.state === 'active') sb.spent += Date.now() - sl.startedAt; ejectSpec(c, 'sub', t.id, sb.id); }
    c.slots[i] = null; if (!keep) compact(c);
    if (t && !t.achievedAt) ejectSpec(c, 'battery', t.id);
    store.log('unload', sl.task); fire('charger:eject', { c, task: t });
    if (why !== 'quiet') say(`${t ? t.title : '?'} 離開充電座`);
  }
  function slotAct(c, i, a) {
    const sl = c.slots[i];
    if (a === 'keep' || a === 'evict') {
      const E = S.evict; if (!E || E.c !== c.id) return;
      S.evict = null;
      const t = store.task(E.task);
      if (!t) return;
      if (a === 'evict' && c.slots[i]) { unload(c, i, 'quiet', true); install(c, i, t, E.sub); }
      else { ejectSpec(c, E.kind, E.task, E.sub); say(`${t.title} 沒有進座`); }
      return;
    }
    if (!sl) return;
    const t = store.task(sl.task), sb = store.sub(t, sl.sub);
    if (a === 'unload') { unload(c, i); return; }
    if (!sb) {
      if (!t || t.subs.length || t.done) return;
      if (a === 'start') { sl.state = 'active'; sl.startedAt = Date.now(); store.log('start', t.id); say(`進行中：${t.title}`, 'ok'); fire('task:start', { task: t }); }
      else if (a === 'hold') { t.spent = (t.spent || 0) + Date.now() - (sl.startedAt || Date.now()); sl.state = null; sl.startedAt = null; store.log('hold', t.id); say(`暫停 ${t.title}`); fire('task:pause', { task: t }); }
      else if (a === 'finish') {
        if (sl.state === 'active') t.spent = (t.spent || 0) + Date.now() - sl.startedAt;
        sl.state = null; sl.startedAt = null;
        S.flash[t.id] = { from: 0, until: performance.now() + 700 };
        t.done = true; store.log('done', t.id);
        say(`完成 ${t.title}`, 'ok'); fire('task:full', { task: t }); ripple(slotX(c, i) + 0.5, c.y + CH_H - 4, 'full');
      }
      store.dirty(); return;
    }
    if (a === 'start') { sl.state = 'active'; sl.startedAt = Date.now(); store.log('start', t.id, sb.id); say(`進行中：${t.title} · ${sb.title}`, 'ok'); fire('sub:start', { task: t, sub: sb }); }
    else if (a === 'reject') { ejectSpec(c, 'sub', t.id, sb.id); sl.sub = null; sl.state = null; store.log('later', t.id, sb.id); say(`稍後 ${t.title} · ${sb.title}`); fire('charger:eject', { c }); }
    else if (a === 'finish') finishSub(t, sb, c, i);
    else if (a === 'abort') {
      sb.spent += Date.now() - (sl.startedAt || Date.now());
      ejectSpec(c, 'sub', t.id, sb.id); sl.sub = null; sl.state = null; sl.startedAt = null;
      store.log('abort', t.id, sb.id); say(`中止 ${t.title} · ${sb.title}`); fire('sub:pause', { task: t, sub: sb });
    }
    store.dirty();
  }
  function finishSub(t, sb, c, i) {
    const before = store.level(t);
    const sl = c && c.slots[i];
    if (sl && sl.sub === sb.id) { if (sl.state === 'active') sb.spent += Date.now() - sl.startedAt; sl.sub = null; sl.state = null; sl.startedAt = null; }
    sb.done = true; sb.doneAt = new Date().toISOString();
    S.flash[t.id] = { from: before, until: performance.now() + 700 };
    store.log('done', t.id, sb.id);
    say(`完成 ${t.title} · ${sb.title}  ${store.level(t) * 10}%`, 'ok');
    fire(store.full(t) ? 'task:full' : 'sub:done', { task: t, sub: sb });
    if (c && i >= 0) ripple(slotX(c, i) + 0.5, c.y + CH_H - 4, store.full(t) ? 'full' : 'done');
    store.dirty();
  }
  function fmt(ms) { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`; }

  // 充電座上方的卡片：待開始（彈窗）、進行中、要不要剔除
  const soloIn = sl => { const t = store.task(sl.task); return !!t && !t.subs.length && !t.done; };
  function renderCards() {
    const sig = JSON.stringify(chargers().map(c => [c.id, c.slots.map(x => x && [x.task, x.sub, x.state, x.at, (store.sub(store.task(x.task), x.sub) || {}).title, (store.task(x.task) || {}).done])])) + JSON.stringify(S.evict);
    if (sig !== S.cuiSig) {
      S.cuiSig = sig;
      const fa = document.activeElement, fk = fa && cui.contains(fa) ? fa.dataset.k : null;
      cui.textContent = '';
      for (const c of chargers()) {
        const card = document.createElement('div');
        card.className = 'card frame'; card.dataset.c = c.id;
        let ask = false, any = false;
        const btn = (label, a, i, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'br ' + cls; b.dataset.a = a; b.dataset.i = i; b.dataset.k = c.id + a + i; setText(b, label); return b; };
        const E = S.evict && S.evict.c === c.id ? S.evict : null;
        if (E) {
          ask = any = true;
          const t = store.task(E.task), sb = store.sub(t, E.sub);
          const l1 = document.createElement('div'); l1.className = 'ln';
          const b = document.createElement('b'); setText(b, `滿了：${t ? t.title : '?'}${sb ? ' · ' + sb.title : ''} ${bangs(sb ? sb.pri : store.pri(t))} 換掉？`); l1.append(b); card.append(l1);
          const l2 = document.createElement('div'); l2.className = 'ln';
          for (const i of E.cand) { const ot = store.task(c.slots[i] && c.slots[i].task); if (ot) l2.append(btn(`${i + 1} ${short(ot.title, 14)}${store.pri(ot) ? ' ' + bangs(store.pri(ot)) : ''}`, 'evict', i)); }
          l2.append(btn('不要', 'keep', -1)); card.append(l2);
        }
        // 晚到的排在上面；卡片貼著充電座往上長，舊的按鈕不會被擠走
        c.slots.map((sl, i) => ({ sl, i })).filter(o => o.sl && (o.sl.sub || soloIn(o.sl))).sort((a, b) => (b.sl.at || 0) - (a.sl.at || 0)).forEach(({ sl, i }) => {
          const t = store.task(sl.task), sb = store.sub(t, sl.sub); if (!t) return;
          any = true;
          const ln = document.createElement('div'); ln.className = 'ln';
          const n = document.createElement('span'); n.className = 'dim'; n.textContent = `[${i + 1}]`;
          const b = document.createElement('b'); b.className = 'cn'; setText(b, sb ? `${t.title} · ${sb.title}` : t.title);   // 太長會跑馬燈
          ln.append(n, b);
          if (!sb) {
            // 沒有子任務：[開始] → 計時 + [完成] [暫停]
            if (sl.state === 'active') { const tm = document.createElement('span'); tm.className = 'tm dim'; tm.dataset.since = sl.startedAt; tm.textContent = fmt(Date.now() - sl.startedAt); ln.append(tm, btn('完成', 'finish', i, 'gd'), btn('暫停', 'hold', i)); }
            else ln.append(btn('開始', 'start', i, 'go'));
            card.append(ln); return;
          }
          if (sl.state === 'pending') { ask = true; ln.append(btn('開始', 'start', i, 'go'), btn('稍後', 'reject', i, 'no')); }
          else { const tm = document.createElement('span'); tm.className = 'tm dim'; tm.dataset.since = sl.startedAt; tm.textContent = fmt(Date.now() - sl.startedAt); ln.append(tm, btn('完成', 'finish', i, 'gd'), btn('中止', 'abort', i, 'no')); }
          card.append(ln);
        });
        if (!any) continue;
        if (ask) card.classList.add('ask');
        cui.append(card);
        for (const el of card.querySelectorAll('b')) scramble(el, null, { dur: 380 });
        if (fk) { const f = card.querySelector(`[data-k="${CSS.escape(fk)}"]`); if (f) f.focus({ preventScroll: true }); }
      }
    }
    // 跟著視角移動
    for (const card of cui.children) {
      const c = chargers().find(p => p.id === card.dataset.c); if (!c) continue;
      const h = card.offsetHeight, w = card.offsetWidth;
      let x = sx(c.x) - S.ox, y = sy(c.y) - S.oy - h - 6;
      if (y < 0) y = sy(c.y + CH_H + 1) - S.oy + 4;
      x = clamp(x, 0, Math.max(0, S.vw - w));
      card.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    }
  }
  cui.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const c = chargers().find(p => p.id === b.closest('.card').dataset.c); if (!c) return;
    slotAct(c, +b.dataset.i, b.dataset.a);
  });
  for (const el of [cui, $('insp')]) el.addEventListener('pointerdown', e => e.stopPropagation());

  /* ---------- 零件操作 ---------- */
  function clampPart(p) {
    const g = st().grid;
    if (p.type === 'box') { const G = sim.boxGeo(p, p.id ? sim.boxCount(st(), p) : 0), half = p.x - G.left; p.x = clamp(p.x, half + 1, g.cols - half - 2); p.y = clamp(p.y, G.L + 2, g.rows - 6); return; }
    if (p.type === 'boost') { p.x = clamp(p.x, 2, g.cols - 4); p.y = clamp(p.y, 0, g.rows - 5); return; }
    if (p.type === 'gen') { p.x = clamp(p.x, 1, g.cols - GEN_W - 1); p.y = clamp(p.y, 0, g.rows - 8); return; }
    if (p.type === 'rocket') { p.x = clamp(p.x, 0, g.cols - RK_W); p.y = clamp(p.y, 4, g.rows - 6); return; }
    if (p.type === 'fx') { p.x = clamp(p.x, 0, g.cols - FX_W); p.y = clamp(p.y, 0, g.rows - 6); return; }
    if (p.type === 'monitor') { p.x = clamp(p.x, 0, g.cols - MON_W); p.y = clamp(p.y, 0, g.rows - 7); return; }
    if (p.type === 'rail') { p.w = clamp(p.w || 20, RAIL_MIN, Math.min(RAIL_MAX, g.cols)); p.x = clamp(p.x, 0, g.cols - p.w); p.y = clamp(p.y, 1, g.rows - 4); return; }
    if (p.type === 'comb') { p.x = clamp(p.x, 0, g.cols - CB_W); p.y = clamp(p.y, 1, g.rows - CB_H - 3); return; }
    if (p.type === 'frame') { p.x = clamp(p.x, 0, g.cols - FR_W); p.y = clamp(p.y, 1, g.rows - FR_H - 2); return; }
    if (p.type === 'beacon') { p.x = clamp(p.x, 0, g.cols - BC_W); p.y = clamp(p.y, 0, g.rows - BC_H - 3); return; }
    if (p.type === 'pad') { p.x = clamp(p.x, 0, g.cols - PAD_W); p.y = clamp(p.y, 1, g.rows - 4); return; }
    if (p.type === 'claw') { p.x = clamp(p.x, 0, g.cols - CLAW_W); p.y = clamp(p.y, 1, g.rows - 4); return; }
    if (p.type === 'stand') { p.x = clamp(p.x, 0, g.cols - STAND_W); p.y = clamp(p.y, 8, g.rows - 5 - standH(p)); return; }
    if (p.type === 'det') { const n = detLen(p); if (p.rot) { p.x = clamp(p.x, 1, g.cols - 2); p.y = clamp(p.y, 0, g.rows - 4 - n); } else { p.x = clamp(p.x, 0, g.cols - n); p.y = clamp(p.y, 3, g.rows - 5); } return; }
    if (p.type === 'button') { p.x = clamp(p.x, 1, g.cols - 2); p.y = clamp(p.y, 0, g.rows - 5); return; }
    if (p.type === 'catapult') { p.x = clamp(p.x, 2, g.cols - 3); p.y = clamp(p.y, 1, g.rows - 7); return; }
    const tz = p.type === 'text' ? textSize(p) : null;
    const w = tz ? tz.w : p.type === 'charger' ? CH_W : p.type === 'clock' ? CLK_W : p.type === 'outlet' || p.type === 'rock' || p.type === 'fe' || p.type === 'filt' ? 5 : p.type === 'fbat' ? 13 : 1;
    const h = tz ? tz.h : p.type === 'charger' ? CH_H + 1 : p.type === 'clock' ? CLK_H : p.type === 'outlet' ? 2 : 1;
    p.x = clamp(p.x, p.type === 'motor' ? 1 : 0, g.cols - w - (p.type === 'motor' ? 1 : 0));
    p.y = clamp(p.y, 0, g.rows - 4 - h);
  }
  function snapMotor(p) {
    const s = st(); let best = null, bd = 2.2;
    for (const a of s.parts) if (a.type === 'axle') {
      const o = sim.partAt(s, 'motor', a.x, a.y + 1); if (o && o !== p) continue;
      const d = Math.hypot(p.x - a.x, (p.y - a.y - 1) * 1.5); if (d < bd) { bd = d; best = a; }
    }
    if (best) { p.x = best.x; p.y = best.y + 1; }
  }
  // 傳送門靠近輸送帶就貼上去（記住在帶子上的比例位置）；遠離就變回憑空放置
  function attachPortal(p) {
    // 彈射器的發射台是用底座（往下兩格的 [=]）去貼輸送帶
    const s = st(), px = p.x + 0.5, py = p.y + 0.5 + (p.type === 'catapult' && p.role === 'L' ? 2 : 0); let best = null, bd = 0.9, bf = 0;
    for (const b of s.parts) if (b.type === 'belt') {
      const G = sim.geo(s, b, null); if (!G) continue;
      const dx = G.x1 - G.x0, dy = G.y1 - G.y0, l2 = dx * dx + dy * dy || 1;
      const f = clamp(((px - G.x0) * dx + (py - G.y0) * dy) / l2, 0.05, 0.95);
      const d = Math.hypot(px - G.x0 - dx * f, (py - G.y0 - dy * f) * sim.ASPECT);
      if (d < bd) { bd = d; best = G; bf = f; }
    }
    if (best) { const was = p.belt; p.belt = best.id; p.f = bf; if (was !== best.id) p.dir = Math.abs(best.x1 - best.x0) >= Math.abs(best.y1 - best.y0) * sim.ASPECT ? 0 : 1; }
    else { delete p.belt; delete p.f; }
  }
  // 加速模塊靠近馬達正下方、或升降機下面那條輸送帶的正中間下方就貼上去
  function liftBoostPos(e) {
    const { B } = sim.liftBelts(st(), e, null); if (!B) return null;
    const x = e.x + Math.floor((e.w - 1) / 2), y = Math.round(sim.yAt(B, x + 0.5) - 0.5) + 1;
    return Number.isFinite(y) ? { x, y } : null;
  }
  function snapBoost(p) {
    const s = st(); let best = null, bd = 2.6;
    for (const m of s.parts) if (m.type === 'motor') {
      const o = s.parts.find(q => q.type === 'boost' && q !== p && !q.lift && !q.gen && !q.claw && q.x === m.x && q.y === m.y + 1); if (o) continue;
      const d = Math.hypot(p.x - m.x, (p.y - m.y - 1) * 1.5); if (d < bd) { bd = d; best = { x: m.x, y: m.y + 1 }; }
    }
    for (const e of s.parts) if (e.type === 'lift') {
      if (s.parts.some(q => q.type === 'boost' && q !== p && q.lift === e.id)) continue;
      const P = liftBoostPos(e); if (!P) continue;
      const d = Math.hypot(p.x - P.x, (p.y - P.y) * 1.5); if (d < bd) { bd = d; best = { ...P, lift: e.id }; }
    }
    // 生成器：放進右邊的槽裡
    for (const g of s.parts) if (g.type === 'gen') {
      if (s.parts.some(q => q.type === 'boost' && q !== p && q.gen === g.id)) continue;
      const P = genBoostPos(g), d = Math.hypot(p.x - P.x, (p.y - P.y) * 1.5); if (d < Math.max(bd, 3.2)) { bd = d; best = { ...P, gen: g.id }; }
    }
    // 夾子：放在夾子上面（有篩選器就疊在篩選器上面）
    for (const c of s.parts) if (c.type === 'claw' && c.rail) {
      if (s.parts.some(q => q.type === 'boost' && q !== p && q.claw === c.id)) continue;
      const P = clawBoostPos(c), d = Math.hypot(p.x - P.x, (p.y - P.y) * 1.5); if (d < Math.max(bd, 3)) { bd = d; best = { ...P, claw: c.id }; }
    }
    delete p.lift; delete p.gen; delete p.claw;
    if (best) { p.x = best.x; p.y = best.y; if (best.lift) p.lift = best.lift; if (best.gen) p.gen = best.gen; if (best.claw) p.claw = best.claw; }
  }
  // 箱子靠近派發點上方就疊上去（箱底在派發點正上方一格、中心對齊）
  function snapBox(p) {
    for (const o of st().parts) if (o.type === 'outlet' && Math.abs(p.x - (o.x + 2)) <= 2 && Math.abs(p.y - (o.y - 1)) <= 2) { p.x = o.x + 2; p.y = o.y - 1; return; }
  }
  // 放藍色時，橘色先放在右邊 10 格
  function mateOf(p) { const o = { type: 'portal', color: 'orange', x: p.x + 10, y: p.y, dir: p.dir }; clampPart(o); attachPortal(o); return o; }
  function template(type) {
    if (type === 'text') return { type, x: 0, y: 0, text: '', color: 'hi' };
    if (type === 'lift') return { type, x: 0, y: 0, w: 5, dir: 'up' };
    if (type === 'clock') return { type, x: 0, y: 0, link: null, dur: 1500, state: 'idle', endAt: null, remain: 1500 };
    if (type === 'rock' || type === 'fe' || type === 'fbat') return { type, x: 0, y: 0 };
    if (type === 'filt') return { type, x: 0, y: 0, kind: 'battery', yes: 'left', no: 'right' };
    if (type === 'box') return { type, x: 0, y: 0, out: 'down' };
    if (type === 'boost') return { type, x: 0, y: 0, mul: 2 };
    if (type === 'gen') return { type, x: 0, y: 0, out: 'down', make: 'rock' };
    if (type === 'rocket') return { type, x: 0, y: 0, mode: 'dir', ang: -Math.PI / 3 };
    if (type === 'monitor') return { type, x: 0, y: 0, link: null, when: 'full' };
    if (type === 'det') return { type, x: 0, y: 0, w: 7, rot: 0 };
    if (type === 'stand') return { type, x: 0, y: 0, h: 2 };
    if (type === 'rail') return { type, x: 0, y: 0, w: 20 };
    if (type === 'pad') return { type, x: 0, y: 0 };
    if (type === 'beacon') return { type, x: 0, y: 0, dur: 60 };
    if (type === 'comb') return { type, x: 0, y: 0, out: 'down' };
    if (type === 'frame') return { type, x: 0, y: 0, rate: 60 };
    if (type === 'claw') return { type, x: 0, y: 0, mode: 'auto' };
    if (type === 'fx') return { type, x: 0, y: 0, kind: 'firework' };
    if (type === 'catapult') return { type, x: 0, y: 0, role: 'L' };
    if (type === 'portal') return { type, x: 0, y: 0, color: 'blue', dir: 0 };
    if (type === 'motor') return { type, x: 0, y: 0, dir: 0 };
    if (type === 'charger') return { type, x: 0, y: 0, slots: [null, null, null] };
    if (type === 'outlet') { const used = new Set(st().parts.filter(p => p.type === 'outlet').map(p => p.label)); return { type, x: 0, y: 0, label: [...'ABCDEFGHJKLMNPRSTUVXYZ'].find(c => !used.has(c)) || 'Z' }; }
    return { type, x: 0, y: 0 };
  }
  function centerOn(p, c) {
    const off = { charger: [8, 4], outlet: [2, 0], rock: [2, 0], clock: [10, 2], text: [1, 0], lift: [1, 0], box: [0, -1], gen: [5, 1], rocket: [3, 0], fx: [2, 1], monitor: [3, 1], det: [3, 0], rail: [10, 0], claw: [1, 0], pad: [3, 0], beacon: [4, 7], comb: [11, 5], frame: [8, 4], stand: [2, 1], fe: [2, 0], fbat: [6, 0], filt: [2, 0] }[p.type] || [0, 0];
    p.x = Math.floor(c.x) - off[0]; p.y = Math.floor(c.y) - off[1];
    clampPart(p);
    snapAfterMove(p);
  }
  function snapAfterMove(p) {
    if (p.type === 'motor') snapMotor(p);
    if (p.type === 'portal' || p.type === 'catapult') attachPortal(p);
    if (p.type === 'boost') snapBoost(p);
    if (p.type === 'box') snapBox(p);
    if (p.type === 'button') snapButton(p);
    if (p.type === 'monitor') snapMonitor(p);
    if (p.type === 'stand') snapStand(p);
    if (p.type === 'filt') snapFilter(p);
    if (p.type === 'claw') snapClaw(p);
    if (p.type === 'pad') snapPad(p);
    if (p.type === 'text') attachText(p, textMonitor(p));
  }
  function addPart(p) {
    const s = st();
    if (p.type === 'catapult') {
      const n = store.nextPartId('catapult').slice(1), now = performance.now();
      const o = { type: 'catapult', role: 'T', x: p.x + 16, y: p.y - 2 }; clampPart(o); attachPortal(o);
      p.id = 'j' + n; o.id = 'j' + n + 'o'; p.pair = o.id; o.pair = p.id; delete p.dir; delete o.dir;
      s.parts.push(p, o); S.born[p.id] = now; S.born[o.id] = now;
      S.sel = { kind: 'part', id: p.id }; store.dirty();
      say(`彈射器 ${n}：東西掉進杯子（或經過貼在輸送帶上的發射台）就飛到黃色落點`);
      return;
    }
    if (p.type === 'fbat') { addFakeBattery(p.x + 0.5, p.y + 0.5); return; }
    if (p.type === 'fe') {
      const it = { id: store.itemId(), kind: 'rock', fe: true, task: null, sub: null, x: p.x + 2.5, y: p.y + 0.5, vx: 0, vy: 0, belt: null, s: null, ejected: null };
      s.items.push(it); S.born[it.id] = performance.now(); S.sel = { kind: 'item', id: it.id }; store.dirty();
      return;
    }
    if (p.type === 'rock') {
      const it = { id: store.itemId(), kind: 'rock', task: null, sub: null, x: p.x + 2.5, y: p.y + 0.5, vx: 0, vy: 0, belt: null, s: null, ejected: null };
      s.items.push(it); S.born[it.id] = performance.now(); S.sel = { kind: 'item', id: it.id }; store.dirty();
      return;
    }
    if (p.type === 'portal') {
      const n = store.nextPartId('portal').slice(1), o = mateOf(p), now = performance.now();
      p.id = 'p' + n; o.id = 'p' + n + 'o'; p.pair = o.id; o.pair = p.id;
      s.parts.push(p, o); S.born[p.id] = now; S.born[o.id] = now;
      S.sel = { kind: 'part', id: p.id }; store.dirty();
      say(`傳送門 ${n}：從藍色進去、橘色出來（R 旋轉）`);
      return;
    }
    if (p.type === 'lift') { startLiftPick(); return; }
    p.id = store.nextPartId(p.type);
    if (p.type === 'rocket') { p.tx = clamp(p.x + 24, 0, s.grid.cols - 1); p.ty = clamp(p.y - 8, 0, s.grid.rows - 4); }
    s.parts.push(p);
    if (p.type === 'text') { S.sel = { kind: 'part', id: p.id }; editText(p, true); return; }
    if (p.type === 'outlet' && !s.parts.some(q => q.type === 'outlet' && q.id === s.activeOutlet)) s.activeOutlet = p.id;
    S.born[p.id] = performance.now();
    S.sel = { kind: 'part', id: p.id };
    if (p.type === 'rocket') say('火箭炮：選位置或方向，中間放一個按鈕，按按鈕發射');
    if (p.type === 'button') { S.sel = null; say(hostOf(p) ? '按鈕：左鍵按一下觸發，右鍵刪除' : '按鈕：拖到火箭炮、效果生成器的中間或生成器上面；左鍵按、右鍵刪除'); }
    if (p.type === 'monitor') say(p.det ? `${pname(p)} 接上${pname(sim.byId(s, p.det))}：有東西通過就送訊號` : '監測器：綁定充電座或接到通量偵測模塊上，有事情時送訊號給貼著它的效果、火箭炮');
    if (p.type === 'comb') say('電池組合器：已完成的電池碰到就插進去，湊滿 5 個合成脈波方塊');
    if (p.type === 'frame') say('脈波框架：把脈波方塊放進來，能量用完前會一直發出脈波');
    if (p.type === 'beacon') say('成就燈塔：電池碰到就會自己裝上；監測器可以在沒電時送訊號叫夾子來換');
    if (p.type === 'pad') say(p.belt ? '夾取平臺：東西會停在上面等夾子，把夾子的「夾」對準它' : '夾取平臺：拖到輸送帶上');
    if (p.type === 'rail') say('平臺：拖兩端調長度、拖中間移動；下面可以掛夾子，上面可以放東西');
    if (p.type === 'claw') say(p.rail ? '夾子：選取後拖「夾」「放」兩個字設定位置；上面可以裝篩選器、加速模塊' : '夾子：放到平臺上');
    if (p.type === 'filt') say(p.claw ? '篩選器裝在夾子上：選要夾什麼' : p.box ? '篩選器裝上了：選要篩什麼、符合的和其他的各往哪邊出去' : '篩選器：拖到箱子的正下方或夾子上面裝上');
    if (p.type === 'stand') say('展示架：把電池丟到插座上就會插好；並排放會拼成一排，選取後上下拖插座調高度');
    if (p.type === 'det') say('通量偵測模塊：把監測器拖到它上面接起來；選取後拖兩端調長度、R 旋轉');
    if (p.type === 'fx') say('效果生成器：放煙花或音效；貼著監測器放，或中間放一個按鈕');
    store.dirty();
  }
  // 文字零件：直接在場景上打字。Enter 完成、Shift+Enter 換行、Esc 取消；清空就刪掉
  const txtEd = $('txtEd');
  function placeEditor() {
    const p = S.edit && st().parts.find(q => q.id === S.edit.id); if (!p) return;
    const L = txtEd.value.split('\n'), w = Math.max(6, ...L.map(l => cells(l).reduce((a, q) => a + q.w, 0) + 1));
    Object.assign(txtEd.style, { left: Math.round(sx(p.x)) + 'px', top: Math.round(sy(p.y)) + 'px', width: Math.ceil(w * S.cw) + 'px', height: Math.ceil(Math.max(1, L.length) * S.chh) + 'px', font: `${S.fs}px/${S.chh}px ${MONO}` });
  }
  function editText(p, fresh) {
    if (S.edit) endEdit(true);
    S.edit = { id: p.id, old: p.text, fresh: !!fresh };
    txtEd.value = p.text; txtEd.hidden = false; placeEditor();
    txtEd.focus({ preventScroll: true }); txtEd.setSelectionRange(txtEd.value.length, txtEd.value.length);
  }
  function endEdit(save) {
    const E = S.edit; if (!E) return;
    S.edit = null; txtEd.hidden = true;
    const p = st().parts.find(q => q.id === E.id); if (!p) return;
    const v = store.textLines(save ? txtEd.value : E.old).join('\n');
    if (!v.trim()) { deletePart(p); return; }
    p.text = v; clampPart(p); S.born[p.id] = performance.now(); store.dirty();
    if (save && v !== E.old) fire('text:commit', { p });
    stage.focus({ preventScroll: true });
  }
  txtEd.addEventListener('input', () => {
    const L = store.textLines(txtEd.value + '\u0001');   // 保留正在打的空白行
    if (txtEd.value.split('\n').length > 8) { const pos = txtEd.selectionStart; txtEd.value = txtEd.value.split('\n').slice(0, 8).join('\n'); txtEd.setSelectionRange(pos, pos); }
    placeEditor(); void L; fire('text:key');
  });
  txtEd.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); endEdit(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endEdit(false); }
  });
  txtEd.addEventListener('blur', () => { if (S.edit) endEdit(true); });
  txtEd.addEventListener('pointerdown', e => e.stopPropagation());
  function viewCenter() { return { x: cam().x + S.vw / S.cw / 2, y: cam().y + S.vh / S.chh / 2 }; }
  function deletePart(p) {
    const s = st();
    S.ghosts.push({ cells: partCells(p, performance.now(), null), t0: performance.now(), dur: 420, seed: hashStr(p.id) });
    const liftsGone = s.parts.filter(q => q.type === 'lift' && [q.top, q.bot].some(id => id === p.id || (p.type === 'axle' && sim.beltsOf(s, p.id).some(b => b.id === id))));
    for (const q of liftsGone) S.ghosts.push({ cells: partCells(q, performance.now(), null), t0: performance.now(), dur: 420, seed: hashStr(q.id) });
    s.parts = s.parts.filter(q => !liftsGone.includes(q));
    if (p.type === 'axle') {
      for (const b of sim.beltsOf(s, p.id)) S.ghosts.push({ cells: beltCells(b, sim.geo(s, b, null), 0), t0: performance.now(), dur: 420, seed: hashStr(b.id) });
      s.parts = s.parts.filter(q => !(q.type === 'belt' && (q.a === p.id || q.b === p.id)));
    }
    if (p.type === 'charger' && S.evict && S.evict.c === p.id) S.evict = null;
    if (p.type === 'stand') for (const it of s.items.filter(i => i.stand === p.id)) { delete it.stand; it.vy = 0; }
    if (p.type === 'claw') for (const it of s.items.filter(i => i.claw === p.id)) { delete it.claw; it.vy = 0; }
    if (p.type === 'beacon') for (const it of s.items.filter(i => i.beacon === p.id)) { delete it.beacon; it.vy = 0; }
    if (p.type === 'comb') for (const it of s.items.filter(i => i.comb === p.id)) { delete it.comb; delete it.ci; it.vy = 0; }
    if (p.type === 'frame') for (const it of s.items.filter(i => i.frame === p.id)) { delete it.frame; it.vy = 0; }
    if (p.type === 'rail') for (const q of s.parts) if (q.type === 'claw' && q.rail === p.id) { delete q.rail; for (const it of s.items.filter(i => i.claw === q.id)) { delete it.claw; it.vy = 0; } q._it = null; q._st = 'idle'; }
    for (const q of s.parts) if (q.type === 'filt' && q.claw === p.id) delete q.claw;
    if (p.type === 'box') for (const it of s.items.filter(i => i.box === p.id)) {
      // 箱子拆掉：裡面的東西散出來掉下去
      const G = sim.boxGeo(p, 0); delete it.box; delete it.bt;
      it.x = p.x + 0.5 + (Math.random() - 0.5) * 4; it.y = G.top + 0.5; it.vx = (Math.random() - 0.5) * 8; it.vy = -5 - Math.random() * 4; it.belt = null; it.s = null; S.born[it.id] = performance.now();
    }
    for (const q of s.parts) if (q.type === 'boost' && q.lift && (q.lift === p.id || liftsGone.some(l => l.id === q.lift))) delete q.lift;
    for (const q of s.parts) if (q.type === 'boost' && q.gen === p.id) delete q.gen;
    for (const q of s.parts) if (q.type === 'boost' && q.claw === p.id) delete q.claw;
    for (const q of s.parts) if (q.type === 'button' && q.host === p.id) delete q.host;
    for (const q of s.parts) if (q.type === 'monitor' && q.link === p.id) q.link = null;
    for (const q of s.parts) if (q.type === 'monitor' && q.det === p.id) delete q.det;
    for (const q of s.parts) if (q.type === 'filt' && q.box === p.id) delete q.box;
    for (const q of s.parts) if (q.type === 'text' && q.mon === p.id) attachText(q, null);
    if (p.type === 'portal' || p.type === 'catapult') { const m = s.parts.find(q => q.id === p.pair); if (m) { S.ghosts.push({ cells: partCells(m, performance.now(), null), t0: performance.now(), dur: 420, seed: hashStr(m.id) }); s.parts = s.parts.filter(q => q !== m); } }
    s.parts = s.parts.filter(q => q !== p);
    if (s.activeOutlet === p.id) { const o = s.parts.find(q => q.type === 'outlet'); s.activeOutlet = o ? o.id : null; }
    S.sel = null; store.dirty(); fire('part:delete', { p });
  }
  function connect(a, b) {
    const s = st();
    if (!a || !b || a.id === b.id) return false;
    if (s.parts.some(p => p.type === 'belt' && ((p.a === a.id && p.b === b.id) || (p.a === b.id && p.b === a.id)))) { say('已經連著了', 'warn'); return false; }
    if (sim.beltsOf(s, a.id).length >= 2 || sim.beltsOf(s, b.id).length >= 2) { say('一個轉軸最多接兩條', 'warn'); return false; }
    const p = { id: store.nextPartId('belt'), type: 'belt', a: a.id, b: b.id };
    s.parts.push(p); S.born[p.id] = performance.now(); store.dirty(); fire('belt:connect', { p });
    say(`${pname(a)} — ${pname(b)}`);
    return true;
  }
  function rotatePortal(p) {
    p.dir = (p.dir + 1) % 4; S.born[p.id] = performance.now(); store.dirty(); fire('portal:rotate', { p });
    if (!p.belt) say(`${pname(p)} ${PDIR_T[p.dir]}`);
  }
  // 派發點、充電座的出口：往下 → 往左 → 往右 → 往下（順時針，跳過朝上）
  const OUT_T = { down: '往下 ↓', left: '往左 ←', right: '往右 →' };
  function rotateOut(p) {
    p.out = { down: 'left', left: 'right', right: 'down' }[p.out || 'down'];
    clampPart(p); S.born[p.id] = performance.now(); store.dirty();
    fire('portal:rotate', { p }); say(`${pname(p)} 出口${OUT_T[p.out]}`);
  }
  function setDir(m, d) { m.dir = d; store.dirty(); fire('motor:dir', { p: m, dir: d }); say(`${pname(m)} ${DIR[d]}${sim.partAt(st(), 'axle', m.x, m.y - 1) ? '' : '（沒貼在轉軸下）'}`); }
  // 點到的是不是充電座上的某顆電池
  function slotBatteryAt(c) {
    for (const ch of chargers()) for (let i = 0; i < SLOTS; i++) {
      const sl = ch.slots[i]; if (!sl) continue;
      if (Math.abs(c.x - slotX(ch, i) - 0.5) < 1.4 && c.y >= ch.y + 0.5 && c.y <= ch.y + CH_H) return { c: ch, i, t: store.task(sl.task) };
    }
    return null;
  }
  function linkClock(p, t) {
    p.link = t.id; p.state = 'idle'; p.endAt = null; p.remain = p.dur;
    S.born[p.id] = performance.now(); store.dirty(); fire('clock:link', { p, task: t });
    say(`${pname(p)} 同步 ${t.title}`);
  }
  function clockDone(p) {
    p.state = 'done'; p.endAt = null; store.dirty();
    S.born[p.id] = performance.now(); fire('clock:alarm', { p });
    say(`${pname(p)} 時間到`, 'warn');
    const cx = p.x + CLK_W / 2, cy = p.y + CLK_H / 2;
    [0, 700, 1400].forEach(d => setTimeout(() => ripple(cx, cy, 'alarm'), d));
  }
  function clockAct(p, a) {
    if (a === 'cunlink') { fire('clock:unlink', { p }); p.link = null; p.state = 'idle'; p.remain = p.dur; S.born[p.id] = performance.now(); say(`${pname(p)} 取消連接，變回倒數`); }
    else if (a.startsWith('cdur')) { p.dur = +a.slice(4) * 60; if (p.state === 'run') p.endAt = Date.now() + p.dur * 1000; else { p.state = 'idle'; p.remain = p.dur; } }
    else if (a === 'crun') { p.endAt = Date.now() + (p.state === 'pause' ? p.remain : p.dur) * 1000; p.state = 'run'; fire('clock:start', { p }); }
    else if (a === 'cpause') { p.remain = Math.max(0, (p.endAt - Date.now()) / 1000); p.state = 'pause'; p.endAt = null; fire('clock:pause', { p }); }
    else if (a === 'creset' || a === 'cack') { p.state = 'idle'; p.endAt = null; p.remain = p.dur; }
    store.dirty();
  }
  // 只記場景（零件、輸送帶、文字）的變化；電池、任務、時鐘的計時不算在內
  const U_SKIP = new Set(['slots', 'link', 'state', 'endAt', 'remain']);
  const uClean = (p, skip) => { const o = {}; for (const k in p) if (k[0] !== '_' && !(skip && U_SKIP.has(k))) o[k] = p[k]; return o; };
  const uSnap = () => ({ full: JSON.stringify(st().parts.map(p => uClean(p))), sig: JSON.stringify(st().parts.map(p => uClean(p, true))) });
  // 復原的通用機制在 js/undo.js（只認快照，不認零件）；這裡告訴它怎麼拍快照、怎麼套回去
  const history = WS.makeUndo({ snap: uSnap, apply: snap => uApply(snap), busy: () => !!(S.drag || S.edit), limit: 80 });
  const tickUndo = history.tick;
  function uApply(snap) {
    const s = st(), now = performance.now(), cur = new Map(s.parts.map(p => [p.id, p]));
    const next = JSON.parse(snap.full), keep = new Set(next.map(p => p.id));
    for (const p of s.parts) if (!keep.has(p.id)) {
      if (p.type === 'charger') { for (let k = 0; k < 9 && p.slots.some(Boolean); k++) unload(p, p.slots.findIndex(Boolean), 'quiet'); if (S.evict && S.evict.c === p.id) S.evict = null; }
      S.ghosts.push({ cells: p.type === 'belt' ? beltCells(p, sim.geo(s, p, null), 0) : partCells(p, now, null), t0: now, dur: 420, seed: hashStr(p.id) });
    }
    s.parts = next.map(q => {
      const o = cur.get(q.id);
      if (o) { for (const k of U_SKIP) if (k in o) q[k] = o[k]; if (JSON.stringify(uClean(o, true)) !== JSON.stringify(uClean(q, true))) S.born[q.id] = now; }
      else {
        if (q.type === 'charger') q.slots = [null, null, null];
        if (q.type === 'clock') { q.link = null; q.state = 'idle'; q.endAt = null; q.remain = q.dur; }
        S.born[q.id] = now;
      }
      return q;
    });
    if (S.sel && S.sel.kind === 'part' && !s.parts.some(p => p.id === S.sel.id)) S.sel = null;
    if (S.link && !s.parts.some(p => p.id === S.link.from)) setLinkMode(false);
    S.inSig = ''; store.dirty();
  }
  function undoScene(redo) {
    if (S.edit || S.drag) return;
    const r = redo ? history.redo() : history.undo();
    if (!r) { say(redo ? '沒有可以重做的' : '場景沒有可以復原的'); return; }
    fire(redo ? 'scene:redo' : 'scene:undo'); say(redo ? `重做（還可以重做 ${r.redo} 步）` : `復原（還可以復原 ${r.undo} 步）`);
  }
  function tickClocks() {
    for (const p of st().parts) if (p.type === 'clock') {
      if (p.link && (!store.task(p.link) || !slotOf(p.link))) {
        const t = store.task(p.link);
        p.link = null; p.state = 'idle'; p.remain = p.dur; S.born[p.id] = performance.now(); store.dirty(); fire('clock:unlink', { p });
        say(`${pname(p)} 取消連接${t ? `（${t.title} 離開充電座）` : ''}`);
      }
      if (!p.link && p.state === 'run' && Date.now() >= p.endAt) clockDone(p);
    }
  }
  // ---------- 升降機 ----------
  function liftSpan(p) { const { T, B } = sim.liftBelts(st(), p, null); return sim.liftSpan(T, B); }
  // 寬度、位置限制在兩條輸送帶重疊、又不壓到轉軸的範圍
  function clampLift(p) {
    const sp = liftSpan(p); if (!sp) return;
    const mx = sp.max - sp.min + 1;
    p.w = clamp(p.w, 3, mx); p.x = clamp(p.x, sp.min, sp.max - p.w + 1);
    const { T } = sim.liftBelts(st(), p, null), y = Math.round(sim.yAt(T, p.x + p.w / 2));
    if (Number.isFinite(y)) p.y = clamp(y, 0, st().grid.rows - 1);
  }
  function setLiftDir(p, d) { p.dir = d === 'down' ? 'down' : 'up'; S.born[p.id] = performance.now(); store.dirty(); fire('ui:toggle', { on: p.dir === 'up' }); say(`${pname(p)} ${p.dir === 'up' ? '往上送 ↑' : '往下送 ↓'}`); }
  // 升降機不用拖：點一下工具列的按鈕，再點上端、下端的輸送帶。再點一次按鈕＝取消
  function setLiftPick(v) {
    S.liftPick = v;
    const btn = document.querySelector('.tool[data-type="lift"]'); if (btn) btn.classList.toggle('on', !!v);
  }
  function startLiftPick() {
    if (S.liftPick) { setLiftPick(null); say('取消放升降機'); return; }
    setLiftPick({ top: null }); S.sel = null; fire('ui:menu');
    say('升降機：點「上端」的輸送帶（Esc 取消）', 'help');
  }
  function liftPickBelt(b) {
    const L = S.liftPick, s = st();
    if (!L.top) { L.top = b.id; fire('ui:click'); say('再點「下端」的輸送帶（Esc 取消）', 'help'); return; }
    if (b.id === L.top) { say('要點另一條輸送帶', 'warn'); return; }
    let top = L.top, bot = b.id;
    const T = sim.geo(s, sim.byId(s, top), null), B = sim.geo(s, b, null), sp = sim.liftSpan(T, B);
    if (!sp) { say('兩條輸送帶上下沒有重疊的地方（扣掉轉軸至少要 3 格）', 'warn'); return; }
    const mid = (sp.min + sp.max + 1) / 2, yt = sim.yAt(T, mid), yb = sim.yAt(B, mid);
    if (Math.abs(yb - yt) < 2) { say('兩條輸送帶要上下分開至少兩格', 'warn'); return; }
    if (yt > yb) [top, bot] = [bot, top];   // 點反了就自動對調
    // 放在重疊範圍的正中間
    const p = { type: 'lift', x: Math.round(mid - 2.5), y: 0, w: 5, top, bot, dir: 'up' };
    clampLift(p); p.id = store.nextPartId('lift'); s.parts.push(p);
    S.born[p.id] = performance.now(); S.sel = { kind: 'part', id: p.id }; setLiftPick(null); store.dirty();
    fire('part:new', { type: 'lift' }); say(`${pname(p)}：往上送。可以左右拖、拖兩邊調寬度、換方向（R）`);
  }
  // 箱子放出最早放進去的那一個（先進先出）
  function boxRelease(p) {
    const s = st(), f = boxFilter(p), all = s.items.filter(i => i.box === p.id).sort((a, b) => a.bt - b.bt);
    // 有篩選器：跳過「不輸出」的，第一個有出口的東西出去
    let it = null, R = null;
    for (const i of all) { if (!f) { it = i; break; } const r = filtRoute(f, i); if (r) { it = i; R = r; break; } }
    if (!it) return false;
    const o = sim.boxOutlet(s, p), E = sim.boxExit(s, R && !o ? { ...p, out: R.d } : p, it.kind === 'battery'), now = performance.now();
    if (f && R) { S.filtFx[f.id] = now; S.filtHit = R.ok ? f.id : null; fire('filt:pass', { p: f, it, ok: R.ok }); }
    delete it.box; delete it.bt;
    Object.assign(it, { x: E.x, y: E.y, vx: E.vx, vy: 0, belt: null, s: null, ejected: null, _tp: 0.2 });
    S.born[it.id] = now; S.boxFx[p.id + 'o'] = now; if (o) S.pulse = { id: o.id, t: now };
    store.dirty(); fire('box:out', { it, p });
    return true;
  }
  function tickBoxes(now) {
    // 疊在派發點上的箱子：有東西就自動一個一個放出去
    const s = st();
    for (const p of s.parts) if (p.type === 'box' && (p._drain || boxOpen(p)) && now - (p._dt || 0) > 380) { p._dt = now; if (!boxRelease(p)) p._drain = false; }
  }
  function tickLifts() {
    syncAttached();
    for (const b of st().parts) if (b.type === 'button' && b.host) { const h = sim.byId(st(), b.host), P = h && btnSlot(h); if (P && (P.x !== b.x || P.y !== b.y)) { b.x = P.x; b.y = P.y; store.dirty(); } }
    for (const b of st().parts) if (b.type === 'boost' && b.gen) { const g = sim.byId(st(), b.gen), P = g && genBoostPos(g); if (P && (P.x !== b.x || P.y !== b.y)) { b.x = P.x; b.y = P.y; store.dirty(); } }
    for (const b of st().parts) if (b.type === 'boost' && b.claw) { const c = sim.byId(st(), b.claw); if (!c || !c.rail) { delete b.claw; continue; } const P = clawBoostPos(c); if (P.x !== b.x || P.y !== b.y) { b.x = P.x; b.y = P.y; } }
    for (const b of st().parts) if (b.type === 'boost' && b.lift) { const e = sim.byId(st(), b.lift), P = e && liftBoostPos(e); if (P && (P.x !== b.x || P.y !== b.y)) { b.x = P.x; b.y = P.y; store.dirty(); } }
    for (const p of st().parts) if (p.type === 'lift') { const ox = p.x, ow = p.w, oy = p.y; clampLift(p); if (p.x !== ox || p.w !== ow || p.y !== oy) store.dirty(); }
  }
  function setLinkMode(v, from) { S.linkMode = v; S.link = v && from ? { from } : null; S.inSig = ''; }

  /* ---------- 框選、整組移動、複製貼上 ---------- */
  // 零件佔的格子範圍（框選、整組移動不超出場景用）
  function partRect(p) {
    const s = st();
    if (p.type === 'belt') return null;
    if (p.type === 'lift') { const { T, B } = sim.liftBelts(s, p, null), mx = p.x + p.w / 2; return { x0: p.x, x1: p.x + p.w - 1, y0: T ? Math.floor(sim.yAt(T, mx) ?? p.y) : p.y, y1: B ? Math.floor(sim.yAt(B, mx) ?? p.y) : p.y }; }
    if (p.type === 'box') { const G = sim.boxGeo(p, sim.boxCount(s, p)); return { x0: G.left, x1: G.right, y0: G.top, y1: G.bottom }; }
    if (p.type === 'gen') { const b = bbox(p); return { x0: b.x0, x1: b.x1, y0: p.y, y1: p.y + 2 }; }
    if (p.type === 'rocket') return { x0: p.x, x1: p.x + RK_W - 1, y0: p.y - 1, y1: p.y + 1 };
    if (p.type === 'fx') return { x0: p.x, x1: p.x + FX_W - 1, y0: p.y, y1: p.y + 1 };
    if (p.type === 'monitor') return { x0: p.x, x1: p.x + MON_W - 1, y0: p.y, y1: p.y + 2 };
    if (p.type === 'det') { const n = detLen(p); return p.rot ? { x0: p.x, x1: p.x, y0: p.y, y1: p.y + n - 1 } : { x0: p.x, x1: p.x + n - 1, y0: p.y, y1: p.y }; }
    if (p.type === 'stand') return { x0: p.x, x1: p.x + STAND_W - 1, y0: p.y, y1: standFoot(p) };
    if (p.type === 'filt') return { x0: p.x, x1: p.x + FILT_W - 1, y0: p.y, y1: p.y };
    if (p.type === 'rail') return { x0: p.x, x1: p.x + p.w - 1, y0: p.y, y1: p.y };
    if (p.type === 'pad') return { x0: p.x, x1: p.x + PAD_W - 1, y0: p.y, y1: p.y };
    if (p.type === 'beacon') return { x0: p.x + 1, x1: p.x + BC_W - 2, y0: p.y + 1, y1: p.y + BC_H - 1 };
    if (p.type === 'comb') return { x0: p.x, x1: p.x + CB_W - 1, y0: p.y, y1: p.y + CB_H - 1 };
    if (p.type === 'frame') return { x0: p.x, x1: p.x + FR_W - 1, y0: p.y, y1: p.y + FR_H - 1 };
    if (p.type === 'claw') return { x0: clawX(p), x1: clawX(p) + CLAW_W - 1, y0: p.y, y1: p.y + 1 + clawL(p) };
    if (p.type === 'charger') return { x0: p.x, x1: p.x + CH_W - 1, y0: p.y, y1: p.y + CH_H };
    if (p.type === 'clock') return { x0: p.x, x1: p.x + CLK_W - 1, y0: p.y, y1: p.y + CLK_H - 1 };
    if (p.type === 'text') { const z = textSize(p), f = p.frame ? 1 : 0; return { x0: p.x - 2 * f, x1: p.x + z.w - 1 + 2 * f, y0: p.y - f, y1: p.y + z.h - 1 + f }; }
    if (p.type === 'outlet') { const b = bbox(p); return { x0: b.x0, x1: b.x1, y0: p.y, y1: p.y + 1 }; }
    if (p.type === 'catapult') { const b = bbox(p), C = sim.portalCenter(s, p, null), cy = Math.floor(C.y); return { x0: b.x0, x1: b.x1, y0: p.role === 'L' && C.G ? cy - 2 : cy - 1, y1: p.role === 'L' && !C.G ? cy + 2 : cy }; }
    if (p.type === 'portal') { const b = bbox(p); return { x0: b.x0, x1: b.x1, y0: b.y - 1, y1: b.y + 1 }; }
    const b = bbox(p); return { x0: b.x0, x1: b.x1, y0: b.y, y1: b.y };
  }
  function boxSelect(a, b) {
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    const ids = st().parts.filter(p => { const r = partRect(p); return r && r.x1 + 1 > x0 && r.x0 < x1 && r.y1 + 1 > y0 && r.y0 < y1; }).map(p => p.id);
    S.sel = null; S.multi = null;
    if (ids.length === 1) S.sel = { kind: 'part', id: ids[0] };
    else if (ids.length) { S.multi = new Set(ids); fire('ui:menu'); say(`選了 ${ids.length} 個零件：拖其中一個整組移動，Ctrl+C 複製、Delete 刪除`); }
  }
  // 整組要一起動的零件：框到的、轉軸底下的馬達、馬達底下的加速模塊、派發點上的箱子
  function groupMembers() {
    const s = st(), set = new Set();
    for (const id of S.multi) { const p = sim.byId(s, id); if (!p || p.type === 'belt') continue; set.add(p); for (const a of attachments(p)) set.add(a.q); }
    for (const a of [...set]) for (const b of attachments(a)) set.add(b.q);
    return [...set].filter(p => !(p.type === 'boost' && p.lift) && !((p.type === 'portal' || p.type === 'catapult') && p.belt));
  }
  function groupDrag(c, p) {
    const mem = groupMembers(), s = st(), ax = new Set(mem.filter(q => q.type === 'axle').map(q => q.id));
    // 升降機：兩條輸送帶都跟著動才一起移動，不然留在原地
    const beltIn = id => { const b = sim.byId(s, id); return b && ax.has(b.a) && ax.has(b.b); };
    const moved = mem.filter(q => q.type !== 'lift' || (beltIn(q.top) && beltIn(q.bot)));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of moved) { const r = partRect(q); if (!r) continue; x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); y0 = Math.min(y0, r.y0); y1 = Math.max(y1, r.y1); }
    return { kind: 'group', p, c0: c, moved: false, mem: moved.map(q => ({ q, ox: q.x, oy: q.y })), R: { x0, x1, y0, y1 } };
  }
  function moveGroup(d, c) {
    const g = st().grid;
    const dx = clamp(Math.round(c.x - d.c0.x), -d.R.x0, g.cols - 1 - d.R.x1), dy = clamp(Math.round(c.y - d.c0.y), -d.R.y0, g.rows - 5 - d.R.y1);
    for (const m of d.mem) { m.q.x = m.ox + dx; if (m.q.type !== 'lift') m.q.y = m.oy + dy; }
    store.dirty();
  }
  function copyParts() {
    const s = st(), ids = S.multi ? [...S.multi] : S.sel && S.sel.kind === 'part' ? [S.sel.id] : [];
    const set = new Set(ids.map(id => sim.byId(s, id)).filter(p => p && p.type !== 'belt'));
    for (const p of [...set]) { if (p.pair) { const m = sim.byId(s, p.pair); if (m) set.add(m); } for (const a of attachments(p)) set.add(a.q); }
    const has = id => [...set].some(p => p.id === id);
    for (const b of s.parts) if (b.type === 'belt' && has(b.a) && has(b.b)) set.add(b);
    for (const p of [...set]) if (p.type === 'lift' && !(has(p.top) && has(p.bot))) set.delete(p);
    if (!set.size) { say('先選零件再複製', 'warn'); return; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const parts = [...set].map(p => {
      const r = partRect(p); if (r) { x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); y0 = Math.min(y0, r.y0); y1 = Math.max(y1, r.y1); }
      const q = JSON.parse(JSON.stringify(uClean(p)));
      if (q.type === 'charger') q.slots = [null, null, null];
      if (q.type === 'clock') { q.link = null; q.state = 'idle'; q.endAt = null; q.remain = q.dur; }
      if (q.type === 'boost' && q.lift && !has(q.lift)) delete q.lift;
      if (q.type === 'boost' && q.gen && !has(q.gen)) delete q.gen;
      if (q.type === 'boost' && q.claw && !has(q.claw)) delete q.claw;
      if (q.type === 'button' && q.host && !has(q.host)) delete q.host;
      // 貼在沒複製到的輸送帶上：改成憑空放在原本的位置
      if ((q.type === 'portal' || q.type === 'catapult') && q.belt && !has(q.belt)) { const C = sim.portalCenter(s, p, null); q.x = Math.floor(C.x); q.y = Math.floor(C.y); delete q.belt; delete q.f; }
      return q;
    });
    S.clip = { parts, R: { x0, x1, y0, y1 } };
    fire('ui:click'); say(`複製了 ${parts.filter(q => q.type !== 'belt').length} 個零件（Ctrl+V 貼到滑鼠的位置）`);
  }
  function pasteParts() {
    const C = S.clip; if (!C) { say('還沒有複製東西', 'warn'); return; }
    const s = st(), g = s.grid, m = S.mouse && S.mouse.x >= cam().x && S.mouse.y >= cam().y ? S.mouse : { x: C.R.x0 + 3, y: C.R.y0 + 2 };
    const dx = clamp(Math.floor(m.x) - C.R.x0, -C.R.x0, g.cols - 1 - C.R.x1), dy = clamp(Math.floor(m.y) - C.R.y0, -C.R.y0, g.rows - 5 - C.R.y1);
    const map = new Map(), out = [], src = JSON.parse(JSON.stringify(C.parts)), now = performance.now();
    const push = q => { s.parts.push(q); out.push(q); };
    // 成對的（傳送門、彈射器）一起拿新編號
    for (const q of src) if ((q.type === 'portal' && q.color === 'blue') || (q.type === 'catapult' && q.role === 'L')) {
      const mate = src.find(o => o.id === q.pair), pre = q.type === 'portal' ? 'p' : 'j', n = store.nextPartId(q.type).slice(1);
      map.set(q.id, pre + n); if (mate) map.set(mate.id, pre + n + 'o');
      q.id = pre + n; push(q); if (mate) { mate.id = pre + n + 'o'; push(mate); }
    }
    for (const q of src) if (!out.includes(q) && q.type !== 'belt' && q.type !== 'lift') { const old = q.id; q.id = store.nextPartId(q.type); map.set(old, q.id); push(q); }
    for (const q of src) if (q.type === 'belt') { const old = q.id; q.id = store.nextPartId('belt'); map.set(old, q.id); q.a = map.get(q.a); q.b = map.get(q.b); push(q); }
    for (const q of src) if (q.type === 'lift') { const old = q.id; q.id = store.nextPartId('lift'); map.set(old, q.id); q.top = map.get(q.top); q.bot = map.get(q.bot); push(q); }
    for (const q of out) {
      if (q.pair) q.pair = map.get(q.pair) || q.pair;
      if (q.belt) q.belt = map.get(q.belt);
      if (q.lift) q.lift = map.get(q.lift);
      if (q.gen) q.gen = map.get(q.gen);
      if (q.type === 'boost' && q.claw) { q.claw = map.get(q.claw); if (!q.claw) delete q.claw; }
      if (q.type === 'pad' && q.belt) { q.belt = map.get(q.belt); if (!q.belt) delete q.belt; }
      if (q.host) q.host = map.get(q.host);
      if (q.type === 'monitor' && q.link) q.link = map.get(q.link) || q.link;
      if (q.type === 'monitor' && q.det) { q.det = map.get(q.det); if (!q.det) delete q.det; }
      if (q.type === 'filt' && q.box) { q.box = map.get(q.box); if (!q.box) delete q.box; }
      if (q.type === 'filt' && q.claw) { q.claw = map.get(q.claw); if (!q.claw) delete q.claw; }
      if (q.type === 'claw') { if (q.rail) { q.rail = map.get(q.rail); if (!q.rail) delete q.rail; } q._cx = q.x; q._L = 1; q._st = 'idle'; q._it = null; q._rx = null; }
      if (q.type === 'text' && q.mon) { q.mon = map.get(q.mon); if (!q.mon) attachText(q, null); }
      if (q.type === 'outlet') { const used = new Set(s.parts.filter(o => o.type === 'outlet' && o !== q).map(o => o.label)); if (used.has(q.label)) q.label = [...'ABCDEFGHJKLMNPRSTUVXYZ'].find(c => !used.has(c)) || 'Z'; }
      if (q.type !== 'belt' && 'x' in q && !(q.belt && (q.type === 'portal' || q.type === 'catapult'))) { q.x += dx; if (q.type !== 'lift') q.y += dy; }
      S.born[q.id] = now;
    }
    S.sel = null; S.multi = new Set(out.filter(q => q.type !== 'belt').map(q => q.id));
    store.dirty(); fire('part:new', { type: 'paste' }); say(`貼上 ${S.multi.size} 個零件`);
  }
  function deleteMulti() {
    const s = st(), ps = [...S.multi].map(id => sim.byId(s, id)).filter(Boolean);
    S.multi = null;
    for (const p of ps) if (s.parts.includes(p) || st().parts.includes(p)) deletePart(p);
  }

  /* ---------- 指標 ---------- */
  function segDist(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1);
    return Math.hypot(px - x0 - dx * t, py - y0 - dy * t);
  }
  function hitTest(e, c) {
    const s = st(), px = e.clientX, py = e.clientY, gm = geoMap();
    for (let n = s.items.length - 1; n >= 0; n--) {
      const it = s.items[n]; if (it.wait > 0 || it.box || it.beacon || it.comb) continue;
      if (it.kind === 'cube') { const B = sim.body(it, gm.m); if (px >= sx(B.x0) && px <= sx(B.x1) && py >= sy(B.y0) && py <= sy(B.y1)) return { kind: 'item', it }; continue; }
      const G = itemGeo(it, gm.m);
      if (it.kind === 'battery') { if (segDist(px, py, G.ax, G.ay, G.ax + G.nx * 13 * S.cw, G.ay + G.ny * 13 * S.cw) < S.chh * 0.7) return { kind: 'item', it }; }
      else if (it.kind === 'rock') { const half = 2.6 * S.cw, cx = G.ax + G.nx * 0.5 * S.chh, cy = G.ay + G.ny * 0.5 * S.chh; if (segDist(px, py, cx - G.tx * half, cy - G.ty * half, cx + G.tx * half, cy + G.ty * half) < S.chh * 0.7) return { kind: 'item', it }; }
      else { const half = (S.hover === it.id ? cells(capsuleText(it)).reduce((a, q) => a + q.w, 0) : 6) * S.cw / 2; if (segDist(px, py, G.cx - G.tx * half, G.cy - G.ty * half, G.cx + G.tx * half, G.cy + G.ty * half) < S.chh * 0.7) return { kind: 'item', it }; }
    }
    const ix = Math.floor(c.x), iy = Math.floor(c.y), P = s.parts;
    for (const q of P) if (q.type === 'button' && iy === q.y && ix >= q.x - 1 && ix <= q.x + 1) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'rocket' && ix >= q.x && ix < q.x + RK_W && iy >= q.y - 1 && iy <= q.y + 1) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'fx' && ix >= q.x && ix < q.x + FX_W && iy >= q.y && iy <= q.y + 1) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'monitor' && ix >= q.x && ix < q.x + MON_W && iy >= q.y && iy <= q.y + 2) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'filt' && iy === q.y && ix >= q.x - 1 && ix <= q.x + FILT_W) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'claw') { const r = partRect(q); if (ix >= r.x0 && ix <= r.x1 && iy >= r.y0 && iy <= r.y1) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'rail' && railHit(q, c)) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'comb' || q.type === 'frame') { const r = partRect(q); if (ix >= r.x0 && ix <= r.x1 && iy >= r.y0 && iy <= r.y1) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'beacon') { const r = partRect(q); if (ix >= r.x0 && ix <= r.x1 && iy >= r.y0 && iy <= r.y1) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'pad' && iy === q.y && ix >= q.x && ix < q.x + PAD_W) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'stand') { const r = partRect(q); if (ix >= r.x0 && ix <= r.x1 && iy >= r.y0 && iy <= r.y1) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'det') { const r = partRect(q); if (ix >= r.x0 && ix <= r.x1 && iy >= r.y0 && iy <= r.y1) return { kind: 'part', p: q }; }
    for (const m of P) if (m.type === 'motor' && iy === m.y && ix >= m.x - 1 && ix <= m.x + 1) return { kind: 'part', p: m };
    for (const q of P) if (q.type === 'boost') { const b = bbox(q); if (iy === q.y && ix >= b.x0 && ix <= b.x1) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'catapult') { const C = sim.portalCenter(s, q, gm.m), top = q.role === 'L' ? (C.G ? 2.6 : 0.6) : 1.7, bot = q.role === 'L' ? (C.G ? 0.6 : 2.6) : 0.8; if (Math.abs(c.x - C.x) < 1.8 && c.y > C.y - top && c.y < C.y + bot) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'gen' && ix >= q.x - (q.out === 'left' ? 1 : 0) && ix <= q.x + GEN_W - 1 + (q.out === 'right' ? 1 : 0) && iy >= q.y && iy <= q.y + 2) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'box') { const G = sim.boxGeo(q, sim.boxCount(s, q)); if (ix >= G.left && ix <= G.right && iy >= G.top && iy <= G.bottom) return { kind: 'part', p: q }; }
    for (const a of P) if (a.type === 'axle' && Math.abs(c.x - a.x - 0.5) < 0.9 && Math.abs(c.y - a.y - 0.5) < 0.7) return { kind: 'part', p: a };
    for (const o of P) if (o.type === 'outlet' && ix >= o.x && ix <= o.x + 4 && iy >= o.y && iy <= o.y + 1) return { kind: 'part', p: o };
    for (const q of P) if (q.type === 'portal') { const C = sim.portalCenter(s, q, gm.m), w = q.dir % 2 ? 2.6 : 1.6; if (Math.abs(c.x - C.x) < w && Math.abs(c.y - C.y) < 1.6) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'lift' && ix >= q.x && ix < q.x + q.w) { const { T, B } = sim.liftBelts(s, q, gm.m); if (T && B && c.y > sim.yAt(T, c.x) + 0.6 && c.y < sim.yAt(B, c.x) - 0.6) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'text' && !(S.edit && S.edit.id === q.id)) { const z = textSize(q); if (ix >= q.x && ix < q.x + z.w && iy >= q.y && iy < q.y + z.h) return { kind: 'part', p: q }; }
    for (const q of P) if (q.type === 'clock' && ix >= q.x && ix < q.x + CLK_W && iy >= q.y && iy < q.y + CLK_H) return { kind: 'part', p: q };
    for (const q of P) if (q.type === 'charger' && ix >= q.x && ix < q.x + CH_W && iy >= q.y && iy <= q.y + CH_H) return { kind: 'part', p: q };
    for (const b of P) if (b.type === 'belt') { const G = gm.m.get(b.id); if (G && segDist(px, py, sx(G.x0), sy(G.y0), sx(G.x1), sy(G.y1)) < S.chh * 0.45) return { kind: 'part', p: b }; }
    return null;
  }
  // 升降機左右兩邊的軌道：拖它就是調寬度
  function liftEdge(p, c) {
    if (p.type !== 'lift') return null;
    if (Math.abs(c.x - (p.x + 0.5)) < 0.9) return 'l';
    if (Math.abs(c.x - (p.x + p.w - 0.5)) < 0.9) return 'r';
    return null;
  }
  function hover(e, c) {
    const h = hitTest(e, c), id = h ? (h.kind === 'item' ? h.it.id : h.p.id) : null;
    if (id !== S.hover) { S.hover = id; S.hoverT0 = performance.now(); S.hx = c.x - 0.5; S.hy = c.y - 0.5; }
    stage.style.cursor = S.link || S.linkMode || S.aim || S.clawPick ? 'crosshair' : aimHandleAt(c) ? 'move' : clawMarkAt(c) ? 'ew-resize' : h && h.kind === 'part' && liftEdge(h.p, c) ? 'ew-resize' : h && h.kind === 'part' && detEdge(h.p, c) ? (h.p.rot ? 'ns-resize' : 'ew-resize') : h && h.kind === 'part' && standEdge(h.p, c) ? 'ns-resize' : h && h.kind === 'part' && railEdge(h.p, c) ? 'ew-resize' : h ? 'grab' : 'default';
  }
  function attachments(p) {
    const s = st(), out = [];
    const under = m => s.parts.find(q => q.type === 'boost' && !q.lift && !q.gen && !q.claw && q.x === m.x && q.y === m.y + 1);
    if (p.type === 'gen') { const b = genBoost(p); if (b) out.push({ q: b, ox: b.x, oy: b.y }); }
    if (p.type === 'rocket' || p.type === 'fx' || p.type === 'gen') { const b = btnIn(p); if (b) out.push({ q: b, ox: b.x, oy: b.y }); }
    if (p.type === 'monitor') for (const t of progOf(p)) out.push({ q: t, ox: t.x, oy: t.y });
    if (p.type === 'det') { const m = detMon(p); if (m) { out.push({ q: m, ox: m.x, oy: m.y }); for (const t of progOf(m)) out.push({ q: t, ox: t.x, oy: t.y }); } }
    if (p.type === 'axle') { const m = sim.partAt(s, 'motor', p.x, p.y + 1); if (m) { out.push({ q: m, ox: m.x, oy: m.y }); const b = under(m); if (b) out.push({ q: b, ox: b.x, oy: b.y }); } }
    if (p.type === 'motor') { const b = under(p); if (b) out.push({ q: b, ox: b.x, oy: b.y }); }
    if (p.type === 'outlet') for (const b of s.parts) if (b.type === 'box' && sim.boxOutlet(s, b) === p) { out.push({ q: b, ox: b.x, oy: b.y }); const f = boxFilter(b); if (f) out.push({ q: f, ox: f.x, oy: f.y }); }
    if (p.type === 'box') { const f = boxFilter(p); if (f) out.push({ q: f, ox: f.x, oy: f.y }); }
    return out;
  }
  stage.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  stage.addEventListener('pointerdown', e => {
    updateOrigin();
    const c = toCell(e);
    try { stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    if (e.button === 1) { e.preventDefault(); S.drag = { kind: 'pan', x0: e.clientX, y0: e.clientY, cx: cam().x, cy: cam().y, moved: true }; stage.style.cursor = 'grabbing'; return; }
    if (e.button !== 0) return;
    stage.focus({ preventScroll: true });
    const h = hitTest(e, c);
    if (S.liftPick) { if (h && h.kind === 'part' && h.p.type === 'belt') liftPickBelt(h.p); else say('要點輸送帶（Esc 取消）', 'warn'); S.drag = null; return; }
    if (S.aim) { const rp = sim.byId(st(), S.aim.id); S.aim = null; if (rp) setAim(rp, c); S.drag = null; return; }
    { const rp = aimHandleAt(c); if (rp) { S.drag = { kind: 'aim', p: rp, c0: c, moved: false }; return; } }
    { const mk = clawMarkAt(c); if (mk) { S.drag = { kind: 'clawmk', p: mk.p, which: mk.which, c0: c, moved: false }; return; } }
    // 拖整組：按在已框選的零件上
    if (S.multi && h && h.kind === 'part' && S.multi.has(h.p.id)) { S.drag = groupDrag(c, h.p); return; }
    S.multi = null;
    const linking = e.shiftKey || S.linkMode;
    if (S.clawPick) {
      const p = sim.byId(st(), S.clawPick.id), R = p && railOf(p), w = S.clawPick.which; S.clawPick = null; S.drag = null;
      if (p && R) { if (!setClawMark(p, w, c.x) && Math.abs(Math.round(c.x - 1.5) - p[w === 'a' ? 'b' : 'a']) < 2) { say('夾和放不能在同一個位置', 'warn'); S.sel = { kind: 'part', id: p.id }; return; } fire('ui:toggle', { on: true }); say(`${pname(p)}：${w === 'a' ? '在這裡夾' : '在這裡放'}`); S.sel = { kind: 'part', id: p.id }; }
      return;
    }
    const mFrom = S.linkMode && S.link && sim.byId(st(), S.link.from);
    if (mFrom && mFrom.type === 'monitor' && !e.shiftKey) {
      const tgt = h && h.kind === 'part' && WHEN[h.p.type] ? h.p : (slotBatteryAt(c) || {}).c;
      if (tgt) { bindMonitor(mFrom, tgt); setLinkMode(false); S.drag = null; return; }
      if (h && !(h.kind === 'part' && h.p === mFrom)) { say('要點充電座、箱子、時鐘、篩選器、派發點、展示架、夾子、夾取平臺、成就燈塔、電池組合器或脈波框架（Esc 取消）', 'warn'); S.drag = null; return; }
    }
    if (linking && h && h.kind === 'part' && h.p.type === 'axle') {
      if (S.link && (sim.byId(st(), S.link.from) || {}).type !== 'axle') S.link = null;   // 從時鐘拉出來的線不能接轉軸
      if (S.link && S.link.from !== h.p.id) {
        const ok = connect(sim.byId(st(), S.link.from), h.p);
        if (ok && S.linkMode && !e.shiftKey) { setLinkMode(false); S.drag = null; return; }
      }
      S.link = { from: h.p.id };
      S.drag = { kind: 'link', from: h.p.id, moved: false, c0: c };
      return;
    }
    if (linking && h && h.kind === 'part' && h.p.type === 'clock') { S.link = { from: h.p.id }; S.linkMode = true; S.drag = { kind: 'link', from: h.p.id, moved: false, c0: c }; S.inSig = ''; return; }
    const from = S.link && sim.byId(st(), S.link.from);
    if (from && from.type === 'clock') {
      const sb = slotBatteryAt(c);
      if (sb && sb.t) { linkClock(from, sb.t); setLinkMode(false); S.drag = null; return; }
    }
    // 左鍵點空白只是取消選取；拖地圖只用滑鼠中鍵（按住滾輪）
    // 左鍵在空白處拖曳＝框選
    if (!h) { S.drag = { kind: 'box', c0: c, c1: c, moved: false }; return; }
    if (h.kind === 'item') { S.drag = { kind: 'item', it: h.it, offX: c.x - h.it.x, offY: c.y - h.it.y, c0: c, moved: false, hist: [] }; return; }
    const edge = liftEdge(h.p, c);
    if (edge) { S.drag = { kind: 'liftw', p: h.p, side: edge, ox: h.p.x, ow: h.p.w, c0: c, moved: false }; return; }
    const dEdge = detEdge(h.p, c);
    { const re = railEdge(h.p, c); if (re) { S.drag = { kind: 'railw', p: h.p, side: re, x0: h.p.x, w0: h.p.w, c0: c, moved: false }; return; } }
    if (standEdge(h.p, c)) { S.drag = { kind: 'standh', p: h.p, f: standFoot(h.p), c0: c, moved: false }; return; }
    if (dEdge) { S.drag = { kind: 'detw', p: h.p, side: dEdge, ox: h.p.x, oy: h.p.y, on: detLen(h.p), c0: c, moved: false }; return; }
    S.drag = { kind: 'part', det0: h.p.det, mon0: h.p.mon, p: h.p, offX: c.x - (h.p.x ?? 0), offY: c.y - (h.p.y ?? 0), ox: h.p.x, oy: h.p.y, attach: attachments(h.p), c0: c, moved: false };
  });
  stage.addEventListener('pointermove', e => {
    updateOrigin();
    const c = toCell(e), d = S.drag;
    S.mouse = c;
    if (!d) { hover(e, c); return; }
    if (d.kind === 'pan') {
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
      d.moved = true; stage.style.cursor = 'grabbing';
      cam().x = d.cx - (e.clientX - d.x0) / S.cw; cam().y = d.cy - (e.clientY - d.y0) / S.chh;
      clampCam(); store.dirty(); return;
    }
    if (d.kind === 'none') return;
    if (!d.moved && Math.hypot(c.x - d.c0.x, (c.y - d.c0.y) * 1.6) < 0.6) return;
    if (!d.moved) {
      d.moved = true; stage.style.cursor = d.kind === 'link' ? 'crosshair' : d.kind === 'liftw' ? 'ew-resize' : d.kind === 'detw' ? (d.p.rot ? 'ns-resize' : 'ew-resize') : d.kind === 'standh' ? 'ns-resize' : d.kind === 'railw' || d.kind === 'clawmk' ? 'ew-resize' : 'grabbing';
      if (d.kind === 'item') { if (S.hover !== d.it.id) { S.hover = d.it.id; S.hoverT0 = performance.now(); } } else S.hover = null;
      if (d.kind === 'item' || (d.kind === 'part' && d.p.type !== 'belt')) fire(d.kind + ':pick');
    }
    const g = st().grid;
    if (d.kind === 'box') { d.c1 = c; return; }
    if (d.kind === 'aim') { setAim(d.p, c, true); return; }
    if (d.kind === 'group') { moveGroup(d, c); return; }
    if (d.kind === 'item') {
      const it = d.it; it._held = true; it.belt = null; it.s = null; it.vx = it.vy = 0; delete it.stand; delete it.frame; if (it.claw) { const cl = sim.byId(st(), it.claw); if (cl) cl._it = null; delete it.claw; }
      it.x = clamp(c.x - d.offX, 0, g.cols); it.y = clamp(c.y - d.offY, 0, g.rows - 3);
      d.hist.push({ t: performance.now(), x: it.x, y: it.y }); if (d.hist.length > 6) d.hist.shift();
    } else if (d.kind === 'liftw') {
      // 拖邊緣：另一邊不動，至少 3 格，不超出可用範圍
      const p = d.p, sp = liftSpan(p); if (!sp) return;
      const cx = Math.round(c.x - 0.5), R = d.ox + d.ow - 1;
      if (d.side === 'l') { const nx = clamp(cx, sp.min, R - 2); p.x = nx; p.w = R - nx + 1; }
      else { const nr = clamp(cx, d.ox + 2, sp.max); p.x = d.ox; p.w = nr - d.ox + 1; }
      clampLift(p); store.dirty();
    } else if (d.kind === 'clawmk') {
      setClawMark(d.p, d.which, c.x);
    } else if (d.kind === 'railw') {
      const p = d.p, x = Math.round(c.x - 0.5), cols = st().grid.cols;
      if (d.side === 'r') p.w = clamp(x - p.x + 1, RAIL_MIN, Math.min(RAIL_MAX, cols - p.x));
      else { const r = d.x0 + d.w0 - 1, nx = clamp(x, Math.max(0, r - RAIL_MAX + 1), r - RAIL_MIN + 1); p.x = nx; p.w = r - nx + 1; }
      store.dirty();
    } else if (d.kind === 'standh') {
      const p = d.p, y = Math.round(c.y - 0.5); p.h = clamp(d.f - y - 1, 0, STAND_HMAX); p.y = d.f - p.h - 1; clampPart(p); store.dirty();
    } else if (d.kind === 'detw') {
      // 拖一端：另一端不動
      const p = d.p, v = p.rot ? Math.round(c.y - 0.5) : Math.round(c.x - 0.5), o = p.rot ? d.oy : d.ox, end = o + d.on - 1;
      if (d.side === 'b') { p.w = clamp(v - o + 1, DET_MIN, DET_MAX); if (p.rot) p.y = d.oy; else p.x = d.ox; }
      else { const a = clamp(v, end - DET_MAX + 1, end - DET_MIN + 1); p.w = end - a + 1; if (p.rot) p.y = a; else p.x = a; }
      clampPart(p); syncAttached(); store.dirty();
    } else if (d.kind === 'part' && d.p.type === 'lift') {
      d.p.x = Math.round(c.x - d.offX); clampLift(d.p); store.dirty();
    } else if (d.kind === 'part' && d.p.type !== 'belt') {
      const p = d.p;
      p.x = Math.round(c.x - d.offX); p.y = Math.round(c.y - d.offY);
      clampPart(p);
      snapAfterMove(p);
      for (const a of d.attach) { a.q.x = a.ox + p.x - d.ox; a.q.y = a.oy + p.y - d.oy; }
      store.dirty();
    }
  });

  // 放下之後：接上檢測機／變成程式時說一聲；監測器放到文字旁邊也把文字接上
  function dropHints(p, det0, mon0) {
    if (p.type === 'monitor') {
      let n = 0; for (const t of st().parts) if (t.type === 'text' && !t.mon && textMonitor(t) === p) { attachText(t, p); n++; }
      if (p.det && p.det !== det0) say(`${pname(p)} 接上${pname(sim.byId(st(), p.det))}：有東西通過就送訊號${progOf(p).length ? '（照旁邊的程式）' : ''}`);
      else if (n) say(`旁邊的文字變成${pname(p)}的程式`);
    }
    if (p.type === 'text' && p.mon && p.mon !== mon0) { const P = parseProg(p.text).filter(r => r.kind === 'rule').length; say(`文字接上${pname(sim.byId(st(), p.mon))}，變成它的程式${P ? `（${P} 條規則）` : '：在選取後的面板點「程式寫法」看怎麼寫'}`); }
    if (p.type === 'det' && !detMon(p)) say('通量偵測模塊：把監測器拖到它上面接起來，東西穿過去就會送訊號');
  }
  function pointerUp(e) {
    const d = S.drag; S.drag = null; stage.style.cursor = 'default';
    if (!d) return;
    if (d.kind === 'none' || (d.kind === 'box' && !d.moved)) { S.sel = null; S.multi = null; if (!e.shiftKey) setLinkMode(false); return; }
    if (d.kind === 'box') { boxSelect(d.c0, d.c1); return; }
    if (d.kind === 'aim') { if (d.moved) setAim(d.p, toCell(e)); return; }
    if (d.kind === 'group') { if (d.moved) fire('part:drop', { p: d.p }); else { S.multi = null; S.sel = { kind: 'part', id: d.p.id }; } return; }
    if (d.kind === 'pan') return;
    if (d.kind === 'link') {
      if (d.moved) {
        updateOrigin();
        const h = hitTest(e, toCell(e));
        const fp = sim.byId(st(), d.from);
        if (fp && fp.type === 'clock') { const sb = slotBatteryAt(toCell(e)); if (sb && sb.t) { linkClock(fp, sb.t); setLinkMode(false); } }
        else if (h && h.kind === 'part' && h.p.type === 'axle' && h.p.id !== d.from) { connect(sim.byId(st(), d.from), h.p); S.link = { from: h.p.id }; }
      }
      return;
    }
    if (d.kind === 'item') {
      const it = d.it;
      if (d.moved) {
        it._held = false; fire('item:drop', { it });
        const h = d.hist, a = h[0], b = h[h.length - 1], dt = b && a ? (b.t - a.t) / 1000 : 0;
        if (dt > 0.01) { it.vx = clamp((b.x - a.x) / dt, -15, 15); it.vy = clamp((b.y - a.y) / dt, -10, 10); }
        store.dirty();
      } else S.sel = S.sel && S.sel.id === it.id ? null : { kind: 'item', id: it.id };
      return;
    }
    const p = d.p;
    // 按鈕：點一下就是按下去；拖完不選取（刪除用右鍵）
    if (p.type === 'button') { if (d.moved) { S.sel = null; fire('part:drop', { p }); snapCheck(p); } else pressButton(p); return; }
    if (d.kind === 'detw') { S.sel = { kind: 'part', id: p.id }; if (d.moved) say(`${pname(p)} 長 ${detLen(p)}`); return; }
    if (d.kind === 'standh') { S.sel = { kind: 'part', id: p.id }; if (d.moved) say(`${pname(p)} 高 ${standH(p)}`); return; }
    if (d.kind === 'clawmk') { S.sel = { kind: 'part', id: p.id }; if (d.moved) say(`${pname(p)}：${d.which === 'a' ? '夾的位置' : '放的位置'}改好了`); return; }
    if (d.kind === 'railw') { S.sel = { kind: 'part', id: p.id }; if (d.moved) say(`${pname(p)} 長 ${p.w}`); return; }
    if (d.moved) { S.sel = { kind: 'part', id: p.id }; if (p.type !== 'belt') { fire('part:drop', { p }); dropHints(p, d.det0, d.mon0); snapCheck(p); } return; }
    if (p.type === 'text' && S.sel && S.sel.id === p.id) { editText(p); return; }
    S.sel = { kind: 'part', id: p.id };
    if (p.type === 'motor') setDir(p, p.dir === 0 ? 1 : p.dir === 1 ? -1 : 0);
    if (p.type === 'clock' && p.state === 'done') clockAct(p, 'cack');
  }
  stage.addEventListener('pointerup', pointerUp);
  stage.addEventListener('pointercancel', pointerUp);
  stage.addEventListener('pointerleave', () => { if (!S.drag) S.hover = null; });
  // 把所有零件的範圍放到畫面中間，縮放回到 1
  function partsCenter() {
    const ps = st().parts.filter(p => p.type !== 'belt');
    if (!ps.length) return null;
    {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of ps) { const w = p.type === 'charger' ? CH_W : p.type === 'outlet' ? 5 : 1, h = p.type === 'charger' ? CH_H + 1 : p.type === 'outlet' ? 2 : 1; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + w); y1 = Math.max(y1, p.y + h); }
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    }
  }
  // 置中（Home）：對準零件的中間；沒有零件就對準整個場景
  function centerView() {
    const c = cam(), g = st().grid; c.z = 1; metrics();
    const P = partsCenter() || { x: g.cols / 2, y: g.rows / 2 };
    c.x = P.x - S.vw / S.cw / 2; c.y = P.y - S.vh / S.chh / 2;
    clampCam(); store.dirty();
  }
  const ctxMenu = $('ctx');
  function showCtx(x, y) {
    ctxMenu.hidden = false;
    const w = ctxMenu.offsetWidth, h = ctxMenu.offsetHeight;
    ctxMenu.style.left = clamp(x, 4, innerWidth - w - 4) + 'px'; ctxMenu.style.top = clamp(y, 4, innerHeight - h - 4) + 'px';
    for (const b of ctxMenu.querySelectorAll('button')) scramble(b, null, { dur: 260 });
    fire('ui:menu');
  }
  const hideCtx = () => { ctxMenu.hidden = true; };
  stage.addEventListener('contextmenu', e => {
    e.preventDefault(); updateOrigin();
    // 只有按鈕用右鍵刪除
    const h = hitTest(e, toCell(e));
    if (h && h.kind === 'part' && h.p.type === 'button') { const keep = S.sel; deletePart(h.p); if (keep && keep.id !== h.p.id) S.sel = keep; say('刪除按鈕'); return; }
    showCtx(e.clientX, e.clientY);
  });
  ctxMenu.addEventListener('click', e => { const b = e.target.closest('button[data-c]'); if (!b) return; if (b.dataset.c === 'center') centerView(); hideCtx(); });
  ctxMenu.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerdown', e => { if (!ctxMenu.hidden && !e.target.closest('#ctx')) hideCtx(); });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const f = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? S.vh : 1;
    if (e.ctrlKey || e.metaKey) {
      updateOrigin();
      const before = toCell(e), c = cam();
      c.z = clamp((c.z || 1) * Math.exp(-e.deltaY * f * 0.0015), 0.5, 2.5);
      metrics();
      c.x = before.x - (e.clientX - S.ox) / S.cw; c.y = before.y - (e.clientY - S.oy) / S.chh;
      clampCam(); store.dirty(); return;
    }
    let dx = e.deltaX * f, dy = e.deltaY * f;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    cam().x += dx / S.cw; cam().y += dy / S.chh;
    clampCam(); store.dirty();
  }, { passive: false });

  /* ---------- 工具列 ---------- */
  // 零件分類：一次只開一類，窄視窗也放得下；開的那類記在這台瀏覽器
  const BAR_KEY = 'ws-bar-open';
  function openGroup(g, quiet) {
    for (const el of document.querySelectorAll('#bar .grp')) {
      const on = el.dataset.g === g, was = el.classList.contains('open');
      el.classList.toggle('open', on); el.querySelector('.gh').setAttribute('aria-expanded', String(on));
      if (on && !was && !quiet && !reduced) for (const b of el.querySelectorAll('.tool')) scramble(b, null, { dur: 360 });
    }
    try { localStorage.setItem(BAR_KEY, g || ''); } catch (_) { /* ignore */ }
  }
  for (const h of document.querySelectorAll('#bar .gh')) h.addEventListener('click', () => { const g = h.parentElement; openGroup(g.classList.contains('open') ? null : g.dataset.g); });
  { let g = 'move'; try { const v = localStorage.getItem(BAR_KEY); if (v !== null) g = v; } catch (_) { /* ignore */ } openGroup(g, true); }
  for (const btn of document.querySelectorAll('.tool')) {
    btn.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      e.preventDefault();
      if (btn.dataset.type === 'lift') { startLiftPick(); return; }
      try { btn.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      S.placing = { type: btn.dataset.type, x0: e.clientX, y0: e.clientY, moved: false, part: null, btn };
      btn.classList.add('on');
    });
    btn.addEventListener('pointermove', e => placeMove(e));
    btn.addEventListener('pointerup', () => placeEnd());
    btn.addEventListener('pointercancel', () => { if (!S.placing) return; S.placing.btn.classList.remove('on'); S.placing = null; });
  }
  // 放零件：按鈕自己收不到放開的時候（指標被別的東西搶走），整個視窗也幫忙收
  window.addEventListener('pointermove', e => { if (S.placing && e.target !== S.placing.btn) placeMove(e); });
  window.addEventListener('pointerup', () => { if (S.placing) placeEnd(); });
  function placeMove(e) {
    {
      const P = S.placing; if (!P) return;
      if (!P.moved && Math.hypot(e.clientX - P.x0, e.clientY - P.y0) < 6) return;
      if (!P.moved) fire('part:pick');
      P.moved = true; updateOrigin();
      if (e.clientX < S.ox || e.clientX > S.ox + S.vw || e.clientY < S.oy || e.clientY > S.oy + S.vh) { P.part = null; return; }
      const p = P.part || template(P.type); centerOn(p, toCell(e)); P.part = p;
    }
  }
  function placeEnd() {
    const P = S.placing; S.placing = null; if (!P) return; P.btn.classList.remove('on');
    if (P.moved && P.part) { const sp = spotsFor(P.part).some(x => spotOn(P.part, x)); addPart(P.part); fire('part:new', { type: P.part.type }); if (sp) snapCheck(P.part); }
    else if (!P.moved) say('按住拖到場景上放下');
  }

  /* ---------- 拖零件時：能接上的位置畫虛線框，會接上的那個變綠；放下接上了有一聲 ---------- */
  function spotsFor(p) {
    const s = st(), out = [], R = (x0, x1, y0, y1, o) => out.push({ r: { x0, x1, y0, y1 }, ...o }), t = p.type;
    if (t === 'motor') for (const a of s.parts) if (a.type === 'axle') { const o = sim.partAt(s, 'motor', a.x, a.y + 1); if (!o || o === p) R(a.x - 1, a.x + 1, a.y + 1, a.y + 1, { px: a.x, py: a.y + 1 }); }
    if (t === 'boost') {
      const free = f => !s.parts.some(q => q.type === 'boost' && q !== p && f(q));
      for (const m of s.parts) if (m.type === 'motor' && free(q => !q.lift && !q.gen && !q.claw && q.x === m.x && q.y === m.y + 1)) R(m.x, m.x, m.y + 1, m.y + 1, { px: m.x, py: m.y + 1 });
      for (const e of s.parts) if (e.type === 'lift' && free(q => q.lift === e.id)) { const P = liftBoostPos(e); if (P) R(P.x, P.x, P.y, P.y, { px: P.x, py: P.y }); }
      for (const g of s.parts) if (g.type === 'gen' && free(q => q.gen === g.id)) { const P = genBoostPos(g); R(P.x, P.x, P.y, P.y, { px: P.x, py: P.y }); }
      for (const c of s.parts) if (c.type === 'claw' && c.rail && free(q => q.claw === c.id)) { const P = clawBoostPos(c); R(P.x - 1, P.x + 2, P.y, P.y, { px: P.x, py: P.y }); }
    }
    if (t === 'box') for (const o of s.parts) if (o.type === 'outlet' && !s.parts.some(b => b.type === 'box' && b !== p && sim.boxOutlet(s, b) === o)) R(o.x, o.x + 4, o.y - 1, o.y - 1, { px: o.x + 2, py: o.y - 1 });
    if (t === 'button') for (const h of s.parts) { const P = btnSlot(h); if (P && !s.parts.some(q => q.type === 'button' && q !== p && q.host === h.id)) R(P.x, P.x, P.y, P.y, { px: P.x, py: P.y }); }
    if (t === 'monitor') for (const d of s.parts) if (d.type === 'det') { const m = detMon(d); if (!m || m === p) { const P = detSlot(d); R(P.x, P.x + MON_W - 1, P.y, P.y + 2, { px: P.x, py: P.y }); } }
    if (t === 'filt') for (const b of s.parts) if (b.type === 'box' && !sim.boxOutlet(s, b) && !s.parts.some(q => q.type === 'filt' && q !== p && q.box === b.id)) { const P = filtSlot(b); R(P.x, P.x + FILT_W - 1, P.y, P.y, { px: P.x, py: P.y }); }
    if (t === 'stand') for (const q of s.parts) if (q.type === 'stand' && q !== p) {
      const f = standFoot(q);
      for (const nx of [q.x + STAND_W, q.x - STAND_W]) if (!s.parts.some(o => o.type === 'stand' && o !== p && o !== q && o.x === nx && standFoot(o) === f)) { const y = f - standH(p) - 1; R(nx, nx + STAND_W - 1, y, f, { px: nx, py: y }); }
    }
    if (t === 'pad') for (const b of s.parts) if (b.type === 'belt') { const G = sim.geo(s, b, null); if (G && Math.abs(G.x1 - G.x0) >= 0.3) out.push({ G, belt: b.id, r: { x0: Math.min(G.x0, G.x1), x1: Math.max(G.x0, G.x1), y0: Math.min(G.y0, G.y1), y1: Math.max(G.y0, G.y1) + 1 } }); }
    if (t === 'claw') for (const R of s.parts) if (R.type === 'rail') out.push({ r: { x0: R.x, x1: R.x + R.w - 1, y0: R.y, y1: R.y }, rail: R.id });
    if (t === 'filt') for (const c of s.parts) if (c.type === 'claw' && c.rail && !s.parts.some(q => q.type === 'filt' && q !== p && q.claw === c.id)) { const x = clawX(c) - 1; R(x, x + FILT_W - 1, c.y - 1, c.y - 1, { px: x, py: c.y - 1 }); }
    if (t === 'text') for (const m of s.parts) if (m.type === 'monitor') { const r = partRect(m); R(r.x0 - 2, r.x1 + 2, r.y0 - 1, r.y1 + 1, { mon: m.id }); }
    if (t === 'portal' || t === 'catapult') for (const b of s.parts) if (b.type === 'belt') { const G = sim.geo(s, b, null); if (G) out.push({ G, belt: b.id, r: { x0: Math.min(G.x0, G.x1), x1: Math.max(G.x0, G.x1), y0: Math.min(G.y0, G.y1) - 1, y1: Math.max(G.y0, G.y1) } }); }
    return out;
  }
  const spotOn = (p, sp) => (sp.rail ? p.rail === sp.rail : sp.belt ? p.belt === sp.belt : sp.mon ? p.mon === sp.mon : p.x === sp.px && p.y === sp.py);
  // 拿著電池：空的展示架插座
  function itemSpots(it) {
    if (it.kind !== 'battery') return [];
    return st().parts.filter(q => q.type === 'stand' && !standItem(q)).map(q => ({ r: { x0: q.x, x1: q.x + STAND_W - 1, y0: q.y, y1: q.y }, cx: q.x + 2.5 }));
  }
  function spotFrame(r, tone, k, strong) {
    const L = Math.floor(r.x0) - 1, Rr = Math.ceil(r.x1) + 1, T = Math.floor(r.y0) - 1, B = Math.ceil(r.y1) + 1;
    for (let x = L; x <= Rr; x++) {
      const end = x === L || x === Rr;
      if (end || strong || (x - L) % 2 === 0) { put(x, T, end ? '+' : strong ? '-' : '·', tone, k, 1, false); put(x, B, end ? '+' : strong ? '-' : '·', tone, k, 1, false); }
    }
    for (let y = T + 1; y < B; y++) if (strong || (y - T) % 2 === 1) { put(L, y, strong ? '|' : ':', tone, k, 1, false); put(Rr, y, strong ? '|' : ':', tone, k, 1, false); }
  }
  function beltDots(G, tone, k, mark) {
    const n = Math.max(2, Math.round(Math.hypot(G.x1 - G.x0, G.y1 - G.y0) / 2));
    for (let i = 1; i < n; i++) { const f = i / n; put(Math.round(G.x0 + (G.x1 - G.x0) * f - 0.5), Math.round(G.y0 + (G.y1 - G.y0) * f - 0.5) - 1, mark, tone, k, 1, false); }
  }
  function dragSubject() {
    if (S.placing && S.placing.part) return S.placing.part;
    const d = S.drag; return d && d.kind === 'part' && d.moved && d.p.type !== 'belt' ? d.p : null;
  }
  function drawSpots(now) {
    const pulse = reduced ? 0.55 : 0.42 + 0.22 * Math.sin(now / 240);
    const p = dragSubject(), d = S.drag;
    let sps = [], on = () => false;
    if (p) { sps = spotsFor(p); on = sp => spotOn(p, sp); }
    else if (d && d.kind === 'item' && d.moved) { const it = d.it; sps = itemSpots(it); on = sp => Math.abs(it.x - sp.cx) < 2.2 && it.y >= sp.r.y0 - 1.2 && it.y <= sp.r.y0 + 1.6; }
    for (const sp of sps) {
      const a = on(sp);
      if (sp.G) beltDots(sp.G, a ? 'green' : 'blue', a ? 0.95 : pulse, a ? '+' : '·');
      else spotFrame(sp.r, a ? 'green' : 'blue', a ? 0.95 : pulse, a);
    }
    // 剛接上：綠框閃一下
    const f = S.snapFx; if (f) {
      const q = now - f.t; if (q > 480) S.snapFx = null;
      else if (reduced || Math.floor(q / 80) % 2 === 0) { if (f.G) beltDots(f.G, 'green', 1, '+'); else spotFrame(f.r, 'green', 1, true); }
    }
  }
  function snapCheck(p) {
    const sp = spotsFor(p).find(x => spotOn(p, x)); if (!sp) return;
    S.snapFx = { r: sp.r, G: sp.G, t: performance.now() };
    setTimeout(() => fire('part:snap', { p }), 70);
  }

  /* ---------- 工具列：滑鼠停在按鈕上，右邊出現框起來的預覽 ---------- */
  const TOOL_TIP = {
    axle: '輸送帶的端點：Shift 加點兩個轉軸連成輸送帶', motor: '貼在轉軸正下方，讓輸送帶轉起來', portal: '藍色進、橘色出；靠近輸送帶會貼上去',
    lift: '點兩條上下重疊的輸送帶，把東西送上送下', catapult: '東西掉進杯子就飛到黃色落點；可以貼在輸送帶上',
    boost: '貼在馬達、升降機或生成器下面，或放在夾子上面，速度變快', button: '放在火箭炮或效果生成器的中間，按一下觸發', monitor: '接在通量偵測模塊上，或看著充電座、箱子等，送訊號給貼著它的零件',
    det: '東西穿過去就偵測到；上面接監測器', filt: '裝在箱子正下方照種類分邊輸出，或裝在夾子上決定夾什麼', outlet: '任務電池從這裡出發', charger: '電池放上來充電，一格一個子任務',
    box: '暫存東西；疊在派發點上會自己放出去', stand: '電池插在上面展示；並排會拼起來，可以調高度', clock: '倒數計時，或連到電池上計時', gen: '一直生成石頭或假能量塊',
    rocket: '中間放按鈕，或貼著監測器，發射', fx: '按按鈕或收到訊號就放煙花或音效', text: '寫字；貼著監測器變成程式或顯示板', rock: '測試用的石頭',
    fbat: '測試用的電池，吃假能量塊', rail: '夾子的軌道；拖兩端調長度', pad: '貼在輸送帶上，東西會停在上面等夾子夾走，後面的排隊', comb: '已完成的電池碰到就插進去，湊滿 5 個合成脈波方塊', frame: '放進脈波方塊，能量用完前一直發出脈波', beacon: '電池碰到就裝上、燈塔亮起來，電慢慢用完；沒電時可以送訊號叫夾子來換', claw: '放在平臺上，在設定的位置夾起東西、搬到另一個位置放下；可以從箱子裡夾', fe: '餵給充電座上的假電池',
  };
  const LIFT_PV = [['  ====', 'text'], ['  [^]', 'gold'], ['  [^]', 'gold'], ['====', 'text']];
  function previewHTML(type) {
    if (type==='frame') {
      const cap='██═─ ▪  ◆  ▪ ─═██', cross='║ +           + ║', rail='║  ┃         ┃  ║';
      return [cap,'█               █',cross,rail,'║  ┃[       ]┃  ║',rail,cross,'█               █',cap]
        .map(row=>'<span style="color:'+col('steel',1)+'">'+row+'</span>').join('\n');
    }
    if (type==='rock') return '<span style="display:inline-flex;width:1.15em;height:1.15em;vertical-align:middle">'+[1,.8,.6].map(k=>'<span style="flex:1;background:'+col('mineral',k)+'"></span>').join('')+'</span>';
    const esc = c => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c);
    if (type === 'lift') return LIFT_PV.map(([t, tone]) => `<span style="color:${col(tone, 0.9)}">${[...t].map(esc).join('')}</span>`).join('\n');
    let L;
    try { const p = { ...(template(type) || { type }), id: '__tp', x: 4, y: 4, ...(type === 'text' ? { text: '寫點什麼' } : {}) }; L = partCells(p, performance.now(), null); }
    catch (_) { L = null; }
    if (!L || !L.length) return '';
    const x0 = Math.min(...L.map(c => c.x)), y0 = Math.min(...L.map(c => c.y));
    const W = Math.max(...L.map(c => c.x + (c.w || 1))) - x0, H = Math.max(...L.map(c => c.y)) - y0 + 1;
    if (W > 60 || H > 24) return '';
    const G = Array.from({ length: H }, () => Array(W).fill(null));
    for (const c of L) { const x = c.x - x0, y = c.y - y0; if (G[y] && x >= 0 && x < W && c.ch && c.ch !== ' ') { G[y][x] = c; if ((c.w || 1) > 1 && x + 1 < W) G[y][x + 1] = 'skip'; } }
    return G.map(row => row.map(c => (c === 'skip' ? '' : c ? `<span style="color:${col(c.tone || 'text', Math.max(0.55, c.k ?? 0.9))}">${esc(c.ch)}</span>` : ' ')).join('')).join('\n');
  }
  const tprev = $('tprev');
  function showPreview(btn) {
    if (S.placing || !tprev) return;
    const type = btn.dataset.type, html = previewHTML(type);
    tprev.querySelector('.tpg').innerHTML = html; tprev.querySelector('.tpg').hidden = !html;
    const name = btn.textContent.trim();
    tprev.querySelector('.tpd').textContent = TOOL_TIP[type] || '';
    tprev.hidden = false;
    const hd = tprev.querySelector('.tph');
    if (reduced) hd.textContent = '預覽 · ' + name; else scramble(hd, '預覽 · ' + name, { dur: 260 });
    const b = btn.getBoundingClientRect(), w = tprev.offsetWidth, h = tprev.offsetHeight;
    tprev.style.left = Math.min(innerWidth - w - 8, b.right + 18) + 'px';
    tprev.style.top = clamp(b.top + b.height / 2 - h / 2, 8, innerHeight - h - 8) + 'px';
  }
  const hidePreview = () => { if (tprev) tprev.hidden = true; };
  for (const btn of document.querySelectorAll('.tool')) {
    btn.addEventListener('pointerenter', () => showPreview(btn));
    btn.addEventListener('pointerleave', hidePreview);
    btn.addEventListener('pointerdown', hidePreview);
  }
  for (const h of document.querySelectorAll('#bar .gh')) h.addEventListener('click', hidePreview);

  /* ---------- 檢視器（選中的東西） ---------- */
  function inspectorModel() {
    const s = st(), sel = S.sel;
    if (S.multi && S.multi.size) return { desc: `已選 ${S.multi.size} 個零件 · 拖其中一個整組移動`, acts: [{ act: 'mcopy', label: '複製（Ctrl+C）' }, { act: 'mdel', label: '全部刪除', cls: 'no' }] };
    if (!sel) return { desc: '', acts: [] };
    if (sel.kind === 'item') {
      const it = s.items.find(i => i.id === sel.id);
      if (!it) { S.sel = null; return inspectorModel(); }
      if (it.kind === 'rock' && it.fe) return { desc: '假能量塊 · 測試用 · 丟進插著假電池的充電座，照插槽順序充電', acts: [{ act: 'drop', label: '刪除', cls: 'no' }] };
      if (it.kind === 'rock') return { desc: '石頭 · 測試用，沒有作用', acts: [{ act: 'drop', label: '刪除', cls: 'no' }] };
      { const ft = store.task(it.task); if (ft && ft.fake) return { desc: `${ft.title} · ${store.level(ft) * 10}% · 測試用${ft.rust ? ' · 生鏽中' : ''}${it.stand ? ' · 插在展示架上' : ''}`, acts: [{ act: 'frust', label: '生鏽', on: !!ft.rust }, { act: 'drop', label: '刪除', cls: 'no' }] }; }
      const t = store.task(it.task), sb = store.sub(t, it.sub);
      const rs = rustOf(t) ? ` · 過期 ${Math.max(1, Math.floor((Date.now() - Date.parse(t.due)) / 3600e3))} 小時，生鏽中` : '';
      return { desc: (it.kind === 'battery' ? `${t ? t.title : '?'} · ${store.level(t) * 10}%` : `${t ? t.title : '?'} · ${sb ? sb.title : '?'}`) + rs + (t && t.achievedAt ? ' · 已完成' : '') + (it.box ? ' · 在箱子裡' : it.stand ? ' · 插在展示架上' : ''), acts: [{ act: 'home', label: '收回' }] };
    }
    const p = s.parts.find(q => q.id === sel.id);
    if (!p) { S.sel = null; return inspectorModel(); }
    const del = { act: 'del', label: '刪除' };
    if (p.type === 'belt' || p.type === 'axle') {
      const pw = sim.power(s), ax = p.type === 'belt' ? p.a : p.id, c = pw.comp.get(ax), r = pw.rot.get(ax);
      const state = pw.jam.has(c) ? '卡住' : r ? DIR[r] : pw.driven.has(c) ? '停止' : '沒有馬達';
      const acts = p.type === 'axle' && sim.beltsOf(s, p.id).length < 2 ? [S.linkMode && S.link && S.link.from === p.id ? { act: 'unlink', label: '點另一個轉軸…', on: true } : { act: 'link', label: '連接' }] : [];
      return { desc: `${pname(p)} · ${state}`, acts: [...acts, del] };
    }
    if (p.type === 'motor') return { desc: `${pname(p)}${sim.partAt(s, 'axle', p.x, p.y - 1) ? '' : ' · 沒貼在轉軸下'}`, acts: [{ act: 'dir-1', label: '← 反轉', on: p.dir === -1 }, { act: 'dir0', label: '停止', on: p.dir === 0 }, { act: 'dir1', label: '正轉 →', on: p.dir === 1 }, del] };
    if (p.type === 'outlet') {
      const n = achHome().length;
      return { desc: `派發點 ${p.label} · 出口${OUT_T[p.out || 'down']}${p.ach ? ` · 正在派出已完成的電池（還有 ${n} 顆）` : n ? ` · 倉庫裡有 ${n} 顆已完成的電池` : ''}`,
        acts: [{ act: 'rotout', label: '旋轉（R）' }, { act: 'oach', label: '已完成任務', on: !!p.ach }, del] };
    }
    if (p.type === 'filt' && p.claw && sim.byId(s, p.claw)) {
      const k = p.kind || 'battery';
      return { desc: `${pname(p)} · 裝在${pname(sim.byId(s, p.claw))}上：只夾${(FILT_K.find(x => x[0] === k) || [0, '?'])[1]}`, acts: [...FILT_K.map(([id, n]) => ({ act: 'fk:' + id, label: n, on: k === id })), del] };
    }
    if (p.type === 'filt') {
      const b = p.box && sim.byId(s, p.box), k = p.kind || 'battery', yes = p.yes || 'left', no = p.no || 'right';
      return { desc: `${pname(p)} · ${b ? `裝在${pname(b)}下面，會自己一個一個分出去` : '還沒裝上（拖到箱子正下方）'} · ${(FILT_K.find(x => x[0] === k) || [0, '?'])[1]}：${FILT_OUT[yes]}，其他：${FILT_OUT[no]}`,
        acts: [...FILT_K.map(([id, n]) => ({ act: 'fk:' + id, label: n, on: k === id })), ...Object.entries(FILT_OUT).map(([d, n]) => ({ act: 'fy:' + d, label: n, on: yes === d })), ...Object.entries(FILT_OUT).map(([d, n]) => ({ act: 'fn:' + d, label: n, on: no === d })), del] };
    }
    if (p.type === 'comb') {
      const its = combItems(p).filter(Boolean), out = p.out || 'down';
      return { desc: `${pname(p)} · ${its.length}/${CB_N} 個已完成的電池${p._fuse ? ' · 合成中…' : its.length ? '：' + its.map(i => short((store.task(i.task) || {}).title || '?', 8)).join('、') : ''} · 湊滿 ${CB_N} 個合成脈波方塊（用過的電池不能再用） · 出口${OUT_T[out]}`,
        acts: [{ act: 'cbo:down', label: '下', on: out === 'down' }, { act: 'cbo:left', label: '左', on: out === 'left' }, { act: 'cbo:right', label: '右', on: out === 'right' }, ...(its.length && !p._fuse ? [{ act: 'cbx', label: '退出電池' }] : []), del] };
    }
    if (p.type === 'frame') {
      const it = frameCube(p), pw = it ? powOf(it) : 0, rate = p.rate || 60;
      return { desc: `${pname(p)} · ${it ? (pw > 0 ? `脈波中 · 還有 ${durText(pw * cubeDur(it, p))} · 方塊帶著 ${it.cube ? it.cube.n : 0} 個任務、${durLong(it.cube ? it.cube.ms : 0)}` : '方塊能量用完了：新的方塊碰到會換掉它，夾子也可以夾走') : '空的：把脈波方塊放進來就會開始'}`,
        acts: [...FR_RATE.map(([r, l]) => ({ act: 'fr:' + r, label: l, on: rate === r })), { act: 'fo:left', label: '往左', on: p.out === 'left' }, { act: 'fo:right', label: '往右', on: p.out !== 'left' }, ...(it ? [{ act: 'frx', label: '退出方塊' }] : []), del] };
    }
    if (p.type === 'beacon') {
      const it = beaconItem(p), t = it && store.task(it.task), pw = it ? powOf(it) : 0, dur = p.dur || 60;
      return { desc: `${pname(p)} · ${it ? `${t ? t.title : '電池'} · 燈塔電量 ${Math.round(pw * 100)}% · ${pw > 0 ? '還能亮 ' + durText(pw * dur) : '沒電了：新的電池碰到會換掉它，夾子也可以夾走'}` : '空的：電池碰到燈塔就會自己裝上'} · 一顆滿的電池亮 ${durText(dur)}`,
        acts: [...BC_DUR.map(d => ({ act: 'bd:' + d, label: durText(d), on: dur === d })), { act: 'bx:left', label: '往左', on: p.out === 'left' }, { act: 'bx:right', label: '往右', on: p.out !== 'left' }, ...(it ? [{ act: 'bout', label: '退出電池' }] : []), del] };
    }
    if (p.type === 'pad') {
      const it = padItem(p);
      return { desc: `${pname(p)} · ${p.belt ? (p.off ? '放行中：東西直接通過' : '擋住：東西停在上面等夾子，後面的排隊') + (it ? ' · 上面有' + itemName(it) : '') : '拖到輸送帶上'}`,
        acts: p.belt ? [{ act: 'pd:hold', label: '擋住', on: !p.off }, { act: 'pd:pass', label: '放行', on: !!p.off }, del] : [del] };
    }
    if (p.type === 'rail') {
      const n = s.parts.filter(q => q.type === 'claw' && q.rail === p.id).length;
      return { desc: `${pname(p)} · 長 ${p.w}${n ? ` · 上面有 ${n} 個夾子` : ' · 把夾子放上來'} · 拖兩端調長度`, acts: [{ act: 'railw-', label: '短一點' }, { act: 'railw+', label: '長一點' }, del] };
    }
    if (p.type === 'claw') {
      const R = railOf(p), f = clawFilter(p), it = p._it && s.items.find(i => i.id === p._it), pick = S.clawPick && S.clawPick.id === p.id && S.clawPick.which;
      const stT = { idle: '待命（夾的位置有東西才出發）', go: '移動中', drop: '準備放下', down: it ? '往下放' : '往下夾', up: '往上收' }[p._st || 'idle'], bo = clawBoost(p);
      const md = p.mode === 'sig' ? '收到訊號才跑一輪' : p.mode === 'off' ? '停止' : '自動一直跑';
      return { desc: `${pname(p)} · ${R ? `在${pname(R)}上 · ${md} · ${stT}${it ? ' · 夾著' + itemName(it) : ''} · ${f ? '只夾' + (FILT_K.find(x => x[0] === (f.kind || 'battery')) || [0, '?'])[1] : '什麼都夾（上面可以裝篩選器）'}${bo ? ' · 加速模塊 ' + mulText(bo.mul) : ''} · 選取後可以直接拖「夾」「放」` : '放到平臺上才會動'}`,
        acts: R ? [pick === 'a' ? { act: 'clpx', label: '點平臺上要夾的位置…', on: true } : { act: 'clpa', label: '設定夾的位置' },
          pick === 'b' ? { act: 'clpx', label: '點平臺上要放的位置…', on: true } : { act: 'clpb', label: '設定放的位置' },
          { act: 'cm:auto', label: '自動', on: p.mode !== 'sig' && p.mode !== 'off' }, { act: 'cm:sig', label: '等訊號', on: p.mode === 'sig' }, { act: 'cm:off', label: '停止', on: p.mode === 'off' },
          { act: 'clgo', label: '跑一輪' }, del] : [del] };
    }
    if (p.type === 'stand') {
      const it = standItem(p), t = it && it.task && store.task(it.task);
      return { desc: `${pname(p)} · 高 ${standH(p)} · ${it ? `插著${t ? ' ' + t.title : '一顆電池'}` : '空的，把電池丟到插座上'} · 選取後上下拖插座調高度`,
        acts: [{ act: 'sth-', label: '低一點' }, { act: 'sth+', label: '高一點' }, del] };
    }
    if (p.type === 'text' && p.mon && sim.byId(s, p.mon)) {
      const P = parseProg(p.text), ok = P.filter(r => r.kind === 'rule').length, bad = P.filter(r => r.kind === 'bad').length;
      return { desc: `${pname(p)} · ${pname(sim.byId(s, p.mon))}的程式 · ${ok} 條規則${bad ? ` · ${bad} 行看不懂（紅色 ?）` : ''}${ok ? '' : ' · 還沒有規則，每個東西通過都送訊號'}`, acts: [{ act: 'tedit', label: '編輯' }, { act: 'tframe', label: '加框', on: !!p.frame }, { act: 'prog', label: '程式寫法' }, del] };
    }
    if (p.type === 'text') return { desc: `${pname(p)} · 點一下已選取的文字可以編輯 · 貼著監測器放就變成程式`, acts: [{ act: 'tedit', label: '編輯' }, { act: 'tframe', label: '加框', on: !!p.frame }, ...TEXT_COLORS.map(([k, n]) => ({ act: 'tc:' + k, label: n, on: (p.color || 'hi') === k, cls: 'tc-' + k })), del] };
    if (p.type === 'clock') {
      if (p.link) { const t = store.task(p.link); return { desc: `${pname(p)} · 同步 ${t ? t.title : '?'}`, acts: [{ act: 'cunlink', label: '取消連接' }, del] }; }
      const acts = [5, 15, 25, 50].map(m => ({ act: 'cdur' + m, label: m + ' 分', on: p.dur === m * 60 }));
      if (p.state === 'done') acts.unshift({ act: 'cack', label: '知道了', cls: 'gd' });
      else if (p.state === 'run') acts.push({ act: 'cpause', label: '暫停' });
      else acts.push({ act: 'crun', label: p.state === 'pause' ? '繼續' : '開始', cls: 'go' });
      if (p.state === 'run' || p.state === 'pause') acts.push({ act: 'creset', label: '重設' });
      acts.push(S.linkMode && S.link && S.link.from === p.id ? { act: 'unlink', label: '點充電座上的電池…', on: true } : { act: 'link', label: '連接電池' }, del);
      return { desc: `${pname(p)} · 倒數`, acts };
    }
    if (p.type === 'portal') return { desc: `${pname(p)} · ${p.color === 'blue' ? '入口' : '出口'}${p.belt ? ' · 貼在輸送帶' : ' · ' + PDIR_T[p.dir]}${isOff(p) ? ' · 關閉中' : ''}`, acts: [{ act: 'rot', label: '旋轉' }, { act: 'poff', label: '關閉', on: isOff(p) }, del] };
    if (p.type === 'charger') {
      const acts = [];
      p.slots.forEach((sl, i) => { const t = sl && store.task(sl.task); if (t) acts.push({ act: 'unload' + i, label: `卸下 <${i + 1}> ${short(t.title, 12)}`, cls: 'no' }); });
      return { desc: `${pname(p)} · 出口${OUT_T[p.out || 'down']}`, acts: [...acts, { act: 'rotout', label: '旋轉（R）' }, del] };
    }
    if (p.type === 'box') {
      const n = sim.boxCount(s, p), o = sim.boxOutlet(s, p);
      return {
        desc: `${pname(p)} · ${n}/${sim.BOX_MAX} · ${boxOpen(p) ? '開著：一個一個放出去' : '關著：東西留在裡面'}${o ? ` · 疊在派發點 ${o.label} 上` : ' · 出口' + OUT_T[p.out || 'down']}`,
        acts: [{ act: 'xg:open', label: '開', on: boxOpen(p) }, { act: 'xg:shut', label: '關', on: !boxOpen(p) }, ...(o ? [] : [{ act: 'xone', label: '放出一個', cls: n ? 'go' : '' }, { act: 'rotout', label: '旋轉（R）' }]),
          { act: 'xr:one', label: '放出一個', on: p.rxm !== 'flip' }, { act: 'xr:flip', label: '切換開關', on: p.rxm === 'flip' }, del]
      };
    }
    if (p.type === 'boost') {
      const h = boostHost(p);
      return { desc: `${pname(p)} · ${h ? (h.kind === 'lift' ? pname(h.e) : h.kind === 'gen' ? pname(h.g) : h.kind === 'claw' ? pname(h.c) : pname(h.m)) + ' ' + mulText(p.mul) : '沒接上（貼在馬達正下方、升降機下面、放進生成器，或放在夾子上面）'}`, acts: [...store.BOOST_MUL.map(m => ({ act: 'mul' + m, label: mulText(m), on: p.mul === m })), del] };
    }
    if (p.type === 'gen') {
      const b = genBoost(p), sec = genEvery(p) / 1000;
      return {
        desc: `${pname(p)} · 生成${p.make === 'fe' ? '假能量塊' : p.make === 'fb' ? '假電池' : '石頭'} · 每 ${sec < 1 ? sec.toFixed(2) : sec.toFixed(1)} 秒一個${b ? `（加速模塊 ${mulText(b.mul)}）` : ''}${p.off ? ' · 停止中' : p._full ? (p.make === 'fb' ? ` · 場上假電池滿 ${GEN_FB_CAP} 顆，先暫停` : ` · 場上石頭超過 ${GEN_CAP} 顆，先暫停`) : ''} · 出口${OUT_T[p.out || 'down']} · ${btnIn(p) ? '按上面的按鈕' : '上面可以放按鈕'}、貼著監測器也會收到訊號`,
        acts: [{ act: 'gmrock', label: '石頭', on: !p.make || p.make === 'rock' }, { act: 'gmfe', label: '假能量塊', on: p.make === 'fe' }, { act: 'gmfb', label: '假電池', on: p.make === 'fb' }, { act: 'gx:one', label: '生成一個', on: p.rxm !== 'flip' }, { act: 'gx:flip', label: '開始／停止', on: p.rxm === 'flip' }, p.off ? { act: 'gon', label: '開始', cls: 'go' } : { act: 'goff', label: '停止', on: true }, { act: 'rotout', label: '旋轉（R）' }, del]
      };
    }
    if (p.type === 'rocket') {
      const picking = S.aim && S.aim.id === p.id;
      return {
        desc: `${pname(p)} · ${p.mode === 'pos' ? `轟炸位置 (${p.tx}, ${p.ty})` : `往 ${Math.round(-(p.ang ?? -Math.PI / 3) * 180 / Math.PI)}° 方向直射`}${p.mode === 'pos' ? ' · 拖紅色 X 移動' : ' · 拖紅色 @ 轉方向'}${btnIn(p) ? ' · 按中間的按鈕發射' : ' · 中間放一個按鈕才能發射'}`,
        acts: [{ act: 'rkpos', label: '位置', on: p.mode === 'pos' }, { act: 'rkdir', label: '方向', on: p.mode !== 'pos' },
          picking ? { act: 'rkaimx', label: p.mode === 'pos' ? '點地圖選位置…' : '點地圖選方向…', on: true } : { act: 'rkaim', label: p.mode === 'pos' ? '選位置' : '選方向' }, del]
      };
    }
    if (p.type === 'monitor') {
      const c = p.link && sim.byId(s, p.link), d = p.det && sim.byId(s, p.det), rx = receivers(p), linking = S.linkMode && S.link && S.link.from === p.id, w = whenOf(p, c);
      const rules = progOf(p).reduce((a, t) => a + parseProg(t.text).filter(r => r.kind === 'rule').length, 0);
      const src = [d ? `接在${pname(d)}上（${rules ? `照程式 ${rules} 條規則` : '每個東西通過都送訊號'}）` : '', c ? `看著${pname(c)}，${w === 'n' ? `滿 ${p.n || 5} 個時` : whenLabel(c, w)}送訊號` : ''].filter(Boolean).join(' · ') || '還沒看著任何零件，也沒接檢測機';
      const rxs = rx.length ? '收訊號：' + rx.map(q => `${pname(q)}（${rxLabel(q)}）`).join('、') : '旁邊沒有會收訊號的零件（效果生成器、火箭炮、箱子、生成器、馬達、時鐘、傳送門、彈射器、加速模塊、升降機，貼著放）';
      return {
        desc: `${pname(p)} · ${src} · ${rxs}`,
        acts: [linking ? { act: 'unlink', label: '點要看著的零件…', on: true } : { act: 'link', label: c ? '換一個看' : '看著…' }, ...(c ? [{ act: 'mnunlink', label: '解除' }] : []),
          ...(c && WHEN[c.type] ? WHEN[c.type].map(([k, l]) => ({ act: 'mw' + k, label: l, on: w === k })) : []),
          ...(c && w === 'n' ? [{ act: 'mn-', label: '少一個' }, { act: 'mn+', label: '多一個' }] : []),
          { act: 'mntest', label: '送出訊號' }, ...(d ? [{ act: 'prog', label: '程式寫法' }] : []), del]
      };
    }
    if (p.type === 'det') {
      const m = detMon(p);
      return { desc: `${pname(p)} · ${p.rot ? '直' : '橫'}的、長 ${detLen(p)} · 通過 ${S.detN[p.id] || 0} 個 · ${m ? `接著${pname(m)}` : '把監測器拖到上面接起來'} · 選取後拖兩端調長度`,
        acts: [{ act: 'detw-', label: '短一點' }, { act: 'detw+', label: '長一點' }, { act: 'detrot', label: '旋轉（R）' }, del] };
    }
    if (p.type === 'fx') {
      const n = s.parts.filter(m => m.type === 'monitor' && neighborsOf(m, 'fx').includes(p)).length;
      const sm = p.mode === 'snd', what = sm ? `音效 ${(FX_SND.find(x => x[0] === (p.snd || 'ding')) || [0, '叮'])[1]} · 音高 ${(FX_PITCH.find(x => x[0] === (p.pitch || 0)) || [0, '中'])[1]}` : '煙花';
      return { desc: `${pname(p)} · ${what} · ${btnIn(p) ? '按中間的按鈕觸發' : '中間可以放按鈕'}${n ? ` · 貼著 ${n} 台監測器` : ' · 貼著監測器放就會收到訊號'}`,
        acts: [{ act: 'fxfw', label: '煙花', on: !sm }, { act: 'fxsnd', label: '音效', on: sm },
          ...(sm ? FX_SND.map(([k, l]) => ({ act: 'fs:' + k, label: l, on: (p.snd || 'ding') === k })) : []),
          ...(sm ? FX_PITCH.map(([k, l]) => ({ act: 'fp:' + k, label: l, on: (p.pitch || 0) === k })) : []),
          { act: 'fxtest', label: sm ? '試聽' : '放一次' }, del] };
    }
    if (p.type === 'catapult') return { desc: `${pname(p)}${p.belt ? ' · 貼在輸送帶' : ''}${p.role === 'L' ? ' · 東西進杯子就彈出去' : ' · 飛到這裡'}${isOff(p) ? ' · 關閉中' : ''}`, acts: [{ act: 'poff', label: '關閉', on: isOff(p) }, del] };
    if (p.type === 'lift') {
      const span = liftSpan(p);
      return {
        desc: `${pname(p)} · 寬 ${p.w}${span ? `／最寬 ${span.max - span.min + 1}` : ' · 兩條輸送帶沒有重疊'}`,
        acts: [{ act: 'ldirup', label: '↑ 往上送', on: p.dir !== 'down' }, { act: 'ldirdown', label: '↓ 往下送', on: p.dir === 'down' },
          { act: 'lw-', label: '窄 −' }, { act: 'lw+', label: '寬 +' }, { act: 'lwmax', label: '最寬' }, del]
      };
    }
    return { desc: pname(p), acts: [del] };
  }
  // 零件設定：第一行名字＋刪除，第二行狀態，下面每一類選項自己一行、前面有小標
  const ACT_G = [
    [/^fxtest$/, '測試'], [/^fs:/, '聲音'], [/^fp:/, '音高'], [/^(link|unlink|mnunlink|cunlink)$/, '連接'], [/^mw/, '時機'], [/^mn[-+]$/, '數量'], [/^tframe$/, '外框'], [/^clp/, '位置'], [/^pd:/, '狀態'], [/^bd:/, '一顆亮多久'], [/^cbo:/, '出口'], [/^cbx$/, '電池'], [/^fr:/, '運行時間'], [/^fo:/, '退出方向'], [/^frx$/, '方塊'], [/^bx:/, '退出方向'], [/^bout$/, '電池'], [/^xg:/, '開關'], [/^xr:/, '收到訊號'], [/^cm:/, '運轉'], [/^clgo$/, '測試'], [/^railw/, '長度'], [/^poff$/, '開關'], [/^mntest$/, '測試'], [/^prog$/, '程式'],
    [/^dir-?\d/, '方向'], [/^ldir/, '方向'], [/^(rot|rotout|detrot)$/, '擺放'], [/^detw/, '長度'], [/^lw/, '寬度'],
    [/^rkpos|^rkdir/, '模式'], [/^rkaim/, '瞄準'], [/^tedit$/, '文字'], [/^tc:/, '顏色'],
    [/^cack|^crun|^cpause|^creset/, '計時'], [/^cdur/, '時間'], [/^unload/, '電池'], [/^x(one|all|stop)$/, '放出'],
    [/^frust$/, '狀態'], [/^mul/, '倍率'], [/^fk:/, '篩選'], [/^fy:/, '符合 →'], [/^fn:/, '其他 →'], [/^oach$/, '派出'], [/^sth/, '高度'], [/^gm/, '生成'], [/^gx:/, '收到訊號'], [/^g(on|off)$/, '運轉'], [/^fx/, '效果'], [/^(home|mcopy)$/, '']
  ];
  const actGroup = a => { for (const [re, g] of ACT_G) if (re.test(a)) return g; return ''; };
  const isDel = a => a === 'del' || a === 'mdel' || a === 'drop';
  function renderInspector() {
    const box = $('insp'), m = inspectorModel(), selId = S.sel ? S.sel.id : '';
    const sig = selId + '|' + m.desc + '|' + m.acts.map(a => a.act + a.label + (a.on ? 1 : 0)).join();
    if (sig === S.inSig) return;
    const changed = selId !== S.inSelId;
    S.inSig = sig; S.inSelId = selId;
    const fa = document.activeElement, fk = fa && box.contains(fa) ? fa.dataset.act : null;
    box.textContent = '';
    box.hidden = !m.desc && !m.acts.length;
    const mk = (tag, cls, txt, anim) => { const e = document.createElement(tag); e.className = cls; if (txt != null) { if (anim && changed) scramble(e, txt, { dur: 360 }); else setText(e, txt); } return e; };
    const btn = a => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'br' + (a.on ? ' on' : '') + (a.cls ? ' ' + a.cls : ''); b.dataset.act = a.act;
      if (a.on) b.setAttribute('aria-pressed', 'true');
      setText(b, a.label); return b;
    };
    const parts = (m.desc || '').split(' · '), title = parts.shift() || '', status = parts.join(' · ');
    const head = mk('div', 'ih'); head.appendChild(mk('span', 'it', title, true));
    const dels = m.acts.filter(a => isDel(a.act));
    if (dels.length) { const r = mk('span', 'id'); for (const a of dels) r.appendChild(btn(a)); head.appendChild(r); }
    box.appendChild(head);
    if (status) box.appendChild(mk('div', 'is', status, true));
    // 依類別分行，順序照第一次出現的位置
    const rows = [];
    for (const a of m.acts) {
      if (isDel(a.act)) continue;
      const g = a.g ?? actGroup(a.act); let r = rows.find(x => x.g === g);
      if (!r) { r = { g, acts: [] }; rows.push(r); }
      r.acts.push(a);
    }
    for (const r of rows) {
      box.appendChild(mk('span', 'il', r.g));
      const line = mk('div', 'ib'); for (const a of r.acts) line.appendChild(btn(a)); box.appendChild(line);
    }
    if (fk) { const b = box.querySelector(`button[data-act="${CSS.escape(fk)}"]`); if (b) b.focus({ preventScroll: true }); }
  }
  $('insp').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    if (S.multi) { if (b.dataset.act === 'mcopy') copyParts(); else if (b.dataset.act === 'mdel') deleteMulti(); return; }
    if (!S.sel) return;
    const a = b.dataset.act, s = st();
    if (S.sel.kind === 'item' && a === 'frust') {
      const it = s.items.find(i => i.id === S.sel.id), t = it && store.task(it.task); if (!t || !t.fake) return;
      t.rust = !t.rust; S.flash[t.id] = { from: 0, until: performance.now() + 500 }; store.dirty(); fire('ui:toggle', { on: t.rust });
      return;
    }
    if (S.sel.kind === 'item') { const it = s.items.find(i => i.id === S.sel.id); if (it && a === 'home') { removeItem(it); S.sel = null; say('收回倉庫'); } else if (it && a === 'drop') { removeItem(it); S.sel = null; fire('item:delete', { it }); } return; }
    const p = s.parts.find(q => q.id === S.sel.id); if (!p) return;
    if (a === 'del') deletePart(p);
    else if (a === 'rot') rotatePortal(p);
    else if (a === 'tedit' && p.type === 'text') editText(p);
    else if (a === 'tframe' && p.type === 'text') { p.frame = !p.frame; S.born[p.id] = performance.now(); store.dirty(); fire('ui:toggle', { on: p.frame }); }
    else if (a.startsWith('tc:') && p.type === 'text') { p.color = a.slice(3); S.born[p.id] = performance.now(); store.dirty(); fire('ui:toggle', { on: true }); }
    else if (a === 'rotout') rotateOut(p);
    else if (p.type === 'box' && a === 'xone') { if (!boxRelease(p)) say('箱子是空的', 'warn'); }
    else if (p.type === 'box' && a === 'xall') { if (sim.boxCount(s, p)) { p._drain = true; p._dt = 0; } else say('箱子是空的', 'warn'); }
    else if (p.type === 'box' && a === 'xstop') p._drain = false;
    else if (p.type === 'gen' && (a === 'gon' || a === 'goff')) { if (a === 'goff') p.off = true; else delete p.off; p._gt = performance.now(); S.born[p.id] = p._gt; store.dirty(); fire('ui:toggle', { on: a === 'gon' }); say(`${pname(p)} ${a === 'gon' ? '開始生成' : '停止'}`); }
    else if (p.type === 'rocket' && (a === 'rkpos' || a === 'rkdir')) { p.mode = a === 'rkpos' ? 'pos' : 'dir'; S.aim = null; store.dirty(); fire('ui:toggle', { on: true }); }
    else if (p.type === 'rocket' && a === 'rkaim') { S.aim = { id: p.id }; say(p.mode === 'pos' ? '點地圖上要轟炸的位置（Esc 取消）' : '點地圖決定發射方向（Esc 取消）'); }
    else if (p.type === 'rocket' && a === 'rkaimx') S.aim = null;
    else if (p.type === 'monitor' && a === 'mnunlink') { p.link = null; store.dirty(); fire('clock:unlink', { p }); say(`${pname(p)} 解除綁定`); }
    else if (p.type === 'monitor' && a.startsWith('mw')) { p.when = a.slice(2); store.dirty(); fire('ui:toggle', { on: true }); }
    else if (p.type === 'monitor' && a === 'mntest') monSignal(p);
    else if (p.type === 'monitor' && (a === 'mn-' || a === 'mn+')) { p.n = clamp((p.n || 5) + (a === 'mn+' ? 1 : -1), 1, 99); store.dirty(); fire('ui:toggle', { on: a === 'mn+' }); }
    else if ((p.type === 'portal' || p.type === 'catapult') && a === 'poff') { const e = entryOf(p); e.off = !e.off; store.dirty(); fire('ui:toggle', { on: !e.off }); }
    else if (a === 'prog') say(PROG_HELP, 'help');
    else if (p.type === 'outlet' && a === 'oach') {
      if (!p.ach && !achHome().length) say('倉庫裡沒有已完成的電池可以派出', 'warn');
      else { p.ach = !p.ach; p._at = 0; p._sent = null; store.dirty(); fire('ui:toggle', { on: p.ach }); if (p.ach) say(`派發點 ${p.label}：派出已完成的電池`); }
    }
    else if (p.type === 'filt' && /^f[kyn]:/.test(a)) {
      const v = a.slice(3); if (a[1] === 'k') p.kind = v; else if (a[1] === 'y') { p.yes = v; if (p.no === v && v !== 'none') p.no = v === 'right' ? 'left' : 'right'; } else { p.no = v; if (p.yes === v && v !== 'none') p.yes = v === 'left' ? 'right' : 'left'; }
      store.dirty(); fire('ui:toggle', { on: true });
    }
    else if (p.type === 'comb' && a.startsWith('cbo:')) { p.out = a.slice(4); store.dirty(); }
    else if (p.type === 'comb' && a === 'cbx') combEject(p);
    else if (p.type === 'frame' && a.startsWith('fr:')) { p.rate = +a.slice(3); store.dirty(); fire('ui:toggle', { on: true }); }
    else if (p.type === 'frame' && a.startsWith('fo:')) { p.out = a.slice(3); store.dirty(); }
    else if (p.type === 'frame' && a === 'frx') frameEject(p);
    else if (p.type === 'beacon' && a.startsWith('bd:')) { p.dur = +a.slice(3); store.dirty(); fire('ui:toggle', { on: true }); }
    else if (p.type === 'beacon' && a.startsWith('bx:')) { p.out = a.slice(3); store.dirty(); }
    else if (p.type === 'beacon' && a === 'bout') beaconEject(p);
    else if (p.type === 'pad' && a.startsWith('pd:')) { p.off = a === 'pd:pass'; store.dirty(); fire('ui:toggle', { on: !p.off }); }
    else if (p.type === 'box' && a.startsWith('xg:')) { p.gate = a.slice(3); p._drain = false; store.dirty(); fire('ui:toggle', { on: p.gate === 'open' }); }
    else if (p.type === 'box' && a.startsWith('xr:')) { if (a === 'xr:flip') p.rxm = 'flip'; else delete p.rxm; store.dirty(); }
    else if (p.type === 'rail' && (a === 'railw-' || a === 'railw+')) { p.w = clamp(p.w + (a === 'railw+' ? 1 : -1), RAIL_MIN, Math.min(RAIL_MAX, st().grid.cols - p.x)); store.dirty(); fire('ui:toggle', { on: a === 'railw+' }); }
    else if (p.type === 'claw' && (a === 'clpa' || a === 'clpb')) { S.clawPick = { id: p.id, which: a.slice(3) }; say(a === 'clpa' ? '點平臺上要夾的位置（Esc 取消）' : '點平臺上要放的位置（Esc 取消）'); }
    else if (p.type === 'claw' && a === 'clpx') S.clawPick = null;
    else if (p.type === 'claw' && a.startsWith('cm:')) { p.mode = a.slice(3); store.dirty(); fire('ui:toggle', { on: p.mode !== 'off' }); }
    else if (p.type === 'claw' && a === 'clgo') { if (!clawStart(p)) say(p._st && p._st !== 'idle' ? `${pname(p)} 正在跑，等它回來` : '夾的位置下面沒有可以夾的東西', 'warn'); }
    else if (p.type === 'stand' && (a === 'sth-' || a === 'sth+')) { standHeight(p, standH(p) + (a === 'sth+' ? 1 : -1)); fire('ui:toggle', { on: a === 'sth+' }); }
    else if (p.type === 'det' && a === 'detrot') rotateDet(p);
    else if (p.type === 'det' && (a === 'detw-' || a === 'detw+')) { detResize(p, detLen(p) + (a === 'detw+' ? 1 : -1)); fire('ui:toggle', { on: a === 'detw+' }); }
    else if (p.type === 'fx' && (a === 'fxfw' || a === 'fxsnd')) { p.mode = a === 'fxsnd' ? 'snd' : 'fw'; p._step = 0; store.dirty(); fire('ui:toggle', { on: p.mode === 'snd' }); }
    else if (p.type === 'fx' && a.startsWith('fs:')) { p.snd = a.slice(3); p._step = 0; store.dirty(); triggerFx(p); }
    else if (p.type === 'fx' && a.startsWith('fp:')) { p.pitch = +a.slice(3); store.dirty(); triggerFx(p); }
    else if (p.type === 'fx' && a === 'fxtest') triggerFx(p);
    else if (p.type === 'gen' && a.startsWith('gx:')) { if (a === 'gx:flip') p.rxm = 'flip'; else delete p.rxm; store.dirty(); }
    else if (p.type === 'gen' && (a === 'gmrock' || a === 'gmfe' || a === 'gmfb')) { p._full = false; p.make = a === 'gmfe' ? 'fe' : a === 'gmfb' ? 'fb' : 'rock'; store.dirty(); fire('ui:toggle', { on: true }); }
    else if (p.type === 'boost' && a.startsWith('mul')) { p.mul = +a.slice(3); S.born[p.id] = performance.now(); store.dirty(); fire('ui:toggle', { on: p.mul >= 1 }); say(`${pname(p)} ${mulText(p.mul)}`); }
    else if (p.type === 'lift' && a.startsWith('ldir')) setLiftDir(p, a.slice(4));
    else if (p.type === 'lift' && a.startsWith('lw')) { const sp = liftSpan(p), mx = sp ? sp.max - sp.min + 1 : p.w, c0 = p.x + p.w / 2; p.w = a === 'lwmax' ? mx : clamp(p.w + (a === 'lw+' ? 2 : -2), 3, mx); p.x = Math.round(c0 - p.w / 2); clampLift(p); S.born[p.id] = performance.now(); store.dirty(); }
    else if (p.type === 'clock' && /^c(unlink|dur|run|pause|reset|ack)/.test(a)) clockAct(p, a);
    else if (a.startsWith('dir')) setDir(p, +a.slice(3));
    else if (a === 'link') setLinkMode(true, p.id);
    else if (a === 'unlink') setLinkMode(false);
    else if (a.startsWith('unload')) unload(p, +a.slice(6));
  });

  /* ---------- 倉庫 ---------- */
  // 電池在充電座上：頭尾變金色。正在充電（格子是 active）就把下一格換成藍色亂碼，跟充電座裡的電池同步
  function chargeSeed(t) {
    const so = slotOf(t.id);
    return so && so.sl.state === 'active' && !store.full(t) ? so.i * 31 + so.c.x : null;
  }
  function markCharging(bat, t) {
    bat.classList.add('slot');
    const seed = chargeSeed(t); if (seed == null) return;
    const e = bat.querySelectorAll('b,i')[store.level(t)]; if (!e) return;
    const b = document.createElement('b'); b.className = 'chg'; b.dataset.seed = seed; b.textContent = reduced ? '|' : garbChar(seed, performance.now());
    e.replaceWith(b);
  }
  function batSpan(t) {
    const lv = store.level(t), full = store.full(t);
    const sp = document.createElement('span');
    sp.className = 'bat' + (full ? ' full' : ''); sp.setAttribute('aria-label', `${lv * 10}%`);
    const a = document.createElement('span'); a.textContent = '['; sp.append(a);
    for (let i = 0; i < 10; i++) { const e = document.createElement(i < lv ? 'b' : 'i'); e.textContent = '|'; sp.append(e); }
    const z = document.createElement('span'); z.textContent = ']l'; sp.append(z);
    return sp;
  }
  function mk(tag, cls, text, data) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (tag === 'button') el.type = 'button';
    if (data) Object.assign(el.dataset, data);
    if (text != null) setText(el, text);
    return el;
  }
  const LOC = { stand: '展示架', box: '箱子裡', scene: '場上', slot: '座上', pending: '待開始', active: '進行中' };
  // 剩下多久：3d / 5h / 40m / 過期
  function dueLeft(t) {
    if (!t.due) return null;
    const ms = Date.parse(t.due) - Date.now(), m = Math.floor(Math.abs(ms) / 60000);
    if (ms <= 0) return { text: '過期', cls: 'late' };
    const text = m >= 2880 ? `${Math.floor(m / 1440)}d` : m >= 120 ? `${Math.floor(m / 60)}h` : `${m}m`;
    return { text, cls: ms < 86400e3 ? 'soon' : '' };
  }
  const localDT = iso => { const d = new Date(iso), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  function bangEl(tag, n, cls, data) {
    const el = mk(tag, 'bang ' + (cls || '') + (n ? '' : ' none'), null, data);
    el.textContent = n ? bangs(n) : '!';
    return el;
  }
  function checkbox(on, act, k, label) {
    const ck = mk('button', 'ck', on ? '[v]' : '[ ]', { act, k });
    ck.setAttribute('role', 'checkbox'); ck.setAttribute('aria-checked', on);
    if (label) ck.setAttribute('aria-label', label);
    return ck;
  }
  // 派送按鈕左邊的「→A」：點一下換下一個派發點
  function withOutlet(t, ach, el) {
    const os = outlets(); if (ach || os.length < 2) return el;
    const o = outletOf(t), wrap = mk('span', 'act');
    const b = mk('button', 'oc', '→' + o.label, { act: 'outlet', k: t.id + 'outlet' });
    b.title = `派發點 ${o.label}（點一下換）`; b.setAttribute('aria-label', `派發點 ${o.label}，點一下換`);
    wrap.append(b, el); return wrap;
  }
  function renderWarehouse() {
    const T = store.state.tasks.filter(t => !t.fake), set = store.state.settings;
    const OS = outlets(), multi = OS.length > 1;
    const sig = [S.tab, (store.state.lost || []).map(c => c.id).join(), S.tab === 'stats' ? Math.floor(Date.now() / 1000) + (S.statAsk || '') : '', [...S.open].join(), S.sel ? S.sel.id : '', S.delConfirm || '', set.smart, Math.floor(Date.now() / 60000), OS.map(o => o.id + o.label).join(),
      T.map(t => [t.id, t.title, t.pri, t.auto, t.due, t.done, t.achievedAt, batteryWhere(t), chargeSeed(t), multi ? (outletOf(t) || {}).id : '', t.subs.map(sb => sb.id + sb.title + sb.pri + sb.done + subWhere(t, sb)).join()].join('~')).join('\n')].join('|');
    if (sig === S.whSig) return;
    S.whSig = sig;
    const live = T.filter(t => !t.achievedAt), ach = T.filter(t => t.achievedAt);
    for (const b of document.querySelectorAll('#wh [data-tab]')) {
      b.classList.toggle('on', b.dataset.tab === S.tab);
      setText(b, b.dataset.tab === 'tasks' ? `任務 ${live.length}` : b.dataset.tab === 'stats' ? '成就' : `完成 ${ach.length}`);
    }
    $('cmd').hidden = S.tab !== 'tasks';
    const sb_ = $('smartBtn'); sb_.classList.toggle('on', set.smart); sb_.setAttribute('aria-pressed', set.smart);
    const ul = $('whList');
    ul.classList.toggle('multi', multi && S.tab === 'tasks');
    // 重建前記住輸入中的內容與焦點
    const vals = {}; for (const inp of ul.querySelectorAll('input[data-k]')) if (inp.type !== 'datetime-local') vals[inp.dataset.k] = inp.value;
    const fa = document.activeElement, fk = fa && ul.contains(fa) ? fa.dataset.k : null, fsel = fk && fa.type === 'text' ? fa.selectionStart : null;
    ul.textContent = '';
    if (S.tab === 'stats') { renderStats(ul); return; }
    const dueOf = t => (t.due ? Date.parse(t.due) : Infinity);
    const list = S.tab === 'tasks'
      ? live.slice().sort((a, b) => store.pri(b) - store.pri(a) || dueOf(a) - dueOf(b) || (a.createdAt < b.createdAt ? -1 : 1))
      : ach.slice().sort((a, b) => (a.achievedAt < b.achievedAt ? 1 : -1));
    if (S.tab === 'ach') renderLost(ul);
    if (!list.length && !(S.tab === 'ach' && lostCubes().length)) ul.append(mk('li', 'empty', S.tab === 'tasks' ? '' : '—'));
    const blank = () => mk('span', '', '');
    for (const t of list) {
      const li = mk('li', 'task' + (S.sel && S.sel.id === t.id ? ' sel' : ''), null, { id: t.id });
      const row = mk('div', 'trow');
      const open = S.open.has(t.id), solo = !t.subs.length;
      const ach = S.tab === 'ach', w = batteryWhere(t), dl = ach ? null : dueLeft(t);
      const bat = batSpan(t); if (w === 'slot') markCharging(bat, t);
      if (!ach && store.full(t)) { bat.classList.add('qa'); bat.title = '點兩下移到完成'; }   // 在充電座上：頭尾金色，充電中跟充電座同步閃
      const ttl = mk('button', 'ttl' + (S.delConfirm === t.id ? ' del' : ''), t.title, { act: 'open', k: t.id + 'open', del: t.id });
      ttl.title = t.title; ttl.setAttribute('aria-expanded', open);
      // 沒有子任務：第一格就是完成勾選；有子任務：「 + 」「 - 」，跟 [ ] 一樣寬
      row.append(solo ? checkbox(t.done, 'tdone', t.id + 'tdone', `完成 ${t.title}`) : mk('span', 'lead dim', open ? ' - ' : ' + '),
        bat, ttl,
        ach ? blank() : solo ? bangEl('button', t.pri, '', { act: 'tpri', k: t.id + 'tpri' }) : bangEl('span', store.pri(t), 'ro'),
        dl ? mk('span', 'due ' + dl.cls, dl.text) : blank(),
        withOutlet(t, ach, ach ? (w === 'home' ? blank() : mk('span', 'loc', LOC[w])) : w === 'slot' ? blank() : w === 'home' ? mk('button', 'br sm', '派送', { act: 'send', k: t.id + 'send' }) : mk('span', 'loc', LOC[w])));
      if (solo && !ach) row.children[3].setAttribute('aria-label', `優先度 ${t.pri}`);
      li.append(row);
      if (open) {
        const box = mk('div', 'subs');
        for (const sb of t.subs) {
          const sw = subWhere(t, sb);
          const r = mk('div', 'srow' + (sb.done ? ' done' : ''), null, { sub: sb.id });
          // 點子任務名稱：多一個驚嘆號，到三個後歸零；右鍵刪除
          const nm = mk('button', 'stl' + (S.delConfirm === sb.id ? ' del' : ''), sb.title, { act: 'spri', k: sb.id + 'pri', del: sb.id });
          nm.title = sb.title; nm.setAttribute('aria-label', `${sb.title}，優先度 ${sb.pri}`);
          r.append(blank(), checkbox(sb.done, 'sdone', sb.id + 'ck', sb.title), nm,
            bangEl('button', sb.pri, '', { act: 'spri', k: sb.id + 'pri2' }),
            sb.spent ? mk('span', 'due', fmt(sb.spent)) : blank(),
            sw === 'home' ? (sb.done || ach ? blank() : mk('button', 'br sm', '派送', { act: 'ssend', k: sb.id + 'send' })) : mk('span', 'loc', LOC[sw]));
          r.children[3].tabIndex = -1; r.children[3].setAttribute('aria-hidden', 'true');
          box.append(r);
        }
        const add = mk('form', 'addsub', null, { act: 'add' });
        const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = '子任務'; inp.dataset.k = t.id + 'add'; inp.setAttribute('aria-label', `新增 ${t.title} 的子任務`); inp.maxLength = 300;
        add.append(blank(), mk('span', 'lead dim', ' + '), inp); box.append(add);
        if (!ach) {
          const opt = mk('div', 'opts');
          const byS = store.state.settings.smart && !!t.due;
          const au = mk('button', 'br sm' + (t.auto || byS ? ' on' : ''), byS ? '自動（智能）' : '自動', { act: 'auto', k: t.id + 'auto' }); au.setAttribute('aria-pressed', t.auto || byS);
          if (byS) au.disabled = true;
          const due = document.createElement('input'); due.type = 'datetime-local'; due.className = 'duein'; due.dataset.k = t.id + 'due'; due.dataset.act = 'due';
          due.setAttribute('aria-label', `${t.title} 截止時間`); if (t.due) due.value = localDT(t.due);
          opt.append(blank(), au, mk('span', 'dim', '截止'), due);
          if (t.due) opt.append(mk('button', 'br sm', '清除', { act: 'nodue', k: t.id + 'nodue' }));
          box.append(opt);
        }
        li.append(box);
      }
      ul.append(li);
    }
    for (const inp of ul.querySelectorAll('input[data-k]')) if (vals[inp.dataset.k] != null) inp.value = vals[inp.dataset.k];
    if (fk) { const f = ul.querySelector(`[data-k="${CSS.escape(fk)}"]`); if (f) { f.focus({ preventScroll: true }); if (fsel != null && f.setSelectionRange) try { f.setSelectionRange(fsel, fsel); } catch (_) { /* ignore */ } } }
  }
  function toggleSub(t, sb) {
    if (sb.done) { sb.done = false; sb.doneAt = null; fire('sub:undone', { task: t, sub: sb }); store.log('undone', t.id, sb.id); store.dirty(); revert(t); return; }
    const so = slotOf(t.id);
    const cap = st().items.find(i => i.kind === 'sub' && i.task === t.id && i.sub === sb.id);
    if (cap) removeItem(cap);
    finishSub(t, sb, so && so.sl.sub === sb.id ? so.c : null, so ? so.i : -1);
  }
  function deleteTask(t) {
    for (const it of st().items.filter(i => i.task === t.id)) removeItem(it);
    for (const c of chargers()) { let hit = false; c.slots.forEach((x, i) => { if (x && x.task === t.id) { c.slots[i] = null; hit = true; } }); if (hit) compact(c); }
    if (S.evict && S.evict.task === t.id) S.evict = null;
    store.state.tasks = store.state.tasks.filter(x => x !== t);
    S.open.delete(t.id); store.log('delete', t.id); fire('task:delete', { task: t });
    say(`刪除 ${t.title}`);
  }
  $('whList').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const li = b.closest('li'), t = li && store.task(li.dataset.id); if (!t) return;
    const r = b.closest('[data-sub]'), sb = r ? store.sub(t, r.dataset.sub) : null;
    switch (b.dataset.act) {
      case 'open': if (S.open.has(t.id)) S.open.delete(t.id); else S.open.add(t.id); break;
      case 'send': dispatchBattery(t); break;
      case 'outlet': { const os = outlets(), cur = outletOf(t), nx = os[(os.indexOf(cur) + 1) % os.length]; t.outlet = nx.id; store.dirty(); say(`${t.title} 之後從派發點 ${nx.label} 出發`); break; }
      case 'tdone': { const so = slotOf(t.id); if (so && so.sl.state === 'active' && !so.sl.sub) { t.spent = (t.spent || 0) + Date.now() - so.sl.startedAt; so.sl.state = null; so.sl.startedAt = null; } }
        t.done = !t.done; fire(t.done ? 'task:full' : 'task:revert', { task: t }); S.flash[t.id] = { from: 0, until: performance.now() + 700 }; store.log(t.done ? 'done' : 'undone', t.id); store.dirty(); revert(t); break;
      case 'sdone': if (sb) toggleSub(t, sb); break;
      case 'ssend': if (sb) dispatchSub(t, sb, false); break;
      case 'tpri': t.pri = (t.pri + 1) % 4; store.dirty(); break;
      case 'spri': if (sb) { sb.pri = (sb.pri + 1) % 4; store.dirty(); } break;
      case 'auto': t.auto = !t.auto; t._acc = 0; store.dirty(); fire('ui:toggle', { on: t.auto }); say(`${t.title} 自動派發 ${t.auto ? '開' : '關'}`); break;
      case 'nodue': t.due = null; store.dirty(); break;
    }
  });
  $('whList').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.closest('form[data-act="add"]'); if (!f) return;
    const t = store.task(f.closest('li').dataset.id), inp = f.querySelector('input');
    if (!t) return;
    const n = store.addSubs(t, expand(inp.value.split(/[,，、]/)));
    inp.value = ''; if (n) fire('sub:create', { task: t, n });
    say(n ? `${t.title} +${n}` : '沒有新增（空的或重複）', n ? 'ok' : 'warn');
    revert(t);
    S.whSig = '';
  });
  for (const b of document.querySelectorAll('#wh [data-tab]')) b.addEventListener('click', () => { S.tab = b.dataset.tab; });
  // 清單會一直重畫，所以自己算兩下（同一個任務、350ms 內）
  $('whList').addEventListener('pointerdown', e => {
    const b = e.button === 0 && e.target.closest('.bat.qa'), li = b && b.closest('li[data-id]'); if (!li) return;
    const id = li.dataset.id, now = performance.now(), q = S.qaTap;
    if (q && q.id === id && now - q.t < 350) { S.qaTap = null; e.preventDefault(); quickAchieve(store.task(id)); }
    else S.qaTap = { id, t: now };
  });
  // 成就：重置要按兩次（3 秒內）
  $('whList').addEventListener('click', e => {
    const cb = e.target.closest('button[data-act="cubeout"]'); if (cb) { sendCube(cb.dataset.k); S.whSig = null; return; }
    const b = e.target.closest('button[data-act="sreset"]'); if (!b) return;
    const k = b.dataset.k, now = performance.now();
    if (S.statAsk === k && now - S.statAskT < 3000) { const ss = stats(); ss[k] = 0; ss.since[k] = new Date().toISOString(); S.statAsk = null; store.dirty(); fire('ui:toggle', { on: false }); say('已重置'); }
    else { S.statAsk = k; S.statAskT = now; }
    S.whSig = null;
  });
  $('whList').addEventListener('pointerover', e => { const li = e.target.closest('li[data-id]'); S.whHover = li ? li.dataset.id : null; });
  $('whList').addEventListener('pointerleave', () => { S.whHover = null; });
  function deleteSub(t, sb) {
    const so = slotOf(t.id); if (so && so.sl.sub === sb.id) { so.sl.sub = null; so.sl.state = null; }
    for (const it of st().items.filter(i => i.kind === 'sub' && i.sub === sb.id)) removeItem(it);
    t.subs = t.subs.filter(x => x !== sb); store.dirty(); fire('sub:delete', { task: t, sub: sb }); revert(t);
    say(`刪除 ${t.title} · ${sb.title}`);
  }
  // 右鍵任務或子任務名稱：第一次變紅，3 秒內再按一次就刪除
  $('whList').addEventListener('contextmenu', e => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    e.preventDefault();
    const t = store.task(b.closest('li').dataset.id); if (!t) return;
    const id = b.dataset.del, sb = id === t.id ? null : store.sub(t, id);
    if (S.delConfirm === id) { S.delConfirm = null; if (sb) deleteSub(t, sb); else deleteTask(t); return; }
    S.delConfirm = id;
    say(`再按一次右鍵刪除 ${sb ? t.title + ' · ' + sb.title : t.title}`, 'warn');
    setTimeout(() => { if (S.delConfirm === id) S.delConfirm = null; }, 3000);
  });
  $('whList').addEventListener('change', e => {
    const inp = e.target.closest('input[data-act="due"]'); if (!inp) return;
    const t = store.task(inp.closest('li').dataset.id); if (!t) return;
    const ms = inp.value ? Date.parse(inp.value) : NaN;
    t.due = isNaN(ms) ? null : new Date(ms).toISOString(); store.dirty();
    if (t.due) say(`${t.title} 截止 ${inp.value.replace('T', ' ')}`);
  });
  function setSmart(v) { const set = store.state.settings; set.smart = v; store.dirty(); fire('ui:toggle', { on: v }); say(`智能模式 ${v ? '開：越接近截止派得越快' : '關'}`); }
  $('smartBtn').addEventListener('click', () => setSmart(!store.state.settings.smart));
  function setMenu(v) { $('menuList').hidden = !v; $('menuBtn').setAttribute('aria-expanded', v); if (v) for (const b of $('menuList').querySelectorAll('button')) scramble(b, null, { dur: 300 }); }
  $('menuBtn').addEventListener('click', () => { fire('ui:menu'); setMenu($('menuList').hidden); });
  function syncAudioBtns() {
    const set = store.state.settings;
    for (const [id, on] of [['musicBtn', set.music], ['sfxBtn', set.sfx]]) { $(id).classList.toggle('on', on); $(id).setAttribute('aria-pressed', on); }
    for (const el of document.querySelectorAll('.vol')) el.classList.toggle('off', !(el.dataset.k === 'musicVol' ? set.music : set.sfx));
  }
  $('musicBtn').addEventListener('click', () => {
    const set = store.state.settings; set.music = !set.music; store.dirty();
    WS.audio.setMusic(set.music); fire('ui:toggle', { on: set.music }); syncAudioBtns();
    say(`音樂 ${set.music ? '開' : '關'}`);
  });
  $('sfxBtn').addEventListener('click', () => {
    const set = store.state.settings; set.sfx = !set.sfx; store.dirty();
    WS.audio.sfxOn = set.sfx; fire('ui:toggle', { on: set.sfx }); syncAudioBtns();
    say(`音效 ${set.sfx ? '開' : '關'}`);
  });
  // 音量滑桿：[||||||....] 十格，點、拖、方向鍵都可以調
  function drawVol(el) {
    const set = store.state.settings, v = set[el.dataset.k], n = Math.round(v * 10);
    el.textContent = '';
    el.append('[');
    for (let i = 0; i < 10; i++) { const e = document.createElement(i < n ? 'b' : 'i'); e.textContent = '|'; e.style.fontStyle = 'normal'; el.append(e); }
    el.append(']');
    const pct = document.createElement('em'); pct.textContent = Math.round(v * 100); el.append(pct);
    el.setAttribute('aria-valuenow', Math.round(v * 100));
    el.classList.toggle('off', !(el.dataset.k === 'musicVol' ? set.music : set.sfx));
  }
  function setVol(el, v, preview) {
    const set = store.state.settings, k = el.dataset.k;
    v = Math.round(clamp(v, 0, 1) * 10) / 10;
    if (v === set[k]) return;
    set[k] = v; store.dirty(); drawVol(el);
    WS.audio.setVolume(set.musicVol, set.sfxVol);
    if (preview && k === 'sfxVol') fire('ui:preview');
  }
  for (const el of document.querySelectorAll('.vol')) {
    const at = e => { const bars = el.querySelectorAll('b,i'), a = bars[0].getBoundingClientRect(), z = bars[9].getBoundingClientRect(); return (e.clientX - a.left) / (z.right - a.left); };
    el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } el._drag = true; setVol(el, Math.ceil(at(e) * 10) / 10, true); });
    el.addEventListener('pointermove', e => { if (el._drag) setVol(el, Math.ceil(at(e) * 10) / 10, true); });
    el.addEventListener('pointerup', () => { el._drag = false; });
    el.addEventListener('keydown', e => {
      const v = store.state.settings[el.dataset.k];
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); setVol(el, v + 0.1, true); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); setVol(el, v - 0.1, true); }
    });
  }
  const drawVols = () => { for (const el of document.querySelectorAll('.vol')) drawVol(el); };
  WS.audio.setVolume(store.state.settings.musicVol, store.state.settings.sfxVol);
  WS.audio.sfxOn = store.state.settings.sfx;
  WS.audio.setMusic(store.state.settings.music);
  syncAudioBtns(); drawVols();
  // 用事件發生當下的路徑判斷：音量條按下去會重畫，被按的那一格已經不在畫面上，closest 會找不到選單
  const inPath = (e, sel) => e.composedPath().some(n => n instanceof Element && n.matches(sel));
  document.addEventListener('pointerdown', e => { if (!$('menuList').hidden && !inPath(e, '#menu')) setMenu(false); });
  // 任務面板收合：收起來只剩一條直的「« 倉庫」，場景變寬
  function setFold(v, quiet) {
    if (store.state.settings.whFold !== v) { store.state.settings.whFold = v; store.dirty(); }
    document.body.classList.toggle('whc', v);
    const b = $('whFold'); b.setAttribute('aria-expanded', String(!v)); b.title = v ? '展開任務面板（\\）' : '收合任務面板（\\）';
    if (v) setText(b, '« 倉庫'); else setText(b, '»');
    if (!quiet) { fire('ui:toggle', { on: !v }); if (!v) { S.whSig = ''; } }
  }
  $('whFold').addEventListener('click', () => setFold(!store.state.settings.whFold));
  setFold(store.state.settings.whFold, true);

  /* ---------- 指令 ---------- */
  function expand(tokens) {
    const out = [];
    for (let tk of tokens) {
      tk = tk.trim(); if (!tk) continue;
      const m = tk.match(/^(\D*?)(\d+)\s*(?:-|~|\.\.)\s*(\D*?)(\d+)$/);
      if (m && (!m[3] || m[3] === m[1])) { const a = +m[2], b = +m[4]; if (b > a && b - a <= 60) { for (let n = a; n <= b; n++) out.push(m[1] + n); continue; } }
      out.push(tk);
    }
    return out;
  }
  function splitTS(arg) { const i = arg.search(/[:：]/); return i < 0 ? [arg.trim(), ''] : [arg.slice(0, i).trim(), arg.slice(i + 1).trim()]; }
  // 倉庫底下的輸入框只做一件事：新增任務（「任務: L1, L2」順便加子任務，結尾 ! 到 !!! 是優先度）
  function addFromInput(raw) {
    const line = raw.trim(); if (!line) return;
    let [head, tail] = splitTS(line), pri = 0;
    const m = head.match(/\s*(!{1,3})$/);
    if (m) { pri = m[1].length; head = head.slice(0, m.index).trim(); }
    const r = store.addTask(head, pri);
    if (r.status === 'empty') return;
    const t = r.task;
    const n = tail ? store.addSubs(t, expand(tail.split(/[,，、]/)), pri) : 0;
    if (r.status === 'created') fire('task:create', { task: t }); else if (n) fire('sub:create', { task: t, n });
    if (pri && !tail) t.pri = pri;
    if (n) revert(t);
    if (r.status === 'created') {
      // 新增的任務先留在倉庫，要用的時候再按「派送」
      S.open.add(t.id);
      return say(`+ ${t.title}${n ? ` · ${n} 子任務` : ''}`, 'ok');
    }
    if (n) return say(`${t.title} +${n}`, 'ok');
    say(`${t.title} 已經在任務裡`, 'warn');
  }
  // 寬度跟著打的字往右長
  const mctx = document.createElement('canvas').getContext('2d');
  function sizeCmd() {
    const inp = $('cmdIn');
    mctx.font = getComputedStyle(inp).font || `15px ${MONO}`;
    const max = Math.max(60, $('cmd').clientWidth - 30);
    inp.style.width = Math.round(clamp(mctx.measureText(inp.value).width + 18, 24, max)) + 'px';
  }
  $('cmdIn').addEventListener('input', sizeCmd);
  $('cmd').addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('cmdIn'), v = inp.value;
    inp.value = ''; sizeCmd();
    addFromInput(v);
    store.dirty();
  });

  /* ---------- 鍵盤 ---------- */
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.aim) { S.aim = null; say('取消瞄準'); return; }
    if (e.key === 'Escape' && S.liftPick) { setLiftPick(null); say('取消放升降機'); return; }
    if (e.key === 'Escape' && S.multi) { S.multi = null; return; }
    if (e.key === 'Escape') { if (!ctxMenu.hidden) hideCtx(); else if (!$('menuList').hidden) setMenu(false); else if (S.panel) closePanel(); else if (S.clawPick) S.clawPick = null; else if (S.link || S.linkMode) setLinkMode(false); else S.sel = null; return; }
    if (S.panel || e.target.closest('input,textarea,select')) return;
    if (e.key === 'Home') { centerView(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) { e.preventDefault(); undoScene(e.key === 'y' || e.key === 'Y' || e.shiftKey); return; }
    if (e.key === '\\' && !e.ctrlKey && !e.metaKey) { setFold(!store.state.settings.whFold); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'c' || e.key === 'C') && (S.multi || (S.sel && S.sel.kind === 'part'))) { if (!String(getSelection())) { e.preventDefault(); copyParts(); } return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'v' || e.key === 'V')) { e.preventDefault(); pasteParts(); return; }
    if (S.multi && (e.key === 'Delete' || (e.key === 'Backspace' && (e.target === document.body || e.target === stage)))) { e.preventDefault(); deleteMulti(); return; }
    if (e.key === 'Enter' && S.sel && S.sel.kind === 'part') { const p = st().parts.find(q => q.id === S.sel.id); if (p && p.type === 'text') { e.preventDefault(); editText(p); return; } }
    if ((e.key === 'r' || e.key === 'R') && S.sel && S.sel.kind === 'part') {
      const p = st().parts.find(q => q.id === S.sel.id);
      if (p && p.type === 'portal') { e.preventDefault(); rotatePortal(p); return; }
      if (p && p.type === 'det') { e.preventDefault(); rotateDet(p); return; }
      if (p && (p.type === 'charger' || p.type === 'outlet' || p.type === 'gen' || (p.type === 'box' && !sim.boxOutlet(st(), p)))) { e.preventDefault(); rotateOut(p); return; }
      if (p && p.type === 'lift') { e.preventDefault(); setLiftDir(p, p.dir === 'down' ? 'up' : 'down'); return; }
    }
    const s = st(), onStage = e.target === document.body || e.target === stage;
    if (S.sel && S.sel.kind === 'item' && (e.key === 'Delete' || (e.key === 'Backspace' && onStage))) { const it = s.items.find(i => i.id === S.sel.id); if (it) { removeItem(it); fire('item:delete', { it }); } S.sel = null; return; }
    const p = S.sel && S.sel.kind === 'part' ? s.parts.find(q => q.id === S.sel.id) : null;
    if (!p) return;
    if (e.key === 'Delete' || (e.key === 'Backspace' && onStage)) { deletePart(p); e.preventDefault(); }
    else if (p.type === 'motor' && e.key === 'ArrowRight') { setDir(p, 1); e.preventDefault(); }
    else if (p.type === 'motor' && e.key === 'ArrowLeft') { setDir(p, -1); e.preventDefault(); }
    else if (p.type === 'motor' && (e.key === ' ' || e.key === 'ArrowDown') && onStage) { setDir(p, 0); e.preventDefault(); }
  });

  /* ---------- 資料面板 ---------- */
  function openPanel() { const p = $('dataPanel'); p.hidden = false; S.panel = p; $('dpText').value = store.toJSON(true); setText($('dpMsg'), ''); p.querySelector('[data-close]').focus({ preventScroll: true }); }
  function closePanel() { if (S.panel) { S.panel.hidden = true; S.panel = null; } }
  $('dataBtn').addEventListener('click', () => { setMenu(false); openPanel(); });
  for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', closePanel);
  const dpMsg = t => scramble($('dpMsg'), t, { dur: 360 });
  function afterLoad() {
    WS.audio.setVolume(store.state.settings.musicVol, store.state.settings.sfxVol); WS.audio.sfxOn = store.state.settings.sfx; WS.audio.setMusic(store.state.settings.music); syncAudioBtns(); drawVols(); setFold(store.state.settings.whFold, true); if (S.edit) { S.edit = null; txtEd.hidden = true; } history.reset(); S.sel = null; S.ghosts = []; S.streaks = []; S.evict = null; S.ejectQ = []; S.whSig = S.inSig = S.cuiSig = ''; layout(); bornAll(performance.now()); }
  function applyJSON(txt) {
    try { store.import(txt); afterLoad(); store.save(); $('dpText').value = store.toJSON(true); dpMsg('已載入'); }
    catch (err) { dpMsg('無法載入：' + (err && err.message ? err.message : '格式錯誤')); }
  }
  let resetArm = 0;
  $('dataPanel').addEventListener('click', e => {
    const b = e.target.closest('button[data-dp]'); if (!b) return;
    const a = b.dataset.dp, txt = $('dpText').value;
    if (a === 'copy') {
      const fb = () => { $('dpText').select(); dpMsg('已選取，請按 Ctrl+C'); };
      try { navigator.clipboard.writeText(txt).then(() => dpMsg('已複製'), fb); } catch (_) { fb(); }
    } else if (a === 'dl') {
      try {
        const d = new Date(), p = n => String(n).padStart(2, '0');
        const url = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = `workstation-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        dpMsg('已下載（沒反應就用複製）');
      } catch (_) { dpMsg('這裡不能下載，請用複製'); }
    } else if (a === 'file') $('dpFile').click();
    else if (a === 'apply') applyJSON(txt);
    else if (a === 'reset') {
      if (Date.now() - resetArm < 3000) { resetArm = 0; store.reset(); afterLoad(); store.save(); $('dpText').value = store.toJSON(true); setText(b, '重設'); dpMsg('已重設'); }
      else { resetArm = Date.now(); setText(b, '再按一次重設'); setTimeout(() => setText(b, '重設'), 3000); }
    }
  });
  $('dpFile').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    f.text().then(t => { $('dpText').value = t; applyJSON(t); }, () => dpMsg('讀不到檔案'));
    e.target.value = '';
  });

  // HTML 按鈕 hover：亂碼波從游標往外擴散
  let lastBtn = null;
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const b = e.target.closest && e.target.closest('button.br, button.ttl');
    if (b === lastBtn) return;
    lastBtn = b; if (!b) return;
    const txt = b.dataset.t ?? b.textContent, n = [...txt].length, r = b.getBoundingClientRect();
    scramble(b, txt, { origin: Math.round(clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * n), dur: 360 });
  });

  /* ---------- 迴圈 ---------- */
  function bornAll(now) {
    const s = st();
    s.parts.forEach((p, i) => { S.born[p.id] = now + i * 45; });
    s.items.forEach((it, i) => { S.born[it.id] = now + 200 + i * 45; });
    chargers().forEach(c => c.slots.forEach((x, i) => { if (x) S.slotFx[c.id + i] = now + 300 + i * 60; }));
  }
  function tickSlots(now) {
    for (const c of chargers()) c.slots.forEach((sl, i) => {
      if (!sl || sl.state !== 'pending' || !sl.at || Date.now() - sl.at < 60000) return;
      const t = store.task(sl.task), sb = store.sub(t, sl.sub);
      slotAct(c, i, 'reject');
      say(`${t ? t.title : '?'} · ${sb ? sb.title : '?'} 一分鐘沒回應，先離開`);
    });
    // 充滿的電池在座上待一下就離開
    for (const c of chargers()) c.slots.forEach((sl, i) => {
      if (!sl || sl.sub || !store.full(store.task(sl.task))) return;
      if (!S.ejectQ.some(q => q.c === c.id && q.task === sl.task)) S.ejectQ.push({ c: c.id, task: sl.task, at: now + 1300 });
    });
    S.ejectQ = S.ejectQ.filter(q => {
      if (now < q.at) return true;
      const c = chargers().find(p => p.id === q.c); if (!c) return false;
      const i = c.slots.findIndex(x => x && x.task === q.task && !x.sub);
      if (i >= 0 && store.full(store.task(q.task))) unload(c, i);
      return false;
    });
  }
  function frame(now) {
    let dt = (now - S.last) / 1000; S.last = now;
    if (dt > 1) dt = 1;
    if (dt > 0) {
      const kMax = st().parts.reduce((m, p) => (p.type === 'boost' ? Math.max(m, p.mul) : m), 1);
      const n = Math.min(160, Math.ceil(dt / (0.02 / Math.max(1, kMax / 3))));
      for (let i = 0; i < n; i++) sim.step(dt / n, ev);
      autoDispatch(dt);
      tickDetectors(now);
      tickStands(now);
      tickClaws(now);
      tickPads();
      tickBeacons(now);
      tickCombs(now);
      tickFrames(now);
    }
    updateOrigin();
    // 場景大小變了（面板收合、抽屜、視窗）：維持原本看著的中心
    if (S.vw !== S.kvW || S.vh !== S.kvH) keepView();
    if (S.edit) placeEditor();
    draw(now, dt);
    renderCards();
    if (!reduced) for (const el of $('whList').querySelectorAll('.bat b.chg')) { const ch = garbChar(+el.dataset.seed, now); if (el.textContent !== ch) el.textContent = ch; }
    if (now - S.uiT > 120) {
      S.uiT = now;
      tickSlots(now); tickClocks(); tickLifts(); tickBoxes(now); tickGens(now); tickAchOut(now); tickFakes(); tickUndo(); tickView();
      WS.marquee.tick($('whList').querySelectorAll('.ttl, .stl'), now);
      WS.marquee.tick(cui.querySelectorAll('.cn'), now);
      renderWarehouse(); renderInspector();
      for (const id in S.born) if (now - S.born[id] > 1500) delete S.born[id];
      for (const id in S.slotFx) if (now - S.slotFx[id] > 1500) delete S.slotFx[id];
      for (const id in S.flash) if (now > S.flash[id].until) delete S.flash[id];
    }
    if (now - S.tmT > 500) { S.tmT = now; for (const el of cui.querySelectorAll('.tm')) el.textContent = fmt(Date.now() - +el.dataset.since); }
    requestAnimationFrame(frame);
  }

  setInterval(() => { if (store._dirty) store.save(); }, 1000);
  addEventListener('pagehide', () => store.save());
  new ResizeObserver(() => { updateOrigin(); if (S.vw !== S.kvW || S.vh !== S.kvH) keepView(); }).observe(stage);
  addEventListener('resize', layout);

  layout();
  const t0 = performance.now();
  for (const p of st().parts) S.born[p.id] = t0 + 1e9;
  setTimeout(() => {
    document.body.classList.add('ready');
    for (const b of document.querySelectorAll('#bar button, #wh .tabs button')) scramble(b, null, { dur: 460 });
    bornAll(performance.now());
    for (const el of document.querySelectorAll('#whList .ttl')) scramble(el, null, { dur: 520 });
  }, reduced ? 0 : 300);
  requestAnimationFrame(frame);

  WS.app = { S, addFromInput, slotAct, dispatchBattery, dispatchSub, autoDispatch, connect, history, undoScene, editText, endEdit, setFold, addPart, template, hitTest, startLiftPick, liftPickBelt, boxRelease, boxSelect, copyParts, pasteParts, groupDrag, moveGroup };
})();
