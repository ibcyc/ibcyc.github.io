'use strict';
/*
  名稱太長、欄位放不下時，像車站的 LED 跑馬燈一樣一格一格往左跳（不是平滑滑動）。
  完整文字放在 el.dataset.t（setText／scramble 已經這樣存），這裡只改顯示的那一段。
  tick(elements, now)：每一小段時間呼叫一次。放得下的元素維持原樣。
*/
(() => {
  const { cells, reduced } = WS;
  const HOLD = 1400, STEP = 240, GAP = '   ';   // 開頭先停 1.4 秒，之後每 0.24 秒跳一格，頭尾之間空三格
  const state = new WeakMap();
  // 用實際像素寬度量（中文字在這個字型裡不一定剛好是兩個英數字寬，用格數算會誤判）
  const measure = document.createElement('canvas').getContext('2d');
  const textW = (el, t) => { measure.font = getComputedStyle(el).font; return measure.measureText(t).width; };
  // 可用的寬度：有 max-width（充電座卡片的名稱，平常是內容寬）就用上限；沒有就用欄位本身的寬
  function roomPx(el) {
    const mw = getComputedStyle(el).maxWidth;
    return mw.endsWith('px') ? parseFloat(mw) : el.clientWidth;
  }
  // 從第 off 個字開始，取剛好放得進 room 像素的一段
  function windowAt(el, cs, off, room) {
    measure.font = getComputedStyle(el).font;
    let s = '', w = 0;
    for (let k = 0; k < cs.length * 2; k++) {
      const c = cs[(off + k) % cs.length], cw = measure.measureText(c.ch).width;
      if (w + cw > room + 0.5) break;
      s += c.ch; w += cw;
    }
    return s;
  }
  function tick(els, now) {
    for (const el of els) {
      const full = el.dataset.t; if (full == null) continue;
      if (el._scUntil && now < el._scUntil) continue;
      const room = roomPx(el), need = textW(el, full);
      let m = state.get(el);
      if (reduced || need <= room + 0.5 || room < 16) {
        // 放得下（或使用者偏好減少動態）：顯示完整文字，交給 CSS 的省略號
        if (m) { state.delete(el); el.classList.remove('mq'); }
        if (el.textContent !== full && !(el._scUntil && now < el._scUntil)) el.textContent = full;
        continue;
      }
      if (!m || m.full !== full) { m = { full, loop: cells(full + GAP), t0: now }; state.set(el, m); el.classList.add('mq'); }
      const steps = Math.max(0, Math.floor((now - m.t0 - HOLD) / STEP));
      // 跑完一整圈回到開頭時再停一下
      if (steps >= m.loop.length) { m.t0 = now; }
      const txt = windowAt(el, m.loop, steps % m.loop.length, room);
      if (el.textContent !== txt) el.textContent = txt;
    }
  }
  WS.marquee = { tick };
})();
