'use strict';
/*
  時鐘的外觀：21×5 的外框，裡面是三列高的七段數字。純畫面，不碰資料。
  render(add, x, y, C, id, seed, now)
    add(x, y, ch, tone, k, main, w) → 回傳那一格（可以標 keep：選中時不變金色）
    C 是要顯示的狀態：{ sec, label, tone, run, done, count, frac, paused, urgent, endAt, since }
      sec = null 時顯示 --:--；count 表示倒數（下框是進度條），否則是同步（下框是每秒掃過的光）
*/
(() => {
  const { cells, garbChar, reduced } = WS;
  const W = 21, H = 5, DX = [2, 6, 12, 16];
  const SEG = {
    0: [' _ ', '| |', '|_|'], 1: ['   ', '  |', '  |'], 2: [' _ ', ' _|', '|_ '], 3: [' _ ', ' _|', ' _|'], 4: ['   ', '|_|', '  |'],
    5: [' _ ', '|_ ', ' _|'], 6: [' _ ', '|_ ', '|_|'], 7: [' _ ', '  |', '  |'], 8: [' _ ', '|_|', '|_|'], 9: [' _ ', '|_|', ' _|'], '-': ['   ', ' _ ', '   ']
  };
  // MMSS；超過一小時改成 HHMM
  function digits(sec) {
    if (sec == null) return { d: '----', h: false };
    const p2 = n => String(Math.min(99, n)).padStart(2, '0');
    return sec >= 3600 ? { d: p2(Math.floor(sec / 3600)) + p2(Math.floor(sec / 60) % 60), h: true } : { d: p2(Math.floor(sec / 60)) + p2(sec % 60), h: false };
  }
  // 數字變了：記下每一位從什麼變成什麼；同時變好幾位時從右邊開始一位一位翻（像里程表進位）
  const anim = new Map();
  function flip(id, d, now) {
    let a = anim.get(id);
    if (!a) anim.set(id, a = { d, prev: d.split(''), t: [-1e9, -1e9, -1e9, -1e9] });
    if (a.d !== d) {
      let k = 0;
      for (let i = 3; i >= 0; i--) if (a.d[i] !== d[i]) { a.prev[i] = a.d[i]; a.t[i] = now + k * 90; k++; }
      a.d = d;
    }
    return a;
  }
  const phase = (C, wall) => (((C.count ? C.endAt - wall : wall - C.since) % 1000) + 1000) % 1000;
  function render(add, x0, y0, C, id, seed, now) {
    const D = digits(C.sec), A = flip(id, D.d, now), wall = Date.now();
    const blink = C.done && !reduced && Math.floor(now / 400) % 2;
    const fr = C.done ? (blink ? 'yellow' : 'gold') : C.run ? (C.count ? 'text' : 'blue') : 'text';
    // 上框：中間嵌標籤，放不下就截斷加 …
    const lab = cells(' ' + C.label + (D.h ? ' · 時:分' : '') + ' '), room = W - 4;
    let lw = 0; const lc = [];
    if (lab.reduce((a, q) => a + q.w, 0) <= room) for (const q of lab) { lc.push(q); lw += q.w; }
    else { for (const q of lab) { if (lw + q.w > room - 2) break; lc.push(q); lw += q.w; } lc.push({ ch: '…', w: 1 }, { ch: ' ', w: 1 }); lw += 2; }
    for (let x = 0; x < W; x++) if (x < 2 || x >= 2 + lw) add(x0 + x, y0, x === 0 || x === W - 1 ? '+' : '-', fr, 0.7, true);
    let lx = 2; for (const q of lc) { add(x0 + lx, y0, q.ch, C.done ? 'gold' : C.run ? (C.count ? 'hi' : 'blue') : 'text', 0.85, false, q.w); lx += q.w; }
    for (let y = 1; y < H - 1; y++) { add(x0, y0 + y, '|', fr, 0.7, true); add(x0 + W - 1, y0 + y, '|', fr, 0.7, true); }
    // 下框：倒數時是剩餘進度條；同步執行中是一道每秒掃過一次的光（跟秒數同步）
    const inner = W - 2;
    let head = -1, fill = -1;
    if (C.count && (C.run || C.paused)) fill = Math.round(C.frac * inner);
    if (C.run && !reduced) { const ph = phase(C, wall) / 1000; head = Math.floor((C.count ? 1 - ph : ph) * inner); }
    for (let x = 0; x < W; x++) {
      const e = x === 0 || x === W - 1, j = x - 1;
      let ch = e ? '+' : '-', tone = fr, k = 0.7;
      if (!e && fill >= 0) { if (j < fill) { ch = '='; tone = C.urgent ? 'yellow' : 'hi'; k = 0.75; } else k = 0.4; }
      if (!e && head >= 0 && !C.count) { const dist = head - j; if (dist >= 0 && dist < 4) { ch = dist ? '=' : garbChar(seed + j, now); tone = 'blue'; k = 1 - dist * 0.22; } }
      if (!e && C.count && C.run && j === fill - 1 && !reduced) { ch = garbChar(seed + j, now); tone = C.urgent ? 'yellow' : 'hi'; k = 1; }
      add(x0 + x, y0 + H - 1, ch, tone, k, true);
    }
    // 數字：沒亮的段落淡淡地留著（像真的七段顯示器），變化時由上往下一列一列亂碼翻過去，翻完亮一下
    for (let i = 0; i < 4; i++) {
      const nw = SEG[A.d[i]] || SEG['-'], od = SEG[A.prev[i]] || SEG['-'];
      for (let r = 0; r < 3; r++) for (let cc = 0; cc < 3; cc++) {
        const q = reduced ? 9 : (now - A.t[i] - r * 55) / 200, X = x0 + DX[i] + cc, Y = y0 + 1 + r;
        let ch, tone = C.tone, k = C.run || C.done ? 1 : 0.8;
        if (q < 0) ch = od[r][cc];
        else if (q < 1) { ch = od[r][cc] !== ' ' || nw[r][cc] !== ' ' ? garbChar(seed + i * 31 + r * 7 + cc, now) : ' '; tone = C.tone === 'blue' ? 'blue' : 'hi'; }
        else ch = nw[r][cc];
        if (q >= 1 && q < 3 && ch !== ' ') { tone = C.done ? tone : 'hi'; k = 1; }
        if (C.done) k = blink ? 1 : 0.4;
        if (ch === ' ') { const g = SEG[8][r][cc]; if (g !== ' ') { const c = add(X, Y, g, 'rain', 0.09); if (c) c.keep = true; } continue; }
        add(X, Y, ch, tone, k, true);
      }
    }
    // 冒號：執行中每半秒一明一暗
    const ck = C.run && !reduced ? (phase(C, wall) < 500 ? 1 : 0.3) : 0.6;
    add(x0 + 10, y0 + 2, '·', C.tone, ck, true); add(x0 + 10, y0 + 3, '·', C.tone, ck, true);
  }
  WS.clockface = { W, H, render, digits };
})();
