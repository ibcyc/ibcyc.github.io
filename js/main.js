// Single-page entry point. Only this file advances the clock or sizes the canvas.
// Feature scripts define factories. Resize reuses the same scene and route.
(() => {
  const { ONE_LINE, TWO_LINES, GLYPH_ROWS, LINE_PITCH } = nameLettering;

  // ── the intro line: it cycles through three languages ──
  const TAGS = [
    'I code, create, and occasionally make things look cool.',
    '寫程式、做創作，偶爾讓東西看起來很酷。',
    'Je code, je crée, et parfois je rends ça stylé.',
  ];
  const TAG_FIRST = 7, TAG_EACH = 4;           // seconds: English stays longer the first time round
  // CJK characters take two cells
  const isWide = c => /[⺀-鿿　-〿豈-﫿＀-￯]/.test(c);
  const tagCells = text => {
    const out = [];
    for (const c of text) {
      if (isWide(c)) { out.push({ ch: c, w: 2 }); out.push({ ch: '', w: 0 }); }
      else out.push({ ch: c, w: 1 });
    }
    return out;
  };

  const NAV_SCALE = 1.4;                       // the [ + ] and its links are drawn this much larger than the grid
  const MONO = getComputedStyle(document.documentElement).getPropertyValue('--mono');
  const BGC = '#191919';
  const BG = [25, 25, 25];
  const GARB = '!#$%&*+-=?@^~<>/\\|{}[]()_;:01ABCDEFGHJKLMNPRSTUVXYZ23456789';
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const rnd = Math.random;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;
  const hash01 = i => (Math.imul(i + 1, 2654435761) >>> 0) / 4294967296;
  // tones: gray, light, white, green, brown, blue
  const T_GREEN = 3, T_BROWN = 4, T_BLUE = 5, T_YELLOW = 6, T_GOLD = 7;
  const TONES = [[150, 150, 150], [200, 200, 200], [236, 236, 236], [111, 191, 94], [154, 122, 90], [92, 184, 255], [214, 205, 96], [240, 190, 84]];
  const LV = 40;
  const PAL = TONES.map(t => Array.from({ length: LV + 1 }, (_, i) => {
    const k = i / LV;
    return `rgb(${BG.map((b, j) => Math.round(b + (t[j] - b) * k)).join(',')})`;
  }));
  const col = (tone, k) => PAL[tone][Math.round(clamp(k, 0, 1) * LV)];
  let W, H, fs, cw, chh, oy0, cols, rows, n;
  let mask, kmask, maskStamp = 1;              // cells the rain (mask) and the koi (kmask) stay out of this frame
  // the name, per cell. kind: 1 letter, 2 shadow
  let fixCh, kind, hit, settle, gone, scrambleFrom;
  let nameTh, nameCells = [];
  let ox, oy, vx, vy, rid, movable = [];       // cells knocked loose by a ripple, springing home
  let ripples = [], rippleId = 0;
  let state = 'rain', revealAt = 0, glitchT = 7;
  let pointer = null, pointerKind = 'mouse';

  // intro line: per column, what it showed, what it will show, and when it scrambles across
  const tag = { r: 0, right: true, edge: 0, split: false, map: new Map(), cells: new Map(), idx: 0, nextAt: Infinity };
  const ease = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const RIPPLE_SPEED = 220, RIPPLE_LIFE = 1.2;
  const garbChar = (i, now) => {
    const h = (Math.imul(i, 2654435761) ^ Math.imul(Math.floor(now * 15), 40503)) >>> 0;
    return GARB[h % GARB.length];
  };

  // keep the rain out of a rectangle (in CSS pixels) for this frame
  // the [ + ], the note and the envelope pass holes = false: the koi then keep out only of the glyphs
  // themselves (markHole), so one passing under them shows between the letters. BUTTON_CLEAR: true
  // also keeps the rain out of the whole area around them; false lets it fall right through
  const BUTTON_CLEAR = false;
  // GLYPH_HALO: the koi and the rain run right behind the intro, the buttons and the tree, and each
  // glyph gets a thin outline in the background colour so it still reads. false brings back the
  // old way: the koi skip those cells and the intro clears its own, leaving small dark boxes
  const GLYPH_HALO = true;
  function glyph(t, x, y) {
    if (GLYPH_HALO) ctx.strokeText(t, x, y);
    ctx.fillText(t, x, y);
  }
  function markRect(x0, y0, x1, y1, holes = true) {
    const c0 = Math.max(0, Math.floor(x0 / cw)), c1 = Math.min(cols - 1, Math.floor(x1 / cw));
    const r0 = Math.max(0, Math.floor(y0 / chh)), r1 = Math.min(rows - 1, Math.floor(y1 / chh));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (holes || BUTTON_CLEAR) mask[r * cols + c] = maskStamp;
      if (holes) kmask[r * cols + c] = maskStamp;
    }
  }
  function markHole(x0, y0, x1, y1) {
    const c0 = Math.max(0, Math.floor(x0 / cw)), c1 = Math.min(cols - 1, Math.floor(x1 / cw));
    const r0 = Math.max(0, Math.floor(y0 / chh)), r1 = Math.min(rows - 1, Math.floor(y1 / chh));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) kmask[r * cols + c] = maskStamp;
  }

  // ── a glyph that a ripple can knock loose: pushed outward as the ring passes, sprung back home ──
  function knock(e, ex, ey, now, dt) {
    for (const R of ripples) {
      const age = now - R.t0, push = 105 * Math.pow(1 - age / RIPPLE_LIFE, 1.5);
      if (push < 15 || e.rid === R.id) continue;
      const dx = ex - R.x, dy = ey - R.y;
      if (Math.hypot(dx, dy) > age * RIPPLE_SPEED) continue;
      e.rid = R.id;
      const a = Math.atan2(dy, dx) + (rnd() - 0.5) * 1.2, sp = push * (0.5 + rnd() * 0.7);
      e.vx += Math.cos(a) * sp; e.vy += Math.sin(a) * sp;
    }
    if (!e.vx && !e.vy && !e.ox && !e.oy) return;
    e.vx += (-55 * e.ox - 11 * e.vx) * dt; e.vy += (-55 * e.oy - 11 * e.vy) * dt;
    e.ox += e.vx * dt; e.oy += e.vy * dt;
    if (Math.abs(e.ox) + Math.abs(e.oy) < 0.05 && Math.abs(e.vx) + Math.abs(e.vy) < 0.5) e.ox = e.oy = e.vx = e.vy = 0;
  }

  function nameVisible(i, now) {
    return kind[i] && now >= hit[i] && now < gone[i] && pgState(nameTh[i]) < 2;
  }

  // A single set of drawing primitives and live mask queries, not per-frame copies.
  const scene = {
    cv, ctx, MONO, BGC, NAV_SCALE, T_GREEN, T_BROWN, T_YELLOW, T_GOLD, GLYPH_HALO,
    rnd, TAU, clamp, ease, lerp, hash01, col, glyph, garbChar, RIPPLE_SPEED, RIPPLE_LIFE,
    markRect, markHole, nameVisible, knock, isMasked: i => mask[i] === maskStamp
  };
  const rain = createRain(scene);
  const koi = createKoi(scene);
  const nav = createNavigation(scene, koi, rain);
  const { pgState } = nav;
  const tree = createTree(scene, nav);
  const drawProjects = createProjects({ ...scene, art: projectArt });
  const visibleName = [], tagShow = [];

  // sized from the room the canvas really has (the CSS decides it), not from the window
  function layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = cv.getBoundingClientRect();
    const w = Math.round(r.width), h = Math.round(r.height);
    if (!w || !h) return;
    if (w === W && h === H && cv.width === Math.round(w * dpr)) return;   // nothing changed: keep everything as it is
    W = w; H = h;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fs = W < 760 ? clamp(W / 46, 8, 13) : clamp(Math.min(W, H) / 58, 10, 15);
    ctx.font = `${fs}px ${MONO}`;
    cw = ctx.measureText('0').width || fs * 0.6;
    chh = Math.round(fs * 1.12);
    oy0 = (chh - fs) / 2;
    cols = Math.ceil(W / cw); rows = Math.ceil(H / chh); n = cols * rows;

    mask = new Uint32Array(n); kmask = new Uint32Array(n);
    const grid = { W, H, fs, cw, chh, oy0, cols, rows, n, mask, kmask };
    rain.layout(grid);
    compose(grid);
    if (state === 'rain') {
      // Advance only the rain. No clock or visible controls run during warm-up.
      for (let k = 0; k < 900; k++) rain.update(0.05);
    } else {
      // resized after the reveal: show everything straight away
      hit.fill(0); settle.fill(0); scrambleFrom.fill(0);
      setTag(tag.idx, 0, 'instant');
      nav.afterResize();
      tree.afterResize();
    }
  }

  // ── name, intro line and [ + ], all as character cells ──
  // Everything is centered.
  function compose(grid) {
    fixCh = new Array(n).fill('');
    kind = new Uint8Array(n);
    hit = new Float32Array(n).fill(Infinity);
    settle = new Float32Array(n);
    gone = new Float32Array(n).fill(Infinity);
    scrambleFrom = new Float32Array(n);
    ox = new Float32Array(n); oy = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n);
    rid = new Int32Array(n);
    ripples = [];

    // one line when it fits, otherwise two; always centered
    const lines = ONE_LINE[0].width <= cols * 0.92 ? ONE_LINE : TWO_LINES;
    const nameW = Math.max(...lines.map(l => l.width));
    const nameH = LINE_PITCH * (lines.length - 1) + GLYPH_ROWS;
    const ENV_UP = 4;                                // the page links sit this many rows above the name
    const blockH = ENV_UP + nameH + 2 + 4 + 4 + 2;  // links, name, intro, [ + ], the note
    const left = Math.max(1, Math.round((cols - nameW) / 2));
    // in the middle of the screen
    const top = Math.max(1, Math.round(rows / 2 - blockH / 2)) + ENV_UP;

    const set = (r, c, chr, k) => {
      if (r < 0 || r >= rows || c < 0 || c >= cols) return -1;
      const i = r * cols + c;
      if (kind[i] === 1 && k === 2) return -1;            // shadow never covers a letter
      fixCh[i] = chr; kind[i] = k;
      return i;
    };
    const placeLines = fn => lines.forEach((l, li) => {
      const x0 = left + Math.round((nameW - l.width) / 2);
      const y0 = top + li * LINE_PITCH;
      l.rows.forEach((row, r) => row.forEach((on, c) => { if (on) fn(y0 + r, x0 + c); }));
    });
    placeLines((r, c) => set(r, c, '#', 1));
    placeLines((r, c) => set(r + 1, c + 1, ':', 2));
    nameCells = [];
    for (let i = 0; i < n; i++) if (kind[i]) nameCells.push(i);
    // when each cell of the name gives way to another page: top-left first, in a slanted band
    // (with a little scatter), so coming Home it forms again from the bottom-right
    nameTh = new Float32Array(n);
    {
      let c0 = cols, rr0 = rows, dMax = 1;
      for (const i of nameCells) { c0 = Math.min(c0, i % cols); rr0 = Math.min(rr0, (i / cols) | 0); }
      const d = i => (i % cols - c0) + (((i / cols) | 0) - rr0) * 2;
      for (const i of nameCells) dMax = Math.max(dMax, d(i));
      for (const i of nameCells) nameTh[i] = 0.06 + 0.36 * (0.7 * d(i) / dMax + 0.3 * hash01(i));
    }

    // intro line
    tag.r = top + nameH + 2;
    tag.right = false;
    tag.edge = left + nameW / 2;                     // middle, in columns
    tag.map = new Map(); tag.cells = new Map();
    // too wide for the screen (narrow phones): each language breaks onto two lines at the '|'
    tag.split = TAGS.some(t => tagCells(t).length > cols - 2);

    // [ + ]: centered under the intro, the note under that, the page links above the name
    const navR = tag.r + (tag.split ? 5 : 4);
    nav.layout(grid, left + nameW / 2, top, tag, navR);
    tree.layout(grid, navR);
    // the koi swim deeper (fainter) under the text block
    const blockW = Math.max(nameW, ...TAGS.map(t => Math.min(cols, tagCells(t).length)));
    koi.layout(grid, [(cols - blockW) / 2 * cw - cw, (nav.homeRow - 1) * chh, (cols + blockW) / 2 * cw + cw, (nav.musicRow + 2) * chh]);

    movable = nameCells.slice();
    const seen = new Set(movable);
    const addMov = i => { if (i >= 0 && i < n && !seen.has(i)) { seen.add(i); movable.push(i); } };
    for (let c = 0; c < cols * 2; c++) addMov(tag.r * cols + c);   // the intro's rows (their width changes)
  }

  // ── intro line ──
  // mode 'reveal': each cell forms out of garble on its own; 'sweep': the switch scrambles across
  // left to right; 'instant': no animation
  // keys are cell indices, so a two-line intro works the same as one line
  function setTag(idx, now, mode) {
    const parts = tag.split ? TAGS[idx].split(' | ').map((t, k, a) => k < a.length - 1 ? t + ' |' : t) : [TAGS[idx]];
    const next = new Map();
    parts.forEach((t, line) => {
      const cells = tagCells(t);
      const L = cells.length;
      const start = tag.right ? tag.edge - L : Math.round(tag.edge - L / 2);
      cells.forEach((c, k) => {
        const cc = start + k;
        if (cc >= 0 && cc < cols) next.set((tag.r + line) * cols + cc, c);
      });
    });
    const all = [...new Set([...tag.map.keys(), ...next.keys()])];
    let lo = Infinity, hi = -Infinity;
    for (const i of all) { lo = Math.min(lo, i % cols); hi = Math.max(hi, i % cols); }
    const st = new Map();
    for (const i of all) {
      const c = i % cols;
      let from, until;
      if (mode === 'instant') { from = until = 0; }
      else if (mode === 'reveal') { from = now + 0.4 + rnd() * 0.2; until = from + 0.2 + rnd() * 0.3; }   // right after the name
      else { from = now + (c - lo) / Math.max(1, hi - lo) * 0.7; until = from + 0.08 + rnd() * 0.16; }
      st.set(i, { old: mode === 'reveal' ? null : tag.map.get(i) || null, nu: next.get(i) || null, from, until });
    }
    // the two cells of a wide character switch together
    for (const [i, s] of st) {
      const pair = st.get(i + 1);
      if (!pair || !((s.old && s.old.w === 2) || (s.nu && s.nu.w === 2))) continue;
      const f = Math.min(s.from, pair.from), u = Math.max(s.until, pair.until);
      s.from = pair.from = f; s.until = pair.until = u;
    }
    tag.cells = st; tag.map = next; tag.idx = idx;
  }

  // ── click: the rain where the name sits turns to garble, then into the name ──
  function reveal(now) {
    state = 'reveal';
    revealAt = now;
    // first the name, then the intro, then the links, the [ + ], the note and the sapling all at once
    for (const i of nameCells) { hit[i] = now + rnd() * 0.2; settle[i] = hit[i] + 0.3 + rnd() * 0.45; }
    setTag(0, now, 'reveal');
    tag.nextAt = now + 1.2 + TAG_FIRST;
    const G = now + 0.95;                              // when the last group comes in
    nav.reveal(G);
    tree.reveal(G);
    koi.reveal(now);
  }

  // pointer position in canvas coordinates
  const local = e => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
  };
  cv.addEventListener('pointerdown', e => {
    const now = performance.now() / 1000;
    pointerKind = e.pointerType;
    const [x, y] = local(e);
    if (e.pointerType !== 'touch') pointer = { x, y };
    nav.input(pointer, pointerKind);
    if (state === 'rain') { reveal(now); return; }
    if (nav.press(e, x, y, now)) return;
    if (!nav.route && nav.progress === 0 && tree.press(e, x, y, now)) return;
    ripples.push({ x, y, t0: now, id: ++rippleId });
    koi.startle(x, y, now);
    if (ripples.length > 4) ripples.shift();
  });
  cv.addEventListener('pointermove', e => {
    pointerKind = e.pointerType;
    if (tree.dragging) tree.dragMove(e);
    else if (e.pointerType !== 'touch') {
      const [x, y] = local(e);
      pointer = { x, y };
    }
    nav.input(pointer, pointerKind);
  });
  cv.addEventListener('pointerup', tree.endDrag);
  cv.addEventListener('pointercancel', tree.endDrag);
  cv.addEventListener('pointerleave', () => {
    if (!tree.dragging) { pointer = null; nav.input(null, pointerKind); }
  });
  cv.addEventListener('click', e => {
    const [x, y] = local(e);
    nav.click(e, x, y, performance.now() / 1000);
  });

  function update(dt, now) {
    rain.update(dt);

    // intro line: switch language now and then
    if (state !== 'rain' && now >= tag.nextAt) {
      setTag((tag.idx + 1) % TAGS.length, now, 'sweep');
      tag.nextAt = now + TAG_EACH;
    }

    nav.update(dt, now);
    tree.update(dt, now, pointer, pointerKind, nav.progress);
    koi.update(dt, now, nav.route);

    const overTree = pointer && nav.progress === 0 && tree.canGrab(now, pointer.x, pointer.y);
    const cursor = tree.dragging ? 'grabbing'
      : state === 'rain' || tree.hovered || nav.hovered(now) ? 'pointer'
      : overTree ? 'grab' : 'default';
    if (cv.style.cursor !== cursor) cv.style.cursor = cursor;

    // ripples: as the ring passes a cell, nudge it outward; a spring pulls it home
    while (ripples.length && now - ripples[0].t0 >= RIPPLE_LIFE) ripples.shift();
    for (const R of ripples) {
      const age = now - R.t0, rad = age * RIPPLE_SPEED;
      const push = 105 * Math.pow(1 - age / RIPPLE_LIFE, 1.5);
      if (push < 15) continue;
      for (const i of movable) {
        if (rid[i] === R.id || now < settle[i]) continue;
        const dx = (i % cols + 0.5) * cw - R.x, dy = ((i / cols | 0) + 0.5) * chh - R.y;
        const d = Math.hypot(dx, dy);
        if (d > rad) continue;
        rid[i] = R.id;
        const a = Math.atan2(dy, dx) + (rnd() - 0.5) * 1.2;
        const s = push * (0.5 + rnd() * 0.7);
        vx[i] += Math.cos(a) * s; vy[i] += Math.sin(a) * s;
      }
    }
    const K = 55, C = 11;
    for (const i of movable) {
      if (!vx[i] && !vy[i] && !ox[i] && !oy[i]) continue;
      vx[i] += (-K * ox[i] - C * vx[i]) * dt; vy[i] += (-K * oy[i] - C * vy[i]) * dt;
      ox[i] += vx[i] * dt; oy[i] += vy[i] * dt;
      if (Math.abs(ox[i]) + Math.abs(oy[i]) < 0.05 && Math.abs(vx[i]) + Math.abs(vy[i]) < 0.5) ox[i] = oy[i] = vx[i] = vy[i] = 0;
    }
    tree.shake(now, dt);
    nav.knockButtons(now, dt);

    if (state === 'reveal' && now - revealAt > 3) state = 'done';
    if (state === 'done') {
      // once in a while a band of garble sweeps diagonally across the name, top-left to bottom-right
      glitchT -= dt;
      if (glitchT <= 0) {
        glitchT = 10 + rnd() * 8;
        sweepName(now);
      }
    }
  }

  // rows count double, since cells are about twice as tall as wide: the band then runs at 45 degrees
  function sweepName(now) {
    let c0 = cols, r0 = rows, dMax = 1;
    for (const i of nameCells) { c0 = Math.min(c0, i % cols); r0 = Math.min(r0, (i / cols) | 0); }
    const d = i => (i % cols - c0) + (((i / cols) | 0) - r0) * 2;
    for (const i of nameCells) dMax = Math.max(dMax, d(i));
    const SWEEP = 1.2;                               // seconds for the band to cross the whole name
    for (const i of nameCells) {
      if (now < settle[i]) continue;                 // already busy (forming, or knocked loose)
      scrambleFrom[i] = now + (d(i) / dMax) * SWEEP;
      settle[i] = scrambleFrom[i] + 0.1 + rnd() * 0.12;
    }
  }

  const loose = i => Math.abs(ox[i]) + Math.abs(oy[i]) > 2.5;

  // back to front: koi, rain, tree, sapling, then the name, intro and [ + ] on top
  // (each foreground glyph clears its own cell first, so what is behind never shows through it)
  function draw(now) {
    ctx.fillStyle = BGC;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = BGC;
    ctx.lineWidth = Math.max(2, fs * 0.28);
    ctx.lineJoin = 'round';
    maskStamp++;
    const nT = tree.prepare(now);

    // which intro cells show, and what
    tagShow.length = 0;
    for (const [i, s] of tag.cells) {
      let v = null, garb = false;
      if (now < s.from) v = s.old;
      else if (now < s.until) garb = (s.old && s.old.ch.trim()) || (s.nu && s.nu.ch.trim()) || (s.old && s.old.w === 0) || (s.nu && s.nu.w === 0);
      else v = s.nu;
      // on its way to another page the intro garbles away cell by cell (and forms again coming Home)
      const ps = pgState(0.07 + 0.37 * hash01(i * 7 + 3));
      if (ps === 2) continue;
      if (ps === 1 && ((v && v.ch.trim()) || garb)) garb = true;
      if (!garb && (!v || (v.w === 1 && v.ch === ' '))) continue;
      if (i < n && !GLYPH_HALO) mask[i] = kmask[i] = maskStamp;
      // the right half of a wide character is drawn by its left half (clearing it here would cut the glyph)
      if (!garb && v.w === 0) continue;
      tagShow.push([i, v, garb]);
    }
    nav.maskControls(now);

    koi.draw(now, nav.progress, maskStamp);
    rain.draw(now, state, revealAt, ripples, maskStamp);
    tree.draw(now, nT, nav.progress);

    // the name
    ctx.font = `${fs}px ${MONO}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const vis = visibleName;
    vis.length = 0;
    for (const i of nameCells) if (now >= hit[i] && now < gone[i] && pgState(nameTh[i]) < 2) vis.push(i);
    ctx.fillStyle = BGC;
    for (const i of vis) ctx.fillRect((i % cols) * cw + ox[i], ((i / cols) | 0) * chh + oy[i], cw + 0.5, chh + 0.5);
    for (const i of vis) {
      const px = (i % cols) * cw + ox[i], py = ((i / cols) | 0) * chh + oy0 + oy[i];
      if ((now < settle[i] && now >= scrambleFrom[i]) || (kind[i] !== 2 && loose(i)) || pgState(nameTh[i]) === 1) {
        // scrambled while forming, or while knocked loose; snaps back home as itself
        ctx.fillStyle = col((i % 7) ? 1 : 3, kind[i] === 2 ? 0.5 : 0.85);
        ctx.fillText(garbChar(i, now), px, py);
        continue;
      }
      ctx.fillStyle = kind[i] === 1 ? col(2, 0.95) : col(0, 0.4);
      ctx.fillText(fixCh[i], px, py);
    }

    // the intro line
    for (const [i, v, garb] of tagShow) {
      const px = (i % cols) * cw + ox[i], py = ((i / cols) | 0) * chh + oy[i];
      if (!GLYPH_HALO) {
        ctx.fillStyle = BGC;
        ctx.fillRect(px, py, cw * (v && v.w === 2 ? 2 : 1) + 0.5, chh + 0.5);
      }
      if (garb || loose(i)) {
        ctx.fillStyle = col((i % 7) ? 1 : 3, 0.7);
        glyph(garbChar(i, now), px, py + oy0);
      } else if (v.w === 2) {
        ctx.fillStyle = col(1, 0.62);
        glyph(v.ch, px + cw - fs / 2, py + oy0);
      } else if (v.w === 1) {
        ctx.fillStyle = col(1, 0.62);
        glyph(v.ch, px, py + oy0);
      }
    }

    drawProjects(now, nav.projectsVisible(now), W, H, fs,
      nav.pgTopY() + 1.65 * fs * NAV_SCALE, nav.footY() - 1.55 * fs * NAV_SCALE);
    nav.draw(now);
  }

  layout();
  // the canvas itself changing size (the window, zoom, anything taking room on the page);
  // the window's own resize too, in case only the pixel density changed
  new ResizeObserver(() => layout()).observe(cv);
  addEventListener('resize', layout);
  // no waiting: the name starts forming out of the rain as soon as the page is up
  requestAnimationFrame(() => { if (state === 'rain') reveal(performance.now() / 1000); });
  let last = performance.now();
  const frame = t => {
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    const now = t / 1000;
    update(dt, now);
    draw(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
