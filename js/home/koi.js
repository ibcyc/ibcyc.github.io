// ══════════════════════════════════════════════════════════════════
//  Koi, swimming under the rain. Each one is painted into a fine grid of
//  its own, one character per cell: the body in round marks shaded from the
//  back to the flanks, the fins in thin strokes that follow their rays.
// ══════════════════════════════════════════════════════════════════
function createKoi({ ctx, MONO, rnd, TAU, hash01, clamp, lerp, GLYPH_HALO, nameVisible }) {
  let W, H, fs, cw, chh, cols, rows, kmask;
  const KOI_ON = true;                             // the koi: true shows them, false hides them
  const KOI_A = 0.62;                              // a little see-through: they are under the water
  const KOI_TYPES = [
    { base: [238, 234, 226], spot: [222, 70, 46], spots: 0.5 },   // white with red patches
    { base: [244, 186, 62], spot: [255, 224, 128], spots: 0.25 }, // gold, with paler patches
    { base: [196, 202, 210], spot: [236, 240, 246], spots: 0.3 }, // silver
  ];
  const SPINE_N = 24;
  const KOI_GAP = 30;                              // seconds between one koi arriving and the next
  const koi = [];
  let koiShy = null;
  let koiAt = Infinity, kfs = 8, kcw = 5, kch = 8, kL = 160;

  function layoutKoi(grid, textBounds) {
    ({ W, H, fs, cw, chh, cols, rows, kmask } = grid);
    koiShy = textBounds;
    kfs = Math.max(6, fs * 0.72);
    ctx.font = `${kfs}px ${MONO}`;
    kcw = ctx.measureText('0').width || kfs * 0.6;
    kch = kcw * 1.45;                               // close to square, so the fish keep their shape
    ctx.font = `${fs}px ${MONO}`;
    kL = clamp(Math.min(W, H) * 0.26, 90, 220);
    const want = W < 760 ? 2 : 3;
    while (koi.length < want) {
      const k = koi.length;
      koi.push({ type: KOI_TYPES[k], seed: 1 + k * 7.31, size: 1 - k * 0.12,
                 x: W * (0.25 + 0.5 * rnd()), y: H * (0.3 + 0.5 * rnd()), a: rnd() * TAU,
                 v: L0(k) * 0.3, w: 0, phase: rnd() * TAU, shown: false, target: null, targetT: 0, idle: 0, flee: 0, trail: [] });
    }
    koi.length = want;
    for (const f of koi) { f.x = clamp(f.x, 0, W); f.y = clamp(f.y, 0, H); f.trail = []; }
  }

  const L0 = k => kL * (1 - k * 0.12);
  const koiArrive = k => koiAt + k * KOI_GAP;      // red-and-white first, then gold, then silver
  // when its turn comes, a koi swims in from just beyond one edge of the screen
  function koiShow(f) {
    f.shown = true; f.leaving = false;
    const L = kL * f.size, side = Math.floor(rnd() * 4);
    const u = 0.15 + rnd() * 0.7;                  // where along that edge
    const out = L * 0.15;                          // the snout starts just out of sight
    if (side === 0) { f.x = -out; f.y = H * u; f.a = 0; }
    else if (side === 1) { f.x = W + out; f.y = H * u; f.a = Math.PI; }
    else if (side === 2) { f.x = W * u; f.y = -out; f.a = Math.PI / 2; }
    else { f.x = W * u; f.y = H + out; f.a = -Math.PI / 2; }
    f.a += (rnd() - 0.5) * 0.7;                    // not quite square to the edge
    // the body trails straight back behind it, off screen
    f.trail = [];
    for (let d = 0; d <= L * 1.3; d += 2) f.trail.push([f.x - Math.cos(f.a) * d, f.y - Math.sin(f.a) * d]);
    f.w = 0; f.v = L * 0.42; f.idle = 0; f.flee = 0;
    // swim well into the pond before choosing where to wander
    f.target = { x: clamp(f.x + Math.cos(f.a) * Math.min(W, H) * 0.45, L * 0.6, W - L * 0.6),
                 y: clamp(f.y + Math.sin(f.a) * Math.min(W, H) * 0.45, L * 0.6, H - L * 0.6) };
    f.targetT = 14;
  }

  function koiTarget(f) {
    const m = kL * 0.5;
    let tx = f.x, ty = f.y;
    for (let i = 0; i < 8 && Math.hypot(tx - f.x, ty - f.y) < Math.min(W, H) * 0.35; i++) {
      tx = m + rnd() * (W - 2 * m); ty = m + rnd() * (H - 2 * m);
    }
    f.target = { x: tx, y: ty };
    f.targetT = 8 + rnd() * 8;
  }

  // off to another page: each koi swims on the way it is facing until it is out of sight
  function koiLeave() {
    for (const f of koi) {
      if (!f.shown) continue;
      f.leaving = true; f.idle = 0; f.flee = 0;
      f.target = { x: f.x + Math.cos(f.a) * (W + H), y: f.y + Math.sin(f.a) * (W + H) };
      f.targetT = 60;
    }
  }
  // back Home: one still on its way out turns back into the pond; the others swim in again, one by one
  function koiReturn(now) {
    let k = 0;
    for (const f of koi) {
      if (f.leaving) { f.leaving = false; f.target = null; continue; }
      if (!f.shown) f.backAt = now + 0.4 + 1.2 * k++;
    }
  }

  // a click near a koi startles it: it darts away from the ripple
  function koiStartle(x, y, now) {
    if (now < koiAt) return;
    for (const f of koi) {
      if (!f.shown || f.leaving || Math.hypot(f.x - x, f.y - y) > kL * 1.3) continue;
      const a = Math.atan2(f.y - y, f.x - x);
      f.target = { x: clamp(f.x + Math.cos(a) * kL * 2.5, kL * 0.4, W - kL * 0.4),
                   y: clamp(f.y + Math.sin(a) * kL * 2.5, kL * 0.4, H - kL * 0.4) };
      f.targetT = 5; f.flee = 1.4; f.idle = 0;
    }
  }

  function updateKoi(dt, now, route) {
    if (now < koiAt) return;
    // none come in while another page is up
    koi.forEach((f, k) => { if (!f.shown && !route && now >= Math.max(koiArrive(k), f.backAt || 0)) koiShow(f); });
    for (const f of koi) {
      if (!f.shown) continue;
      const L = kL * f.size;
      if (f.leaving) {
        if (f.x < -L * 1.5 || f.x > W + L * 1.5 || f.y < -L * 1.5 || f.y > H + L * 1.5) { f.shown = false; f.leaving = false; continue; }
        f.targetT = 60;
      }
      if (!f.target || f.targetT <= 0) koiTarget(f);
      f.targetT -= dt; f.flee = Math.max(0, f.flee - dt);
      if (f.idle > 0) f.idle -= dt;
      const dx = f.target.x - f.x, dy = f.target.y - f.y, d = Math.hypot(dx, dy);
      if (d < L * 0.4) { f.target = null; if (rnd() < 0.35) f.idle = 1 + rnd() * 2.5; continue; }
      // turn gently toward where it is going, and slow down in a tight turn
      const diff = ((Math.atan2(dy, dx) - f.a) % TAU + TAU * 1.5) % TAU - Math.PI;
      // the turn rate is capped by speed, so it sweeps round in a wide arc instead of folding in half
      const turn = Math.min(f.flee > 0 ? 3.2 : 1.1, f.v / (L * (f.flee > 0 ? 0.8 : 1.3)));
      f.w += (clamp(diff * 1.8, -turn, turn) - f.w) * Math.min(1, dt * 3);
      f.w = clamp(f.w, -turn, turn);
      f.a += f.w * dt;
      let vT = f.idle > 0 ? L * 0.05 : L * (f.flee > 0 ? 1.6 : 0.42) * Math.min(1, d / L + 0.3);
      if (f.idle <= 0) vT = Math.max(vT, L * 0.2);   // never so slow that it pivots on the spot
      f.v += (vT - f.v) * Math.min(1, dt * (f.flee > 0 ? 4 : 1));
      f.x += Math.cos(f.a) * f.v * dt;
      f.y += Math.sin(f.a) * f.v * dt;
      f.phase += dt * (2.4 + f.v / L * 7);         // the tail beats faster when it hurries
      // the body follows the path the head took
      const last = f.trail[0];
      if (!last || Math.hypot(f.x - last[0], f.y - last[1]) > 1.5) {
        f.trail.unshift([f.x, f.y]);
        let len = 0;
        for (let i = 1; i < f.trail.length; i++) {
          len += Math.hypot(f.trail[i][0] - f.trail[i - 1][0], f.trail[i][1] - f.trail[i - 1][1]);
          if (len > L * 1.3) { f.trail.length = i + 1; break; }
        }
      }
    }
  }

  // points along the spine, head (s = 0) to tail tip (s = 1), with the tail swinging side to side
  function koiCurve(f) {
    const L = kL * f.size, pts = [];
    const tr = f.trail.length ? f.trail : [[f.x, f.y]];
    let i = 0, acc = 0;
    for (let j = 0; j < SPINE_N; j++) {
      const s = j / (SPINE_N - 1), want = s * L;
      while (i < tr.length - 1) {
        const seg = Math.hypot(tr[i + 1][0] - tr[i][0], tr[i + 1][1] - tr[i][1]);
        if (acc + seg >= want) break;
        acc += seg; i++;
      }
      let px, py;
      if (i < tr.length - 1) {
        const seg = Math.hypot(tr[i + 1][0] - tr[i][0], tr[i + 1][1] - tr[i][1]) || 1, u = (want - acc) / seg;
        px = tr[i][0] + (tr[i + 1][0] - tr[i][0]) * u; py = tr[i][1] + (tr[i + 1][1] - tr[i][1]) * u;
      } else {                                     // trail too short yet: carry on straight behind
        const e = tr[tr.length - 1], back = want - acc;
        px = e[0] - Math.cos(f.a) * back; py = e[1] - Math.sin(f.a) * back;
      }
      pts.push([px, py]);
    }
    // the swing: grows toward the tail
    const out = [];
    for (let j = 0; j < SPINE_N; j++) {
      const s = j / (SPINE_N - 1);
      const p0 = pts[Math.max(0, j - 1)], p1 = pts[Math.min(SPINE_N - 1, j + 1)];
      let tx = p1[0] - p0[0], ty = p1[1] - p0[1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const sw = L * 0.07 * (0.15 + s * s) * Math.sin(f.phase - s * 4.2);
      out.push([pts[j][0] - ty * sw, pts[j][1] + tx * sw]);
    }
    return out;
  }

  // half-width of the body at s: a rounded head, widest at the shoulders, a slim tail stem
  const TAIL_S = 0.8;                              // where the body ends and the tail fin begins
  // a blunt, rounded head (points ahead of the snout round off on their own), a full oval body,
  // a short tail stem, then the tail fin fanning out
  function koiWidth(s) {
    if (s < 0.14) { const u = 1 - s / 0.14; return 0.72 + 0.28 * Math.sqrt(1 - u * u); }
    if (s < 0.3) return 1;
    if (s < TAIL_S) return 1 - 0.66 * Math.pow((s - 0.3) / (TAIL_S - 0.3), 1.25);
    return 0.34 + 0.86 * Math.pow((s - TAIL_S) / (1 - TAIL_S), 0.9);
  }
  const smooth01 = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  // the patches: soft blobs fixed to the fish's own body, so they travel with it
  function koiSpot(f, s, v) {
    if (!f.blobs) {                                // a few round patches, the same every time for this fish
      let k = Math.round(f.seed * 1000);
      const R = () => hash01(k++ * 7919);
      f.blobs = [];
      const n = Math.round(2 + f.type.spots * 6);
      for (let i = 0; i < n; i++) f.blobs.push([0.04 + R() * 0.68, (R() * 2 - 1) * 0.8, 0.05 + R() * 0.08 * (0.6 + f.type.spots)]);
    }
    const wob = 0.025 * Math.sin(s * 40 + v * 7 + f.seed) ;   // ragged edges
    for (const [bs, bv, br] of f.blobs) {
      const ds = s - bs, dv = (v - bv) * 0.14;     // across the body counts in body lengths too
      if (ds * ds + dv * dv < (br + wob) * (br + wob)) return 1;
    }
    return 0;
  }
  const BODY_CH = '.oO0@', FIN_CH = ['-', '\\', '|', '/'];
  const rayCh = (dx, dy) => FIN_CH[Math.round(((Math.atan2(dy, dx) % Math.PI) + Math.PI) % Math.PI / (Math.PI / 4)) % 4];

  function drawKoi(now, pageP, maskStamp) {
    if (now < koiAt) return;
    ctx.font = `${kfs}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    koi.forEach((f, k) => {
      if (!f.shown) return;
      const L = kL * f.size, Wb = L * 0.14, sp = koiCurve(f);
      // tangents and normals along the spine
      const tan = sp.map((p, j) => {
        const a = sp[Math.max(0, j - 1)], b = sp[Math.min(SPINE_N - 1, j + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        return [dx / l, dy / l];
      });
      // pectoral fins: just behind the head, sweeping back and paddling
      const j0 = Math.round(0.24 * (SPINE_N - 1)), B = sp[j0], T0 = tan[j0];
      const flap = 0.35 + 0.25 * Math.sin(now * 3.1 + f.seed);
      const fins = [-1, 1].map(side => {
        const nx = -T0[1] * side, ny = T0[0] * side;               // out to this side
        const ox = B[0] + nx * Wb * 0.85, oy = B[1] + ny * Wb * 0.85;
        const out = 0.6 + flap * 0.5, len = Wb * 0.95;               // swept back toward the tail, paddling
        return { ox, oy, ex: ox + (nx * out + T0[0] * 0.8) * len, ey: oy + (ny * out + T0[1] * 0.8) * len, w: Wb * 0.32 };
      });
      // the eyes: at the edge of the head, as seen from above; a single cell each
      const je = Math.round(0.07 * (SPINE_N - 1)), E = sp[je], TE = tan[je], eo = koiWidth(0.07) * Wb * 0.72;
      const eyes = [[E[0] - TE[1] * eo, E[1] + TE[0] * eo], [E[0] + TE[1] * eo, E[1] - TE[0] * eo]];
      // the area to paint, on the koi's own fixed grid
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of sp) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      const pad = Wb * 3;
      const c0 = Math.floor((x0 - pad) / kcw), c1 = Math.ceil((x1 + pad) / kcw);
      const r0 = Math.floor((y0 - pad) / kch), r1 = Math.ceil((y1 + pad) / kch);
      for (let r = r0; r <= r1; r++) {
        const py = (r + 0.5) * kch;
        if (py < -kch || py > H + kch) continue;
        for (let c = c0; c <= c1; c++) {
          const px = (c + 0.5) * kcw;
          if (px < -kcw || px > W + kcw) continue;
          // nearest point on the spine: s along it, v across it (signed)
          let best = Infinity, bs = 0, bv = 0;
          for (let j = 0; j < SPINE_N - 1; j++) {
            const a = sp[j], b = sp[j + 1], ex = b[0] - a[0], ey = b[1] - a[1];
            const ll = ex * ex + ey * ey || 1;
            const u = clamp(((px - a[0]) * ex + (py - a[1]) * ey) / ll, 0, 1);
            const qx = a[0] + ex * u - px, qy = a[1] + ey * u - py, dd = qx * qx + qy * qy;
            if (dd < best) { best = dd; bs = (j + u) / (SPINE_N - 1); bv = (ex * (py - a[1]) - ey * (px - a[0])) / Math.sqrt(ll); }
          }
          const dist = Math.sqrt(best);
          const hw = Math.max(koiWidth(bs) * Wb, kch * 0.55);
          let chr = '', rgb = null, alpha = KOI_A;
          if (dist <= hw && bs < TAIL_S) {
            // body: brightest along the back, darker toward the flanks; small marks at the edge
            const v = bv / hw, shade = 1 - 0.45 * v * v;
            const spot = koiSpot(f, bs, v);
            const base = spot ? f.type.spot : f.type.base;
            rgb = base.map(x => Math.round(25 + (x - 25) * shade));
            const edge = (hw - dist) / kch;              // how far inside the outline, in cells
            chr = edge < 0.4 ? '.' : edge < 0.85 ? 'o' : shade > 0.88 ? '0' : shade > 0.7 ? 'O' : 'o';
            for (const e of eyes) if (Math.abs(px - e[0]) < kcw * 0.5 && Math.abs(py - e[1]) < kch * 0.5) { chr = '.'; rgb = [45, 45, 45]; }
          } else if (dist <= hw && bs >= TAIL_S) {
            // tail fin: thin strokes along its rays, with a notch cut into the end
            const u = (bs - TAIL_S) / (1 - TAIL_S), v = Math.abs(bv) / hw;
            const end = sp[SPINE_N - 1], tl = tan[SPINE_N - 1];
            const past = (px - end[0]) * tl[0] + (py - end[1]) * tl[1];     // beyond the last spine point
            if (past < kch * 0.4 && !(u > 0.72 && v < (u - 0.72) / 0.28 * 0.45)) {
              const st = sp[Math.round(TAIL_S * (SPINE_N - 1))];
              chr = rayCh(px - st[0], py - st[1]);
              rgb = f.type.base.map(x => Math.round(25 + (x - 25) * (0.85 - 0.25 * u)));
              alpha = KOI_A * (0.85 - 0.3 * u);
            }
          }
          if (!chr) {
            for (const fn of fins) {                 // the side fins
              const ex = fn.ex - fn.ox, ey = fn.ey - fn.oy, ll = ex * ex + ey * ey || 1;
              const u = ((px - fn.ox) * ex + (py - fn.oy) * ey) / ll;
              if (u < 0 || u > 1) continue;
              const qx = fn.ox + ex * u - px, qy = fn.oy + ey * u - py;
              if (Math.hypot(qx, qy) < fn.w * (0.4 + 0.8 * Math.sin(u * Math.PI))) {
                chr = rayCh(ex, ey);
                rgb = f.type.base.map(x => Math.round(25 + (x - 25) * 0.7));
                alpha = KOI_A * 0.55;
                break;
              }
            }
          }
          if (!chr) continue;
          // never over a letter, the intro, the nav or the trees; faint under the text block
          const gr = Math.floor(py / chh), gc = Math.floor(px / cw);
          if (gr >= 0 && gr < rows && gc >= 0 && gc < cols) {
            const gi = gr * cols + gc;
            if ((!GLYPH_HALO && kmask[gi] === maskStamp) || nameVisible(gi, now)) continue;
          }
          // at Home only under the text block; on another page the whole screen is text, so everywhere
          let shy = 1;
          if (koiShy) {
            const ex = Math.max(koiShy[0] - px, 0, px - koiShy[2]), ey = Math.max(koiShy[1] - py, 0, py - koiShy[3]);
            shy = 0.2 + 0.8 * smooth01(Math.hypot(ex, ey) / (kch * 4));
          }
          alpha *= lerp(shy, 0.2, pageP);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          ctx.fillText(chr, px, py);
        }
      }
    });
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `${fs}px ${MONO}`;
  }

  function reveal(now) {
    if (KOI_ON) koiAt = now + 2.5;
  }
  return {
    layout: layoutKoi, reveal, leave: koiLeave, enter: koiReturn,
    startle: koiStartle, update: updateKoi, draw: drawKoi
  };
}
