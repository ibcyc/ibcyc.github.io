// One simulation per canvas. Reset the buffers only when the grid changes.
function createRain({ ctx, MONO, rnd, clamp, col, nameVisible, RIPPLE_SPEED, RIPPLE_LIFE }) {
  let fs, cw, chh, oy0, cols, rows, n, mask, drops;
  const AFTER = 0.22;                          // how bright the rain stays once the name is up
  const pickTone = () => { const r = rnd(); return r < 0.6 ? 0 : r < 0.86 ? 1 : r < 0.93 ? 2 : 3; };
  let ch, inten, decay, resid, tone, tw, twp;  // rain, per cell
  function newDrop(y) {
    const sp = 0.5 + rnd() * 1.1;           // rows per second: slow, like light rain
    const len = 3 + rnd() * 6;              // bright trail length in rows
    return { y, last: Math.floor(y), sp, k: Math.log(20) / (len / sp), tone: pickTone() };
  }

  function layout(grid) {
    ({ fs, cw, chh, oy0, cols, rows, n, mask } = grid);
    ch = Array.from({ length: n }, () => (rnd() < 0.5 ? '0' : '1'));
    inten = new Float32Array(n);
    decay = new Float32Array(n).fill(1);
    resid = new Float32Array(n);
    tone = new Uint8Array(n);
    tw = new Float32Array(n);
    twp = new Float32Array(n);
    for (let i = 0; i < n; i++) { tw[i] = 0.3 + rnd() * 0.7; twp[i] = rnd() * 6.283; tone[i] = pickTone(); }
    drops = Array.from({ length: cols }, () => []);
    for (let c = 0; c < cols; c++) if (rnd() < 0.6) drops[c].push(newDrop(-rnd() * rows));
  }

  function update(dt) {
    for (let c = 0; c < cols; c++) {
      const list = drops[c];
      for (let d = list.length - 1; d >= 0; d--) {
        const D = list[d];
        D.y += D.sp * dt;
        const yi = Math.floor(D.y);
        for (let r = D.last + 1; r <= yi; r++) {
          if (r < 0 || r >= rows) continue;
          const i = r * cols + c;
          ch[i] = rnd() < 0.5 ? '0' : '1';
          inten[i] = 1; decay[i] = D.k; tone[i] = D.tone;
          resid[i] = Math.max(resid[i], 0.22 + rnd() * 0.16);   // leaves a faint digit behind
        }
        D.last = yi;
        if (D.y > rows + 2) list.splice(d, 1);
      }
      if (list.length < 3 && rnd() < dt * 0.25) {
        const lastY = list.length ? list[list.length - 1].y : Infinity;
        if (lastY > rows * 0.3) list.push(newDrop(-rnd() * 4));
      }
    }
    const fade = Math.exp(-0.16 * dt);
    for (let i = 0; i < n; i++) {
      if (inten[i] > 0.01) inten[i] *= Math.exp(-decay[i] * dt); else inten[i] = 0;
      if (resid[i] > 0.01) resid[i] *= fade; else resid[i] = 0;
    }
    for (let k = 0; k < n * dt * 0.012; k++) {
      const i = (rnd() * n) | 0;
      resid[i] = Math.max(resid[i], 0.12 + rnd() * 0.18);
      if (!inten[i]) tone[i] = pickTone();
    }
    for (let k = 0; k < n * dt * 0.05; k++) {
      const i = (rnd() * n) | 0;
      ch[i] = ch[i] === '0' ? '1' : '0';
    }
  }

  function draw(now, state, revealAt, ripples, maskStamp) {
    ctx.font = `${fs}px ${MONO}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const dim = state === 'rain' ? 1 : 1 - (1 - AFTER) * clamp((now - revealAt) / 1.4, 0, 1);
    const rings = ripples.length ? ripples.map(R => {
      const age = now - R.t0;
      return { x: R.x, y: R.y, rad: age * RIPPLE_SPEED, k: 0.32 * Math.pow(1 - age / RIPPLE_LIFE, 1.5) };
    }) : ripples;
    const SIG2 = 2 * (chh * 0.7) ** 2;
    for (let r = 0; r < rows; r++) {
      const y = r * chh + oy0;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (mask[i] === maskStamp) continue;
        // Shimmer never exceeds 1. Outside a ripple, skip cells that
        // cannot reach the original paint threshold even at peak light.
        if (!rings.length && Math.max(inten[i] * 0.7, resid[i]) * dim < 0.025) continue;
        if (nameVisible(i, now)) continue;
        const x = c * cw;
        // faint digits shimmer in and out; passing streams light them up (never glaring)
        const shimmer = 0.45 + 0.55 * Math.sin(now * tw[i] + twp[i]);
        let k = Math.max(inten[i] * 0.7, resid[i] * shimmer) * dim;
        for (const g of rings) {                 // a ripple lights the digits along its ring
          const dx = x + cw / 2 - g.x, dy = y + chh / 2 - g.y;
          if (Math.abs(dx) > g.rad + chh * 2 || Math.abs(dy) > g.rad + chh * 2) continue;
          const e = Math.hypot(dx, dy) - g.rad;
          if (e * e < SIG2 * 4) k = Math.max(k, g.k * Math.exp(-e * e / SIG2));
        }
        if (k < 0.025) continue;
        ctx.fillStyle = col(inten[i] > 0.92 ? 1 : tone[i], k);
        ctx.fillText(ch[i], x, y);
      }
    }
  }

  function glow(i, k) {
    resid[i] = Math.max(resid[i], k);
  }
  return { layout, update, draw, glow };
}
