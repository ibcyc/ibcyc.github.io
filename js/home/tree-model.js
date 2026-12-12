// Build the tree once. Keep the original random sampling order and front-view palette.
function buildTreeModel() {
  const W = 72, H = 32, CX = 36;
  const GROUND = 30;
  const GROUND_X0 = 8, GROUND_X1 = 63;

  const GREENS  = ['#3f8a44', '#4f9a4a', '#5fae55', '#6fbf5e', '#86c86c', '#4a7f3c'];
  const YELLOWS = ['#b9cf52', '#d2d35a', '#e2c75a'];
  const WOOD = '#9a7a5a', WOOD_DARK = '#7d6248', GRASS = '#5f7a4c', DIRT = '#6b6256';
  const LEAF_CH = '&&&%%@@*#o';
  const leafColor = (r = Math.random) => r() < 0.14 ? pick(YELLOWS, r) : pick(GREENS, r);

  let seed = 1116;
  const srnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const rnd = Math.random;
  function pick(a, r = rnd) { return a[(r() * a.length) | 0]; }

  const ch   = Array.from({ length: H }, () => Array(W).fill(' '));
  const col  = Array.from({ length: H }, () => Array(W).fill(''));
  const kind = Array.from({ length: H }, () => Array(W).fill(0));
  // extra bookkeeping for 3D (does not touch the random sequence)
  const tag  = Array.from({ length: H }, () => Array(W).fill(null));
  let curTag = null;
  const set = (x, y, c, color, k) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    ch[y][x] = c; col[y][x] = color; kind[y][x] = k; tag[y][x] = curTag;
  };
  const isEmpty = (x, y) => x >= 0 && x < W && y >= 0 && y < H && kind[y][x] === 0;

  // ground
  for (let x = GROUND_X0; x <= GROUND_X1; x++) {
    const r = srnd();
    curTag = { t: 'ground' };
    set(x, GROUND, r < 0.12 ? ',' : r < 0.2 ? '.' : '_', GRASS, 2);
    curTag = { t: 'speck' };
    if (srnd() < 0.07) set(x, GROUND - 1, srnd() < 0.5 ? "'" : ',', GRASS, 2);
    if (srnd() < 0.18) set(x, GROUND + 1, srnd() < 0.5 ? '.' : '`', DIRT, 2);
  }

  // trunk
  const T = 20;
  const trunk = [];
  const phase = srnd() * Math.PI;
  for (let i = 0; i <= T; i++) {
    trunk.push(CX + Math.round(Math.sin(i * 0.14 + phase) * 1.6 - Math.sin(phase) * 1.6));
  }
  for (let i = 0; i <= T; i++) {
    const y = GROUND - 1 - i, x = trunk[i];
    const dx = i ? x - trunk[i - 1] : 0;
    const c = dx > 0 ? '/' : dx < 0 ? '\\' : '|';
    const w = i < 6 ? 3 : i < 13 ? 2 : 1;
    const x0 = w === 1 ? x : x - 1;
    curTag = { t: 'trunk', cx: x0 + (w - 1) / 2, r: w === 3 ? 1.7 : w === 2 ? 1.2 : 0.7 };
    for (let k = 0; k < w; k++) set(x0 + k, y, c, k === 0 && w > 1 ? WOOD_DARK : WOOD, 2);
  }
  curTag = { t: 'root' };
  set(trunk[0] - 2, GROUND - 1, '/', WOOD_DARK, 2);
  set(trunk[0] + 2, GROUND - 1, '\\', WOOD_DARK, 2);
  set(trunk[0] - 3, GROUND, '_', WOOD_DARK, 2);
  set(trunk[0] + 3, GROUND, '_', WOOD_DARK, 2);

  // branches
  const branches = [];
  const branch = (i, dir, len, every) => {
    const id = branches.length;
    let x = trunk[i] + dir * (i < 13 ? 1 : 0), y = GROUND - 1 - i;
    const b = { x0: x, y0: y };
    branches.push(b);
    for (let k = 1; k <= len; k++) {
      x += dir;
      curTag = { t: 'branch', id, f: k / len };
      if (k % every === 0) { y--; set(x, y, dir > 0 ? '/' : '\\', WOOD, 2); }
      else set(x, y, '_', WOOD, 2);
    }
    b.x1 = x; b.y1 = y;
    return [x, y];
  };

  // foliage pads
  const SHAPE = [0.85, 1, 0.95, 0.75, 0.45];
  const pads = [];
  const pad = (cx, cy, pw, ph, zc) => {
    const id = pads.length;
    pads.push({ cx, cy, pw, ph, zc });
    curTag = { t: 'leaf', id };
    for (let r = 0; r < ph; r++) {
      const w = Math.round(pw * SHAPE[r] + (srnd() - 0.5) * 2);
      for (let dc = -w; dc <= w; dc++) {
        if (Math.abs(dc) > w - 2 && srnd() < 0.35) continue;
        if (srnd() < 0.94 && isEmpty(cx + dc, cy - r)) set(cx + dc, cy - r, pick(LEAF_CH, srnd), leafColor(srnd), 1);
      }
    }
    for (let dc = -pw + 2; dc <= pw - 2; dc++)
      if (srnd() < 0.2 && isEmpty(cx + dc, cy + 1)) set(cx + dc, cy + 1, pick(LEAF_CH, srnd), leafColor(srnd), 1);
  };

  const tiers = [
    [6, -1, 13, 4, 11, 4],
    [7,  1, 13, 4, 11, 4],
    [11, -1, 11, 3, 10, 4],
    [12,  1, 11, 3, 10, 4],
    [15, -1, 7, 3, 9, 4],
    [16,  1, 7, 2, 8, 4],
  ];
  // how far each tier's pad sits in front of (−) or behind (+) the trunk — invisible from the front
  const TIER_Z = [-9, 8, 9, -8, -5, 6];
  const tips = tiers.map(([i, dir, len, every, pw, ph]) => [branch(i, dir, len, every), dir, pw, ph]);
  tiers.forEach((_, n) => { branches[n].z1 = TIER_Z[n]; });
  pad(trunk[T], GROUND - 1 - T, 11, 5, 0);
  for (let n = tips.length - 1; n >= 0; n--) {
    const [[x, y], dir, pw, ph] = tips[n];
    pad(x - dir * 3, y, pw, ph, TIER_Z[n]);
  }

  // ════════════════════════════════════════════════════════════════
  //  2. Give every character a depth: each cell becomes a column of
  //     points along z. The front-most point keeps the 2D character.
  // ════════════════════════════════════════════════════════════════
  let seed2 = 77;
  const r2 = () => (seed2 = (seed2 * 1664525 + 1013904223) >>> 0) / 4294967296;

  const COLORS = [...GREENS, ...YELLOWS, WOOD, WOOD_DARK, GRASS, DIRT];
  const cIdx = c => COLORS.indexOf(c);
  const FACT = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.08, 1.16, 1.24];
  const REST_LV = 5;
  const PAL = COLORS.map(h => FACT.map(f => {
    const v = [1, 3, 5].map(i => Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f)));
    return `rgb(${v.join(',')})`;
  }));

  const PXa = [], PRa = [], PZa = [], CHa = [], COa = [], BRa = [], CLa = [];
  let nCols = 0;
  const colFront = [];          // per column: index of its front point, for falling leaves
  const addCol = (x, y, z0, z1, step, frontCh, frontCo, fill) => {
    const cid = nCols++;
    colFront.push(PXa.length);
    for (let z = z0, first = true; z <= z1 + 1e-6; z += step, first = false) {
      const [c, co] = first ? [frontCh, frontCo] : fill();
      if (c === null) continue;
      PXa.push(x - CX); PRa.push(y); PZa.push(z); CHa.push(c); COa.push(cIdx(co));
      BRa.push(curBranch); CLa.push(cid);
    }
    return cid;
  };
  let curBranch = -1;
  const leafCols = [];
  const RG = 28;                                              // ground disc radius

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const tg = tag[y][x];
    if (!tg || ch[y][x] === ' ') continue;
    const c0 = ch[y][x], co0 = col[y][x];
    curBranch = -1;
    if (tg.t === 'leaf') {
      const p = pads[tg.id];
      const r = p.cy - y;
      const w = r >= 0 && r < p.ph ? p.pw * SHAPE[r] : p.pw * 0.55;
      const d = Math.sqrt(Math.max(0.6, w * w - (x - p.cx) * (x - p.cx)));
      const cid = addCol(x, y, p.zc - d, p.zc + d, 0.7, c0, co0, () => [pick(LEAF_CH, r2), leafColor(r2)]);
      leafCols.push({ cid, yellow: YELLOWS.includes(co0) });
    } else if (tg.t === 'trunk') {
      const dx = x - tg.cx;
      const d = Math.sqrt(Math.max(0.2, tg.r * tg.r - dx * dx));
      addCol(x, y, -d, d, 0.5, c0, co0, () => [c0, WOOD]);
    } else if (tg.t === 'branch') {
      const b = branches[tg.id];
      const zc = (b.z1 || 0) * tg.f;
      curBranch = tg.id;
      addCol(x, y, zc - 0.45, zc + 0.45, 0.45, c0, co0, () => [c0, WOOD]);
    } else if (tg.t === 'root') {
      addCol(x, y, -0.8, 0.8, 0.8, c0, co0, () => [c0, WOOD_DARK]);
    } else if (tg.t === 'ground') {
      const R = Math.sqrt(Math.max(0, RG * RG - (x - CX) * (x - CX)));
      addCol(x, y, -R, R, 1, c0, co0, () => r2() < 0.16 ? [pick('_.,_', r2), GRASS] : [null]);
    } else {                                                  // single specks of grass / dirt
      const R = Math.sqrt(Math.max(0, RG * RG - (x - CX) * (x - CX)));
      const z = (r2() * 2 - 1) * R * 0.8;
      addCol(x, y, z, z, 1, c0, co0, () => [null]);
    }
  }

  const NP = PXa.length;
  const PX = Float32Array.from(PXa), PR = Float32Array.from(PRa), PZ = Float32Array.from(PZa);
  const CO = Int16Array.from(COa), BR = Int16Array.from(BRa), CL = Int32Array.from(CLa);
  const CH = CHa;
  const hidden = new Uint8Array(nCols);
  return { W, H, CX, GROUND, RG, NP, PX, PR, PZ, CO, BR, CL, CH, hidden, leafCols, colFront, branches, PAL, REST_LV, FACT };
}
