// Sapling and tree share a lifecycle, including hit tests and captured drags.
function createTree(scene, nav) {
  const { cv, ctx, MONO, BGC, NAV_SCALE, rnd, TAU, clamp, hash01, T_GREEN, T_BROWN,
          T_YELLOW, col, glyph, garbChar, markHole, markRect, knock } = scene;
  const { pgState } = nav;
  let W, H, fs, cw, chh;
  const TREE_CLEAR = false;                        // the same for the tree and the sapling
  // ── the sapling at the bottom (click it and the big tree grows) ──
  // hovered, it grows into the bigger one cell by cell through garble (same type size; both share the trunk column)
  // a rounded crown widening downward, then the trunk under it (each symmetric about the trunk column)
  // a small version of the big tree: leafy crown, branches reaching out under it, trunk, and a strip of ground
  const SAPLING = [
    '    &@%&@',
    ' %&@&%@&%@&%',
    '&@%&@\\|/%&@%&',
    ' &%  \\|__&@%',
    '      |',
    ' _.,_/|\\_,._'];
  const SAPLING_BIG = [
    '      %&@&%@&%@',
    '    &@%&@&%@&%@&%',
    '   %&@&%@&%&@%&@%&',
    '     &@%&\\||/%@&',
    '          ||__%&@%&@%',
    ' &@%&@%&\\\\||  &@%&@',
    '%&@%&@%   ||',
    '          ||',
    '   _.,_._/||\\_.,_._'];
  const SAP_TRUNK = 6, SAP_TRUNK_BIG = 10;
  const sap = { cx: 0, by: 0, hover: false, cells: [], readyAt: Infinity, gone: Infinity };
  // ── sapling ──
  function composeSapling() {
    sap.cx = W / 2;
    sap.by = H - Math.max(4, chh * 0.6);          // the bottom of its roots
    const keep = sap.cells.length ? sap.cells : null;
    // one cell per position in either picture, counted from the foot of the trunk
    const map = new Map();
    const add = (art, trunk, which) => art.forEach((line, r) => [...line].forEach((chr, c) => {
      if (chr === ' ') return;
      const dr = art.length - 1 - r, dc = c - trunk, key = dr * 100 + dc;
      let e = map.get(key);
      if (!e) { e = { dr, dc, small: '', big: '', hit: Infinity, settle: 0, from: 0, until: 0, ox: 0, oy: 0, vx: 0, vy: 0, rid: 0 }; map.set(key, e); }
      e[which] = chr;
    }));
    add(SAPLING, SAP_TRUNK, 'small');
    add(SAPLING_BIG, SAP_TRUNK_BIG, 'big');
    sap.cells = [...map.values()];
    if (keep) sap.cells.forEach((e, k) => { if (keep[k]) Object.assign(e, { hit: keep[k].hit, settle: keep[k].settle, from: keep[k].from, until: keep[k].until }); });
  }
  function sapBox(big = sap.hover) {
    const h = (big ? SAPLING_BIG.length : SAPLING.length) * chh, hw = (big ? 12 : 7) * cw;
    return [sap.cx - hw, sap.by - h - chh * 0.4, sap.cx + hw, sap.by + 2];
  }
  // hover on/off: cells that change scramble, spreading out from the foot of the trunk (and back in)
  function sapHover(on, now) {
    sap.hover = on;
    for (const e of sap.cells) {
      if (e.small === e.big && rnd() > 0.3) continue;      // a few unchanged cells flicker too
      const d = Math.hypot(e.dc * 0.5, e.dr);
      e.from = now + (on ? d : 6 - d) * 0.035 + rnd() * 0.04;
      e.until = e.from + 0.08 + rnd() * 0.12;
    }
  }
  // what a sapling cell shows now: [character, scrambled] or null
  function sapCell(e, k, now) {
    if (now < e.hit || now >= sap.gone + (k % 5) * 0.06) return null;
    const nu = sap.hover ? e.big : e.small, old = sap.hover ? e.small : e.big;
    const chr = now < e.from ? old : nu;
    const loose = Math.abs(e.ox) + Math.abs(e.oy) > 2.5;      // scrambled while knocked loose, like the name
    const garb = (now >= e.from && now < e.until && !!(old || nu)) || (!!chr && (now < e.settle || now >= sap.gone || loose));
    return garb || chr ? [chr || nu || old, garb] : null;
  }
  const inBox = (b, x, y) => b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  const sapReady = now => now >= sap.readyAt && now < sap.gone;

  // ══════════════════════════════════════════════════════════════════
  //  The tree (what used to be ibcyc.com/tree): built once, drawn at the
  //  bottom of the page once the sapling is clicked. Drag to turn it.
  // ══════════════════════════════════════════════════════════════════
  const T = buildTreeModel();
  const PIV = 16;                                    // the tree tilts around this row
  let TREE_TOP = T.H;                                // first row with anything on it
  for (let i = 0; i < T.NP; i++) TREE_TOP = Math.min(TREE_TOP, Math.floor(T.PR[i]));
  // the tree takes over from the sapling: points where the sapling stands come first, and it spreads
  // outward from there (closing runs it the other way, back into the small sapling)
  const growDelay = new Float32Array(T.NP), shutDelay = new Float32Array(T.NP);
  const GROW_T = 1.2, CLOSE_T = 1.1;
  function spreadFrom(box) {                          // per point: 0 inside the box, up to 1 at the farthest
    const d = new Float32Array(T.NP);
    let dMax = 1;
    for (let i = 0; i < T.NP; i++) {
      const x = tgx0 + (T.CX + T.PX[i] + TC0 + 0.5) * tcw, y = tgy0 + (T.PR[i] + TR0 + 0.5) * tchh;
      d[i] = Math.hypot(Math.max(box[0] - x, 0, x - box[2]), Math.max(box[1] - y, 0, y - box[3]));
      dMax = Math.max(dMax, d[i]);
    }
    for (let i = 0; i < T.NP; i++) d[i] /= dMax;
    return d;
  }
  const GROW_GARBLE = 0.3;                           // each point shows as garble this long first

  const tree = { growAt: Infinity, closeAt: Infinity, yaw: 0, pitch: 0, vel: 0, target: 0, falling: [],
                 spawnAcc: 0, nextSpawn: 0.5, windT: 0, box: null, cy: 1, sy: 0, cp: 1, sp: 0 };
  let tfs, tcw, tchh, TRr, TC0, TR0, tgx0, tgy0, TSC, TSR, tdepth, towner, tstamp, ttouched, tframe = 0;
  const treeGrown = now => now >= tree.growAt + 0.6 && tree.closeAt === Infinity;
  const closeDelay = i => shutDelay[i];

  function layoutTree(navR) {
    ctx.font = `100px ${MONO}`;
    const ratio = ctx.measureText('M').width / 100;
    // as big as fits between the [ + ] and the bottom edge it stands on
    // (the picture's top TREE_TOP rows are empty, so they may overlap)
    const room = H - 2 - ((navR + 0.5) * chh + chh * NAV_SCALE * 1.2);
    tfs = Math.min(fs * 1.15, (W - 16) / T.W / ratio, (H * 0.46) / T.H / 1.15, room / (T.H - TREE_TOP) / 1.15);
    tcw = tfs * ratio; tchh = tfs * 1.15; TRr = tchh / tcw;
    const gl = (W - T.W * tcw) / 2, gt = H - 2 - T.H * tchh;
    TC0 = Math.ceil(gl / tcw) + 1; TR0 = Math.ceil(gt / tchh) + 1;
    tgx0 = gl - TC0 * tcw; tgy0 = gt - TR0 * tchh;
    TSC = T.W + 2 * TC0 + 2; TSR = T.H + 2 * TR0 + 2;
    tdepth = new Float32Array(TSC * TSR); towner = new Int32Array(TSC * TSR);
    tstamp = new Int32Array(TSC * TSR); ttouched = new Int32Array(TSC * TSR);
    ctx.font = `${fs}px ${MONO}`;
  }

  function growTree(now) {
    if (tree.growAt !== Infinity) return;
    tree.growAt = now;
    // the big tree comes up right where the sapling is (as it looks now), and spreads out from there;
    // the sapling's own characters scramble into it
    const d = spreadFrom(sapBox());
    for (let i = 0; i < T.NP; i++) growDelay[i] = d[i] * GROW_T + hash01(i) * 0.1;
    sap.gone = now + 0.12;
    nav.setMusicReady(Infinity);                           // and the note scrambles out of its way
  }

  // a click beside the tree: it scrambles back down into the sapling, and the note returns
  function closeTree(now) {
    if (!treeGrown(now)) return;
    tree.closeAt = now;
    if (drag) drag = null;
    // it pulls in from the outside toward where the small sapling stands, which forms out of the last of it
    const d = spreadFrom(sapBox(false));
    for (let i = 0; i < T.NP; i++) shutDelay[i] = (1 - d[i]) * CLOSE_T * 0.8 + hash01(i) * 0.08;
    sap.gone = Infinity;
    sap.hover = false;
    for (const e of sap.cells) {
      e.hit = now + CLOSE_T * 0.72 + rnd() * 0.12; e.settle = e.hit + 0.15 + rnd() * 0.25;
      e.from = e.until = 0; e.ox = e.oy = e.vx = e.vy = 0;
    }
    sap.readyAt = now + CLOSE_T + 0.2;
    nav.setMusicReady(now + 1.3);
  }
  function treeClosed() {
    tree.growAt = tree.closeAt = Infinity;
    tree.falling = []; tree.yaw = tree.pitch = tree.vel = tree.target = 0;
    tree.spawnAcc = 0; tree.box = null;
  }

  // world → [screen column, screen row, depth] on the tree's own grid
  const tproj = (X, row, Z, out) => {
    const { cy, sy, cp, sp } = tree;
    const X1 = X * cy + Z * sy, Z1 = -X * sy + Z * cy;
    const Yd = (row - PIV) * TRr;
    out[0] = T.CX + X1;
    out[1] = PIV + (Yd * cp - Z1 * sp) / TRr;
    out[2] = Z1 * cp + Yd * sp;
    return out;
  };
  const tpt = [0, 0, 0];

  // depth-sort the tree's points into cells (nearest wins); keeps the rain out of them
  function projectTree(now) {
    if (now < tree.growAt) { tree.box = null; return 0; }
    const cAge = now - tree.closeAt;                 // negative (or -Infinity) unless closing
    if (cAge > CLOSE_T) { treeClosed(); return 0; }
    const cy = Math.cos(tree.yaw), sy = Math.sin(tree.yaw), cp = Math.cos(tree.pitch), sp = Math.sin(tree.pitch);
    Object.assign(tree, { cy, sy, cp, sp });
    const age = now - tree.growAt;
    tframe++;
    let nT = 0;
    for (let i = 0; i < T.NP; i++) {
      if (T.hidden[T.CL[i]] || age < growDelay[i] || cAge > closeDelay(i)) continue;
      const X = T.PX[i], Z = T.PZ[i];
      const X1 = X * cy + Z * sy, Z1 = -X * sy + Z * cy;
      const Yd = (T.PR[i] - PIV) * TRr;
      const c = Math.round(T.CX + X1) + TC0;
      const r = Math.round(PIV + (Yd * cp - Z1 * sp) / TRr) + TR0;
      if (c < 0 || c >= TSC || r < 0 || r >= TSR) continue;
      const dz = Z1 * cp + Yd * sp;
      const idx = r * TSC + c;
      if (tstamp[idx] !== tframe) { tstamp[idx] = tframe; tdepth[idx] = dz; towner[idx] = i; ttouched[nT++] = idx; }
      else if (dz < tdepth[idx]) { tdepth[idx] = dz; towner[idx] = i; }
    }
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (let k = 0; k < nT; k++) {
      const idx = ttouched[k];
      const x = tgx0 + (idx % TSC) * tcw, y = tgy0 + (idx / TSC | 0) * tchh;
      if (TREE_CLEAR) markRect(x + 1, y + 1, x + tcw - 1, y + tchh - 1);
      else markHole(x + 1, y + 1, x + tcw - 1, y + tchh - 1);   // only the koi keep out
      if (x < bx0) bx0 = x; if (y < by0) by0 = y;
      if (x + tcw > bx1) bx1 = x + tcw; if (y + tchh > by1) by1 = y + tchh;
    }
    tree.box = nT ? [bx0, by0, bx1, by1] : null;
    return nT;
  }

  function drawTree(now, nT, pageP) {
    if (!nT && !tree.falling.length) return;
    const { cy, sy, cp } = tree;
    const age = now - tree.growAt;
    // 0 at the front view → exact 2D colours and characters; grows as the tree turns
    const turn = clamp(Math.abs(sy) * 3 + (1 - cy) * 1.5 + tree.pitch * 4, 0, 1);
    // branch characters follow their on-screen direction while turning
    const brCh = T.branches.map(b => {
      const dx = b.x1 - b.x0, dz = b.z1 || 0, dyR = (b.y1 - b.y0) * TRr;
      const sx = dx * cy + dz * sy, zr = -dx * sy + dz * cy;
      const sdy = dyR * cp - zr * tree.sp;                     // + is down
      if (Math.hypot(sx, sdy) < 1.2) return 'o';
      const deg = Math.atan2(Math.abs(sdy), Math.abs(sx)) * 57.3;
      return deg > 70 ? '|' : deg < 24 ? '_' : (sx * sdy < 0 ? '/' : '\\');
    });
    // with TREE_CLEAR each glyph clears its cell; otherwise the rain shows right through the tree
    ctx.fillStyle = BGC;
    if (TREE_CLEAR) for (let k = 0; k < nT; k++) {
      const idx = ttouched[k];
      ctx.fillRect(tgx0 + (idx % TSC) * tcw, tgy0 + (idx / TSC | 0) * tchh, tcw + 0.5, tchh + 0.5);
    }
    ctx.font = `${tfs}px ${MONO}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    let lastStyle = '';
    for (let k = 0; k < nT; k++) {
      const idx = ttouched[k], i = towner[idx];
      let lv = T.REST_LV;
      if (turn > 0) {
        const f = 1 - turn * 0.45 * clamp(tdepth[idx] / 20, -1, 1);   // near = brighter, far = dimmer
        lv = clamp(Math.round(T.REST_LV + (f - 1) / 0.1), 0, T.FACT.length - 1);
      }
      const style = T.PAL[T.CO[i]][lv];
      if (style !== lastStyle) { ctx.fillStyle = style; lastStyle = style; }
      const ps = pgState(0.03 + 0.55 * hash01(i * 3 + 11), 0.08);    // its turn to go, on the way to another page
      if (ps === 2) continue;
      const chr = ps === 1 || age < growDelay[i] + GROW_GARBLE || now - tree.closeAt > closeDelay(i) - GROW_GARBLE ? garbChar(i + 3, now)
        : T.BR[i] >= 0 && turn > 0.15 ? brCh[T.BR[i]] : T.CH[i];
      glyph(chr, tgx0 + ((idx % TSC) + 0.5) * tcw, tgy0 + ((idx / TSC | 0) + 0.5) * tchh);
    }
    for (const L of tree.falling) {
      tproj(L.x, L.row, L.z, tpt);
      if (turn > 0.15) {
        const c = Math.round(tpt[0]) + TC0, r = Math.round(tpt[1]) + TR0;
        if (c >= 0 && c < TSC && r >= 0 && r < TSR) {
          const idx = r * TSC + c;
          if (tstamp[idx] === tframe && tdepth[idx] < tpt[2] - 1) continue;
        }
      }
      const x = tgx0 + (tpt[0] + TC0 + 0.5) * tcw, y = tgy0 + (tpt[1] + TR0 + 0.5) * tchh;
      ctx.save();
      ctx.globalAlpha = L.op * clamp(1 - pageP * 3, 0, 1);   // falling leaves fade out on the way to another page
      ctx.fillStyle = L.co;
      ctx.translate(x, y);
      ctx.rotate(L.rot);
      glyph(L.ch, 0, 0);
      ctx.restore();
    }
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.font = `${fs}px ${MONO}`;
  }

  // falling leaves
  function dropLeaf() {
    for (let tries = 0; tries < 30; tries++) {
      const L = T.leafCols[(rnd() * T.leafCols.length) | 0];
      if (T.hidden[L.cid]) continue;
      if (!L.yellow && rnd() < 0.55) continue;
      const i = T.colFront[L.cid];
      T.hidden[L.cid] = 1;
      setTimeout(() => { T.hidden[L.cid] = 0; }, 7000 + rnd() * 14000);
      tree.falling.push({
        bx: T.PX[i], x: T.PX[i], row: T.PR[i], z: T.PZ[i] - 0.6, bz: T.PZ[i] - 0.6, t: 0,
        vy: 1.6 + rnd() * 1.6, amp: 0.6 + rnd() * 1.4, freq: 1 + rnd() * 1.6,
        zamp: 0.5 + rnd() * 1.5, p: rnd() * 6.283,
        rot: rnd() * 6.283, vr: (rnd() - 0.5) * 4.5,
        ch: T.CH[i], co: T.PAL[T.CO[i]][T.REST_LV], landed: false, rest: 0, op: 1,
      });
      return;
    }
  }

  function updateTree(dt, now) {
    if (now < tree.growAt) return;
    const K = 16, C = 8;                                       // critically damped spring
    if (!drag) {
      tree.vel += (K * (tree.target - tree.yaw) - C * tree.vel) * dt;
      tree.yaw += tree.vel * dt;
      tree.pitch += (0 - tree.pitch) * (1 - Math.exp(-dt * 6));
      if (Math.abs(tree.target - tree.yaw) < 1e-3 && Math.abs(tree.vel) < 1e-2) { tree.yaw = tree.target = 0; tree.vel = 0; }
      if (tree.pitch < 1e-3) tree.pitch = 0;
    }
    if (now - tree.growAt < 1.9) return;                       // leaves start once it has grown
    const closing = tree.closeAt !== Infinity;
    if (closing) for (const L of tree.falling) L.op -= dt * 2.5; // leaves fade with it
    tree.windT += dt;
    const wind = Math.sin(tree.windT * 0.23) * 0.5 + Math.sin(tree.windT * 0.71) * 0.25;
    tree.spawnAcc += dt;
    if (!closing && tree.spawnAcc >= tree.nextSpawn) { tree.spawnAcc = 0; tree.nextSpawn = 0.35 + rnd() * 1.1; dropLeaf(); }
    for (let i = tree.falling.length - 1; i >= 0; i--) {
      const L = tree.falling[i];
      L.t += dt;
      if (!L.landed) {
        L.row += L.vy * dt;
        L.bx += wind * dt;
        L.x = L.bx + Math.sin(L.p + L.t * L.freq) * L.amp;
        L.z = L.bz + Math.cos(L.p * 1.7 + L.t * L.freq * 0.8) * L.zamp;
        L.rot += L.vr * dt;
        if (L.row >= T.GROUND - 0.15 && L.x * L.x + L.z * L.z < T.RG * T.RG) {
          L.row = T.GROUND - 0.15; L.rot = Math.round(L.rot / Math.PI) * Math.PI; L.landed = true; L.rest = 2.5 + rnd() * 4;
        } else if (L.row > T.H + 2) L.op -= dt;
      } else {
        L.rest -= dt;
        if (L.rest <= 0) L.op -= dt * 0.5;
      }
      if (L.op <= 0) tree.falling.splice(i, 1);
    }
  }

  // drag to turn; on release it settles back to the front view. A tap shakes a few leaves loose.
  let drag = null;
  function startDrag(e) {
    drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY, lastT: performance.now(), moved: 0, vel: 0 };
    tree.vel = 0;
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  }
  function dragMove(e) {
    if (e.pointerId !== drag.id) return;
    const now = performance.now(), dx = e.clientX - drag.lastX, dy = e.clientY - drag.lastY;
    const k = 3.2 / Math.max(320, Math.min(W, H));
    tree.yaw -= dx * k;
    tree.pitch = clamp(tree.pitch + dy * k * 0.5, 0, 0.35);
    const dt = Math.max(1, now - drag.lastT) / 1000;
    drag.vel = drag.vel * 0.6 + (-dx * k / dt) * 0.4;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.lastX = e.clientX; drag.lastY = e.clientY; drag.lastT = now;
  }
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag;
    drag = null;
    if (d.moved < 6) { for (let i = 0; i < 14; i++) dropLeaf(); return; }
    tree.vel = performance.now() - d.lastT > 80 ? 0 : clamp(d.vel, -8, 8);
    tree.target = Math.round((tree.yaw + tree.vel * 0.35) / TAU) * TAU;   // nearest front view in the flick's direction
  }
  function drawSapling(now) {
    if (now >= sap.gone + 0.4) return;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (let k = 0; k < sap.cells.length; k++) {
      const e = sap.cells[k], v = sapCell(e, k, now);
      if (!v) continue;
      const ps = pgState(0.03 + 0.4 * hash01(k * 5 + 7), 0.08);
      if (ps === 2) continue;
      const chr = v[0], garb = v[1] || ps === 1;
      // the bottom row is ground; wood is brown; leaves are greens with the odd yellow, like the big tree
      const h = hash01(e.dr * 131 + e.dc + 40);
      const ground = e.dr === 0 && '_.,'.includes(chr);
      const t = ground ? T_GREEN : '|/\\_'.includes(chr) ? T_BROWN : h < 0.13 ? T_YELLOW : T_GREEN;
      const x = sap.cx + (e.dc - 0.5) * cw + e.ox, y = sap.by - (e.dr + 1) * chh + e.oy;
      ctx.fillStyle = col(t, garb ? 0.55 : ground ? 0.45 : t === T_BROWN ? 1 : 0.72 + h * 0.26);
      glyph(garb ? garbChar(7000 + k, now) : chr, x, y);
    }
  }

  function layout(grid, navR) {
    ({ W, H, fs, cw, chh } = grid);
    composeSapling();
    layoutTree(navR);
  }
  function afterResize() {
    sap.readyAt = 0;
    for (const e of sap.cells) { e.hit = 0; e.settle = 0; }
    if (tree.growAt !== Infinity) nav.setMusicReady(Infinity);   // the tree is up: the note stays hidden
  }
  function reveal(G) {
    for (const e of sap.cells) { e.hit = G + rnd() * 0.15; e.settle = e.hit + 0.2 + rnd() * 0.3; }
    sap.readyAt = G + 0.5;
  }
  function press(e, x, y, now) {
    if (treeGrown(now)) {
      if (inBox(tree.box, x, y)) { startDrag(e); return true; }
      closeTree(now);
    }
    if (!sapReady(now) || !inBox(sapBox(), x, y)) return false;
    growTree(now);
    return true;
  }
  function update(dt, now, pointer, pointerKind, pageP) {
    // sapling: grows a little under the mouse, through garble
    const sh = !!(pointerKind !== 'touch' && sapReady(now) && pageP === 0 && pointer && inBox(sapBox(), pointer.x, pointer.y));
    if (sapReady(now) && sh !== sap.hover) sapHover(sh, now);

    updateTree(dt, now);
  }
  function shake(now, dt) {
    // the sapling's characters get knocked about the same way
    for (let k = 0; k < sap.cells.length; k++) {
      const e = sap.cells[k];
      if (!sapCell(e, k, now)) continue;
      const ex = sap.cx + e.dc * cw, ey = sap.by - (e.dr + 0.5) * chh;
      knock(e, ex, ey, now, dt);
    }
  }
  function prepare(now) {
    const nT = projectTree(now);                     // also keeps the rain out of the tree
    sap.cells.forEach((e, k) => {                    // the koi (and with TREE_CLEAR the rain) stay out of the sapling's cells
      if (!sapCell(e, k, now)) return;
      const x = sap.cx + (e.dc - 0.5) * cw, y = sap.by - (e.dr + 1) * chh;
      if (TREE_CLEAR) markRect(x + 1, y + 1, x + cw - 1, y + chh - 1);
      else markHole(x + 1, y + 1, x + cw - 1, y + chh - 1);
    });
    return nT;
  }
  function draw(now, nT, pageP) {
    if (pageP >= 0.75) return;
    drawTree(now, nT, pageP);
    drawSapling(now);
  }
  return {
    layout, afterResize, reveal, press, update, shake, prepare, draw, dragMove, endDrag,
    get dragging() { return !!drag; },
    get hovered() { return sap.hover; },
    canGrab(now, x, y) { return treeGrown(now) && inBox(tree.box, x, y); }
  };
}
