// Keep route, travel progress and all moving controls in one place. Changing the
// hash only changes the direction of travel. It never recreates the scene.
function createNavigation(scene, koi, rain) {
  const { ctx, MONO, BGC, NAV_SCALE, T_GOLD, T_GREEN, rnd, clamp, ease, lerp,
          col, glyph, garbChar, hash01, markRect, markHole, isMasked, knock } = scene;
  const Music = createMusic();
  let W, H, fs, cw, chh, cols, rows, oy0, tag;
  let pointer = null, pointerKind = 'mouse', revealed = false;

  // ── the pages: a row of links above the name, always showing. Another page lifts the row to the
  //    top, where it stays, and clears the rest away; Home plays the very same change backwards ──
  const PAGES = [{ label: 'Home', id: '' }, { label: 'About', id: 'about' }, { label: 'CV', id: 'cv' }, { label: 'Projects', id: 'projects' }];
  const PG_GAP = 4;                                // nav units between the links
  const PAGE_T = 0.8;                              // seconds for the whole change, either way
  const NAV_PAD = 2;                               // room inside the brackets of the [ + ]
  const routeNow = () => { const h = location.hash.replace(/^#\/?/, '').toLowerCase(); return PAGES.some(p => p.id === h) ? h : ''; };
  let route = routeNow();
  let pageP = route ? 1 : 0;                       // 0: Home, 1: another page; everything that moves follows this
  const TITLE = document.title;
  // the tab says which page it is on, kept short (Home has the full name; the fish is for when you are elsewhere)
  const pageTitle = () => { const p = PAGES.find(p => p.id === route); return route ? `${p.label} | ibcyc` : TITLE; };
  // while you are on another tab the title is a fish blowing bubbles. A frame a second: that is about
  // as often as a browser lets a tab in the background change anything
  const NB = '\u00A0';                             // spaces the tab bar would otherwise squeeze out
  const FISH = ['', ' o', '  O', '   \u00B0'].map(b => '><(((\u00B0>' + b.replace(/ /g, NB));
  let fishT = 0, fishK = 0;
  document.addEventListener('visibilitychange', () => {
    clearInterval(fishT);
    if (!document.hidden) { document.title = pageTitle(); return; }
    fishK = 0;
    document.title = FISH[0];
    fishT = setInterval(() => { fishK = (fishK + 1) % FISH.length; document.title = FISH[fishK]; }, 1000);
  });
  document.title = pageTitle();
  // the row under the intro where the [ + ] sits; the note is under that
  let navR = 0;
  let musReadyAt = Infinity;                      // the note: up after the reveal, hidden while the tree is grown
  let cmReadyAt = Infinity;                       // the [ + ]: up after the reveal, and it stays while the tree grows
  // the page links: each letter its own cell (garbles, gets knocked by ripples)
  const pg = { homeR: 0, cells: [], items: [], hover: -1, hoverAt: 0, hoverU: 0, bk: [], readyAt: Infinity };
  // ── the page links ──
  // The links, the [ + ] and the note are drawn in larger type; their positions are in those larger units.
  const navCw = () => cw * NAV_SCALE;
  // a cell with its turn at th: 0 still shows, 1 garbles, 2 gone (the rain shows through)
  const PB = 0.05;
  const pgState = (th, band = PB) => pageP === 0 || pageP <= th - band ? 0 : pageP < th + band ? 1 : 2;
  // the journeys: the page links up to the top, the [ + ] and the note down to the foot.
  // 0 at Home, 1 there; in between they travel as garble (see drawTransit)
  const navQ = () => clamp((pageP - 0.08) / 0.84, 0, 1);
  const footQ = () => clamp((pageP - 0.02) / 0.84, 0, 1);
  const moving = q => q > 0 && q < 1;
  const pgActive = () => PAGES.findIndex(p => p.id === route);
  const pgTopY = () => Math.max(chh * NAV_SCALE * 1.7, 24);
  // above the name at Home; on another page it sits at the top and stays there
  const pgHomeY = () => (pg.homeR + 0.5) * chh;
  const pgY = () => navQ() < 0.5 ? pgHomeY() : pgTopY();
  const pgX = u => W / 2 + u * navCw();

  function composePages(nameTop) {
    pg.homeR = Math.max(0, nameTop - (mus.r - navR));  // as far above the name as the note is below the [ + ]
    const total = PAGES.reduce((s, p) => s + p.label.length, 0) + PG_GAP * (PAGES.length - 1);
    const keep = pg.cells;
    pg.items = []; pg.cells = [];
    let u = -(total - 1) / 2;
    PAGES.forEach((p, k) => {
      pg.items.push({ u0: u, u1: u + p.label.length - 1 });
      for (let j = 0; j < p.label.length; j++) pg.cells.push({ k, u: u + j, ch: p.label[j], hit: Infinity, from: 0, settle: 0, ...body() });
      u += p.label.length + PG_GAP;
    });
    if (keep.length === pg.cells.length) pg.cells.forEach((e, j) => { e.hit = keep[j].hit; e.settle = keep[j].settle; });
    pg.bl = body(); pg.br = body();
    pg.bt = 0; pg.bItem = -1; pg.hover = -1;
  }

  // which link is under the pointer, or -1
  function pgZone(x, y, now) {
    if (!revealed || now < pg.readyAt || !pg.items.length || moving(navQ())) return -1;
    if (Math.abs(y - pgY()) > chh * NAV_SCALE * 0.95) return -1;
    const u = (x - W / 2) / navCw();
    return pg.items.findIndex(m => u >= m.u0 - 1.5 && u <= m.u1 + 1.5);
  }

  // a band of garble runs through a link, starting where it was touched
  function pgWave(k, uFrom, now) {
    for (const e of pg.cells) {
      if (e.k !== k || now < e.hit) continue;
      e.from = now + Math.abs(e.u - uFrom) * 0.05;
      e.settle = e.from + 0.1 + rnd() * 0.1;
    }
  }

  // hover: the band of garble, the word lights up, and a pair of brackets opens out from the
  // pointer to hold it (the same brackets as the [ + ])
  function stepPages(dt, now) {
    const h = pointerKind !== 'touch' && pointer ? pgZone(pointer.x, pointer.y, now) : -1;
    if (h !== pg.hover) {
      if (h >= 0) {
        const m = pg.items[h];
        pg.hoverU = clamp((pointer.x - W / 2) / navCw(), m.u0, m.u1);
        pgWave(h, pg.hoverU, now);
        if (pg.bItem !== h) pg.bt = 0;               // moved straight onto another link: open afresh there
        pg.bItem = h;
      }
      pg.hover = h;
    }
    pg.bt = clamp(pg.bt + (h >= 0 ? dt / 0.24 : -dt / 0.18), 0, 1);
    if (pg.bt === 0 && h < 0) pg.bItem = -1;
    // by the clock, not by frames: a slow frame must not drag the change out
    const rdt = clamp(now - (pg.lastT || now), 0, 0.25);
    pg.lastT = now;
    pageP = clamp(pageP + (route ? rdt : -rdt) / PAGE_T, 0, 1);
  }
  const pgBrackets = () => {
    const m = pg.items[pg.bItem], t = ease(pg.bt);
    return [lerp(pg.hoverU - 0.5, m.u0 - 1.2, t), lerp(pg.hoverU + 0.5, m.u1 + 1.2, t)];
  };

  // to another page (or Home): the address changes, and everything follows pageP there
  function goPage(id, now) {
    if (id === route) return;
    history.pushState(null, '', id ? '#' + id : location.pathname + location.search);
    applyRoute(now);
  }
  function applyRoute(now) {
    const was = route, nu = routeNow();
    if (nu === was) return;
    const a0 = pgActive();
    route = nu;
    const a1 = pgActive();
    // the gold passes from one link to the other
    for (const k of [a0, a1]) { const m = pg.items[k]; if (m) pgWave(k, (m.u0 + m.u1) / 2, now); }
    if (!document.hidden) document.title = pageTitle();   // (in the background the fish keeps the title)
    closeContact(now);
    if (!was && nu) koi.leave();                    // off to another page: the koi swim away
    if (was && !nu) koi.enter(now);                // back Home: they swim back in
  }
  // the browser's back and forward buttons
  addEventListener('popstate', () => applyRoute(performance.now() / 1000));
  addEventListener('hashchange', () => applyRoute(performance.now() / 1000));

  function maskPages(now) {
    if (!pg.items.length || now < pg.readyAt - 0.7 || moving(navQ())) return;
    const y = pgY(), last = pg.items[pg.items.length - 1];
    markRect(pgX(pg.items[0].u0 - 1.5), y - chh * 1.3, pgX(last.u1 + 1.5), y + chh * 1.3, false);
    for (const e of pg.cells) if (now >= e.hit) markHole(pgX(e.u - 0.35), y - chh * 0.6, pgX(e.u + 0.35), y + chh * 0.6);
  }
  function drawPages(now) {
    if (!pg.cells.length) return;
    const act0 = pgActive();
    if (moving(navQ())) {
      if (now >= pg.readyAt) drawTransit(pg.cells.map(e => ({ u: e.u, ch: e.ch, t: e.k === act0 ? T_GOLD : 2, a: e.k === act0 ? 0.88 : 0.6 })),
        { x: W / 2, y: pgHomeY() }, { x: W / 2, y: pgTopY() }, navQ(), 17, now);
      return;
    }
    ctx.font = `${fs * NAV_SCALE}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const y = pgY(), act = pgActive();
    pg.cells.forEach((e, j) => {
      if (now < e.hit) return;
      const garb = (now < e.settle && now >= e.from) || isLoose(e);
      const lit = e.k === pg.hover;
      ctx.fillStyle = garb ? col(e.k === act ? T_GOLD : (j % 7) ? 1 : 3, 0.8)
        : e.k === act ? col(T_GOLD, lit ? 1 : 0.88)
        : col(2, lit ? 1 : 0.6);
      glyph(garb ? garbChar(9600 + j * 13, now) : e.ch, pgX(e.u) + e.ox, y + e.oy);
    });
    if (pg.bt > 0 && pg.bItem >= 0) {
      const [a, b] = pgBrackets(), g = pg.bt < 0.5;   // they garble while they are on the move
      ctx.fillStyle = col(1, 0.6 * Math.min(1, pg.bt * 3));
      glyph(g || isLoose(pg.bl) ? garbChar(9590, now) : '[', pgX(a) + pg.bl.ox, y + pg.bl.oy);
      glyph(g || isLoose(pg.br) ? garbChar(9591, now) : ']', pgX(b) + pg.br.ox, y + pg.br.oy);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `${fs}px ${MONO}`;
  }

  // The journey between two spots. The glyphs draw in toward their middle as garble, fewer and
  // fewer of them; what is left runs along the rain as a streak with a tail of garble behind it;
  // at the other end the tail runs in and it opens out again into the glyphs. All of it follows
  // q (0 to 1), so going back runs it backwards (with the tail still behind, the way it moves).
  // gl: [{ u (nav units from the middle), ch, t (tone), a (brightness) }]
  const GATHER = 0.32;
  const travelDir = () => route ? 1 : -1;          // to another page: forward along the path; Home: back
  const TAIL_N = 12;
  const tailLen = () => TAIL_N * chh * 0.8;
  function pathLen(path) {
    let L = 0;
    for (let k = 1; k < path.length; k++) L += Math.hypot(path[k].x - path[k - 1].x, path[k].y - path[k - 1].y);
    return L;
  }
  // how far along the path the head is at q. Before the run it sits just short of the start, after it
  // just past the end, so that whichever end it is arriving at, its tail can still run in
  function headAt(q, L) {
    if (q < GATHER) return -(GATHER - q) / GATHER * tailLen();
    if (q > 1 - GATHER) return L + (q - (1 - GATHER)) / GATHER * tailLen();
    return ease((q - GATHER) / (1 - 2 * GATHER)) * L;
  }
  // glyphs spread out as they are (a = 0) or drawn in to their middle (a = 1), thinning out as they go
  function gatherGlyphs(gl, at, a, seed, now) {
    const n = navCw();
    const rank = gl.map((g, j) => hash01(seed * 7 + j * 13));
    const last = rank.indexOf(Math.max(...rank));            // the one that is left to make the trip
    gl.forEach((g, j) => {
      if (j !== last && rank[j] < a * 0.92) return;
      const x = at.x + g.u * n * (1 - a);
      const real = a < 0.22 && rank[j] > a * 4.5;             // near either end some still show themselves
      if (real && g.ch === ' ') return;
      ctx.fillStyle = real ? col(g.t, g.a) : col(g.t === T_GOLD ? T_GOLD : hash01(seed + j * 5) < 0.2 ? T_GREEN : 1, Math.min(1, g.a + 0.2));
      glyph(real ? g.ch : garbChar(seed * 31 + j * 7, now), x, at.y);
    });
  }
  // the streak: a bright head and a tail of flickering garble behind it, fading out, like a stream of the rain
  function streak(path, h, seed, now, headTone) {
    const L = pathLen(path), dir = travelDir(), sp = chh * 0.8;
    const at = d => {
      let k = 0;
      for (; k < path.length - 2; k++) {
        const s = Math.hypot(path[k + 1].x - path[k].x, path[k + 1].y - path[k].y);
        if (d <= s) break;
        d -= s;
      }
      const s = Math.hypot(path[k + 1].x - path[k].x, path[k + 1].y - path[k].y);
      const t = s ? clamp(d / s, 0, 1) : 0;
      return { x: lerp(path[k].x, path[k + 1].x, t), y: lerp(path[k].y, path[k + 1].y, t) };
    };
    const tick = Math.floor(now * 9);
    for (let k = TAIL_N; k >= 0; k--) {
      const d = h - dir * k * sp;
      if (d < 0 || d > L) continue;
      const p = at(d), f = 1 - k / (TAIL_N + 1);
      ctx.fillStyle = k === 0 ? col(headTone, 0.95)
        : k === 1 ? col(headTone, 0.7)
        : col(hash01(seed + k * 3 + tick) < 0.25 ? T_GREEN : 1, 0.8 * f * f);
      glyph(garbChar(seed * 53 + k * 11, now + k * 0.03), p.x, p.y);
    }
  }
  function transitFont() {
    ctx.font = `${fs * NAV_SCALE}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }
  function transitDone() {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `${fs}px ${MONO}`;
  }
  function drawTransit(gl, from, to, q, seed, now) {
    if (!moving(q) || !gl.length) return;
    transitFont();
    if (q < GATHER) gatherGlyphs(gl, from, ease(q / GATHER), seed, now);
    else if (q > 1 - GATHER) gatherGlyphs(gl, to, ease((1 - q) / GATHER), seed, now);
    const path = [from, to];
    streak(path, headAt(q, pathLen(path)), seed, now, gl.some(g => g.t === T_GOLD) ? T_GOLD : 2);
    transitDone();
  }
  // the [ + ] and the note travel as one: to another page the [ + ] runs down into the note, takes it
  // along, and at the foot the two open out side by side; coming Home they run up together and the
  // note is dropped off on the way, where it belongs
  function drawFootTransit(now) {
    const q = footQ();
    if (!moving(q) || !cm.vis) return;
    const n = navCw();
    const pc = { x: cm.cx, y: (cm.r + 0.5) * chh }, pm = { x: mus.cx, y: (mus.r + 0.5) * chh };
    const x0 = footCmX() - 2 * n, x1 = footMusX(), pf = { x: (x0 + x1) / 2, y: footY() };
    const plus = [-2, 0, 2].map((u, j) => ({ u, ch: '[+]'[j], t: 1, a: 0.6 }));
    const note = { ch: MUS_NOTE, t: mus.on ? T_GREEN : 1, a: mus.on ? 0.72 : 0.48 };
    const path = [pc, pm, pf], h = headAt(q, pathLen(path));
    const d1 = Math.hypot(pm.x - pc.x, pm.y - pc.y);
    transitFont();
    // the note waits at Home until the head reaches it (going back, it is left there as the head passes)
    if (now >= musReadyAt && h < d1 - chh * 0.4) {
      const g = h > d1 - chh * 2.5;
      ctx.fillStyle = g ? col(note.t, 0.7) : col(note.t, note.a);
      glyph(g ? garbChar(9001, now) : MUS_NOTE, pm.x, pm.y);
    }
    if (q < GATHER) gatherGlyphs(plus, pc, ease(q / GATHER), 29, now);
    else if (q > 1 - GATHER) {
      const both = plus.map(g => ({ ...g, u: (footCmX() + g.u * n - pf.x) / n })).concat([{ ...note, u: (x1 - pf.x) / n }]);
      gatherGlyphs(both, pf, ease((1 - q) / GATHER), 29, now);
    }
    streak(path, h, 29, now, 2);
    transitDone();
  }
  // the button: a single note under the [ + ], as far below it as the [ + ] is below the intro.
  // grey while the music is off, light green while it plays; under the mouse it garbles open
  // into words (from the middle out) and closes back into the note when the mouse leaves
  const MUS_NOTE = '\u266B', MUS_WORDS = ['play music', 'pause music'];
  const mus = { on: false, r: 0, cx: 0, e: null, vis: false, hover: false, p: 0, flick: 0, waves: [] };
  function composeMusic(centerCol) {
    mus.r = navR + (navR - tag.r - (tag.split ? 1 : 0));
    mus.cx = centerCol * cw;                                 // exactly under the + of the [ + ]
    mus.e = { hit: Infinity, settle: 0, gone: Infinity };
    mus.vis = false; mus.p = 0;
  }
  // on another page the [ + ] and the note sit side by side at the foot of the screen, the note on the
  // right; it steps aside while the [ + ] is open, and its words open to the right instead of both ways
  const atFoot = () => footQ() >= 0.5;
  const footY = () => H - Math.max(chh * NAV_SCALE * 1.4, 20);
  const footCmX = () => W / 2 - 1.5 * navCw();
  const footMusX = () => Math.max(W / 2 + 3.5 * navCw(), footCmX() + (cmRight() + 3) * navCw());
  const musX = () => atFoot() ? footMusX() : mus.cx;
  const musMidY = () => atFoot() ? footY() : (mus.r + 0.5) * chh;
  const musWordX = (j, mid) => musX() + (atFoot() ? j : j - mid) * navCw();
  // hidden while the tree is grown at Home; on another page the tree is gone, so it is back
  const musVisible = now => revealed && (now >= musReadyAt || pageP > 0.5);
  const musHalf = () => Math.max(navCw() * 1.6, (MUS_WORDS[1].length / 2 + 1) * navCw() * mus.p);
  function musZone(x, y, now) {
    if (!mus.vis || !musVisible(now) || moving(footQ())) return false;
    if (Math.abs(y - musMidY()) >= chh * 1.1) return false;
    if (!atFoot()) return Math.abs(x - mus.cx) < musHalf();
    return x > musX() - navCw() * 1.6 && x < musX() + Math.max(navCw() * 1.6, (MUS_WORDS[1].length + 1) * navCw() * mus.p);
  }
  function toggleMusic(now) {
    mus.on = !mus.on;
    if (mus.on) Music.start(); else Music.stop();
    mus.e.settle = now + 0.12 + rnd() * 0.12;      // the note garbles, then comes back in its new colour
    mus.flick = now + 0.25;                        // the words re-garble into their new meaning
    mus.waves.push({ t0: now, on: mus.on, seed: (rnd() * 1e6) | 0 });
    if (mus.waves.length > 3) mus.waves.shift();
  }
  function stepMusic(dt, now) {
    const want = musVisible(now), e = mus.e;
    if (want && !mus.vis) { mus.vis = true; e.hit = now + rnd() * 0.15; e.settle = e.hit + 0.25 + rnd() * 0.2; e.gone = Infinity; }
    else if (!want && mus.vis) {
      mus.vis = false;
      if (now >= e.hit) e.settle = e.gone = now + 0.08 + rnd() * 0.2; else e.hit = Infinity;
    }
    mus.hover = !!(pointerKind !== 'touch' && pointer && musZone(pointer.x, pointer.y, now));
    mus.p = clamp(mus.p + (mus.hover && mus.vis ? dt / 0.32 : -dt / 0.26), 0, 1);
    if (mus.waves.length) mus.waves = mus.waves.filter(w => now - w.t0 < WAVE_LIFE);
  }
  // the rain stays out from behind the note (or the words)
  function maskMusic(now) {
    const e = mus.e;
    if (!e || now < e.hit || now >= e.gone || moving(footQ())) return;
    const y0 = musMidY() - chh * 0.6, y1 = musMidY() + chh * 0.6;
    if (ease(mus.p) < 0.2) markHole(musX() - navCw() * 0.4, y0, musX() + navCw() * 0.4, y1);
    const word = MUS_WORDS[mus.on ? 1 : 0], mid = (word.length - 1) / 2;
    if (ease(mus.p) > 0.04) for (let j = 0; j < word.length; j++) {
      if (word[j] === ' ') continue;
      const x = musWordX(j, mid);
      markHole(x - navCw() * 0.35, y0, x + navCw() * 0.35, y1);
    }
  }

  // pressed, it sends out a burst of garble sideways: a fast front that slows as it spreads,
  // bands of brighter and dimmer marks rolling through it, the rows above and below trailing
  // a little behind, and the rain it passes left faintly glowing
  const WAVE_LIFE = 1.5, WAVE_REACH = 38;
  function drawWaves(now) {
    if (!mus.waves.length) return;
    ctx.font = `${fs}px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const c0 = Math.round((musX() - cw / 2) / cw), r0 = Math.floor(musMidY() / chh), tick = Math.floor(now * 20);
    for (const w of mus.waves) {
      const a = now - w.t0, fade = Math.pow(1 - a / WAVE_LIFE, 0.8);
      const front = 2 + WAVE_REACH * (1 - Math.exp(-a * 2.6));
      const tone = w.on ? T_GREEN : 1;
      for (const side of [-1, 1]) {
        for (let d = 2; d <= front; d++) {
          const behind = front - d;
          const reach = Math.pow(1 - d / (WAVE_REACH + 4), 0.5);
          const bands = 0.72 + 0.28 * Math.cos(behind * 1.3 - a * 12);
          const base = Math.exp(-behind / 8) * bands * fade * reach;
          // the middle row carries the wave; the rows beside it trail it, and the outer rows throw sparks
          for (const dr of [0, -1, 1, -2, 2]) {
            const ad = Math.abs(dr);
            let k = base;
            if (ad === 1) { if (behind < 1) continue; k *= 0.55 * Math.exp(-(behind - 1) / 5); }
            if (ad === 2) { if (behind < 1.5 || behind > 5 || hash01(w.seed + d * 31 + dr * 7 + tick) < 0.6) continue; k *= 0.35; }
            const c = c0 + side * d, r = r0 + dr;
            if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
            const i = r * cols + c;
            k *= 0.6 + 0.4 * hash01(i * 977 + tick + w.seed);   // a glitchy flicker
            if (k < 0.05) continue;
            if (isMasked(i)) continue;             // never over the intro, the nav or the trees
            rain.glow(i, k * 0.3);           // the rain it passes keeps a faint glow
            const x = c * cw, y = r * chh;
            ctx.fillStyle = BGC;
            ctx.fillRect(x, y, cw, chh);
            const lead = behind < 1 && !ad;                   // the front edge burns white
            ctx.fillStyle = col(lead ? 1 : tone, lead ? Math.min(1, 0.5 + k) : Math.min(1, 0.12 + 0.88 * k));
            ctx.fillText(garbChar(w.seed + i * 3, now + d * 0.013), x, y + oy0);
          }
        }
      }
    }
  }

  function drawMusic(now) {
    const e = mus.e;
    if (!e) return;
    drawWaves(now);
    if (moving(footQ())) return;                   // on its way with the [ + ] (drawFootTransit)
    if (now < e.hit || now >= e.gone) return;
    const F = fs * NAV_SCALE, y = musMidY(), tone = mus.on ? T_GREEN : 1;
    ctx.font = `${F}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const word = MUS_WORDS[mus.on ? 1 : 0], n = word.length, mid = (n - 1) / 2;
    const p = ease(mus.p);
    if (p < 0.2) {                                 // the note, while the words are closed
      ctx.fillStyle = col(tone, mus.on ? 0.72 : 0.48);
      const nb = mus.nb || body();
      const g = now < e.settle || p > 0.04 || isLoose(nb) ? garbChar(9001, now) : MUS_NOTE;
      // centre the glyph's ink, not its box (the note comes from a fallback font with uneven sides)
      const m = ctx.measureText(g), inkMid = ((m.actualBoundingBoxRight || 0) - (m.actualBoundingBoxLeft || 0)) / 2;
      glyph(g, musX() - inkMid + nb.ox, y + nb.oy);
    }
    if (p > 0.04) {                                // the words open from the middle out
      for (let j = 0; j < n; j++) {
        const edge = atFoot() ? j / Math.max(1, n - 1) : mid ? Math.abs(j - mid) / mid : 0;   // from the note outward
        const show = p - edge * 0.55;              // when this letter's turn comes
        if (show <= 0) continue;
        const lb = (mus.lb && mus.lb[j]) || body();
        const x = musWordX(j, mid) + lb.ox;
        const garb = show < 0.4 || now < mus.flick || now < e.settle || isLoose(lb);
        if (!garb && word[j] === ' ') continue;
        ctx.fillStyle = col(tone, garb ? 0.55 : mus.on ? 0.85 : 0.75);
        glyph(garb ? garbChar(9200 + j * 13, now) : word[j], x, y + lb.oy);
      }
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `${fs}px ${MONO}`;
  }

  // ── a glyph that a ripple can knock loose: pushed outward as the ring passes, sprung back home ──
  const body = () => ({ ox: 0, oy: 0, vx: 0, vy: 0, rid: 0 });
  const isLoose = e => !!e && Math.abs(e.ox) + Math.abs(e.oy) > 2.5;   // scrambled while knocked loose
  // the note (and its words) and the envelope (and its menu) get knocked about like the [ + ]
  function knockButtons(now, dt) {
    const n = navCw();
    if (mus.e) {
      mus.nb = mus.nb || body();
      knock(mus.nb, musX(), musMidY(), now, dt);
      const word = MUS_WORDS[mus.on ? 1 : 0], mid = (word.length - 1) / 2;
      mus.lb = mus.lb || [];
      for (let j = 0; j < word.length; j++) knock(mus.lb[j] = mus.lb[j] || body(), musWordX(j, mid), musMidY(), now, dt);
    }
    if (cm.icon) {
      const x = cmX();
      knock(cm.ib, x, cmMidY(), now, dt);
      knock(cm.bl, x + cmLeft() * n, cmMidY(), now, dt);
      knock(cm.br, x + cmRight() * n, cmMidY(), now, dt);
      for (const g of cm.glyphs) if (g.c) knock(g.c, x + g.u * n, cmMidY(), now, dt);
    }
    const y = pgY();
    for (const e of pg.cells) if (now >= e.hit) knock(e, pgX(e.u), y, now, dt);
    if (pg.bItem >= 0) { const [a, b] = pgBrackets(); knock(pg.bl, pgX(a), y, now, dt); knock(pg.br, pgX(b), y, now, dt); }
  }

  // ══════════════════════════════════════════════════════════════════
  //  Contact: the [ + ] under the intro opens into the ways to reach me. Each link shows its
  //  name; under the mouse the name garbles into the address itself. Email copies on click.
  // ══════════════════════════════════════════════════════════════════
  const CONTACT = [
    { label: 'Email', value: 'contact@ibcyc.com', copy: 'contact@ibcyc.com' },
    { label: 'GitHub', value: 'https://github.com/ibcyc', href: 'https://github.com/ibcyc' },
  ];
  const CM_GAP = 6;                                // wide enough that the pointer which opened it lands between the links
  const CM_ICON = '+';
  const cm = { r: 0, cx: 0, vis: false, icon: null, open: false, openedAt: 0, closeAt: Infinity, t: 0,
               hl: 1, hr: 1, hover: -1, hk: 0, copied: -1, copiedAt: -9, glyphs: [], cells: new Map(), ranges: [] };
  function composeContact(centerCol) {
    cm.r = navR;
    cm.cx = centerCol * cw;                        // the note sits right under the +
    cm.icon = { hit: Infinity, settle: 0, gone: Infinity };
    cm.ib = body(); cm.bl = body(); cm.br = body();
    cm.vis = false; cm.open = false; cm.t = 0; cm.hl = cm.hr = 1; cm.hover = -1; cm.glyphs = []; cm.cells = new Map();
  }
  const cmX = () => atFoot() ? footCmX() : cm.cx;
  const cmMidY = () => atFoot() ? footY() : (cm.r + 0.5) * chh;
  // the links between the brackets, in nav units from the middle. Each link keeps its own centre: the one
  // under the mouse grows into its address around that centre and the others step aside, so the
  // pointer stays on the link it is reading
  function cmLayout(now) {
    const copied = cm.copied >= 0 && now - cm.copiedAt < 1.3;
    const words = CONTACT.map((it, k) => copied && k === cm.copied ? 'Copied!' : k === cm.hover ? it.value : it.label);
    const total = CONTACT.reduce((n, it) => n + it.label.length, 0) + CM_GAP * (CONTACT.length - 1);
    let x = -(total - 1) / 2;
    const s = CONTACT.map((it, k) => {             // where each word starts: centred where its name sits
      const c = x + (it.label.length - 1) / 2;
      x += it.label.length + CM_GAP;
      return c - (words[k].length - 1) / 2;
    });
    const a = cm.hover >= 0 ? cm.hover : copied ? cm.copied : -1;
    if (a >= 0) {
      for (let k = a + 1; k < s.length; k++) s[k] = Math.max(s[k], s[k - 1] + words[k - 1].length + CM_GAP);
      for (let k = a - 1; k >= 0; k--) s[k] = Math.min(s[k], s[k + 1] - CM_GAP - words[k].length);
    }
    const glyphs = [], ranges = [];
    words.forEach((w, k) => {
      ranges.push([s[k], s[k] + w.length - 1]);
      for (let i = 0; i < w.length; i++) if (w[i] !== ' ') glyphs.push({ id: k * 100 + i, u: s[k] + i, ch: w[i], k });
    });
    return { glyphs, ranges, hl: -s[0] + NAV_PAD + 1, hr: ranges[ranges.length - 1][1] + NAV_PAD + 1 };
  }
  // where the brackets sit, in nav units from the middle (closed, they hold the +)
  const cmLeft = () => -(2 + (cm.hl - 2) * ease(cm.t));
  const cmRight = () => 2 + (cm.hr - 2) * ease(cm.t);
  function cmZone(x, y, now) {
    if (!cm.vis || !revealed || now < cmReadyAt || moving(footQ())) return null;
    const u = (x - cmX()) / navCw();
    if (cm.open && Math.abs(y - cmMidY()) > chh * NAV_SCALE * 0.95) return null;
    if (!cm.open) return Math.abs(u) < 3 && Math.abs(y - cmMidY()) < chh * NAV_SCALE * 0.95 ? { zone: 'icon', item: -1 } : null;
    if (u < cmLeft() - 1 || u > cmRight() + 1) return null;
    const item = cm.ranges.findIndex(([a, b]) => u >= a - 1 && u <= b + 1);
    return item >= 0 ? { zone: 'item', item } : { zone: 'bar', item: -1 };
  }
  function openContact(now) {
    if (cm.open) return;
    cm.open = true; cm.openedAt = now; cm.closeAt = Infinity;
    if (now >= cm.icon.hit && now < cm.icon.gone) cm.icon.settle = cm.icon.gone = now + 0.04 + rnd() * 0.06;
  }
  function closeContact(now) {
    if (!cm.open) return;
    cm.open = false; cm.hover = -1; cm.closeAt = Infinity;
    for (const c of cm.cells.values()) c.closing = true;   // everything inside scrambles as the brackets close
  }
  function copyText(t) {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = t; ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (_) {}
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).catch(fallback);
    else fallback();
  }
  function activateContact(k, e, now) {
    const it = CONTACT[k];
    if (it.copy) { copyText(it.copy); cm.copied = k; cm.copiedAt = now; return; }
    if (it.href) window.open(it.href, '_blank', 'noopener');
  }
  function stepContact(dt, now) {
    const want = revealed && now >= cmReadyAt, ic = cm.icon;
    if (!ic) return;
    if (want && !cm.vis) { cm.vis = true; ic.hit = now + rnd() * 0.15; ic.settle = ic.hit + 0.25 + rnd() * 0.2; ic.gone = Infinity; }
    else if (!want && cm.vis) {
      closeContact(now); cm.t = 0; cm.vis = false;
      if (now >= ic.hit) ic.settle = ic.gone = now + 0.08 + rnd() * 0.2; else ic.hit = Infinity;
    }
    // with a mouse: hovering the envelope opens it; it folds back shortly after the pointer leaves
    const z = pointer ? cmZone(pointer.x, pointer.y, now) : null;
    if (pointerKind !== 'touch') {
      if (z && z.zone === 'icon') openContact(now);
      if (cm.open) {
        if (z) cm.closeAt = Infinity;
        else if (cm.closeAt === Infinity) cm.closeAt = now + 0.35;
        if (now >= cm.closeAt) closeContact(now);
      }
      // a link stays hovered over its own (longer) address; the gaps between links don't drop it
      if (cm.open && z && z.zone === 'item' && now - cm.openedAt > 0.3) cm.hover = z.item;
      else if (!z) cm.hover = -1;
    }
    cm.hk += ((cm.hover >= 0 ? 1 : 0) - cm.hk) * Math.min(1, dt * 10);
    cm.t = clamp(cm.t + (cm.open ? dt / 0.32 : -dt / 0.26), 0, 1);
    const L = cmLayout(now);
    cm.hl += (L.hl - cm.hl) * Math.min(1, dt * 12);
    cm.hr += (L.hr - cm.hr) * Math.min(1, dt * 12);
    cm.ranges = L.ranges;
    // each letter garbles when it changes, and when the brackets uncover it; while closing, everything garbles
    const lo = cmLeft() + 0.5, hi = cmRight() - 0.5, seen = new Set();
    for (const g of L.glyphs) {
      seen.add(g.id);
      let c = cm.cells.get(g.id);
      if (!c) cm.cells.set(g.id, c = { ch: g.ch, settle: 0, inside: false, closing: false, ...body() });
      const inside = cm.t > 0.04 && g.u > lo && g.u < hi;
      if (!cm.open) c.closing = true;
      else if (c.closing) { c.closing = false; c.inside = false; }   // reopened: start fresh
      if (c.ch !== g.ch) { c.ch = g.ch; c.settle = Math.max(c.settle, now + 0.04 + rnd() * 0.2); }
      if (inside && !c.inside) c.settle = now + 0.12 + rnd() * 0.22;
      c.inside = inside;
      g.c = c;
    }
    for (const id of cm.cells.keys()) if (!seen.has(id)) cm.cells.delete(id);
    cm.glyphs = L.glyphs;
    // the envelope comes back once the brackets have nearly closed
    if (!cm.open && cm.t < 0.15 && cm.vis && now >= ic.gone) { ic.hit = now; ic.settle = now + 0.1 + rnd() * 0.12; ic.gone = Infinity; }
  }
  function maskContact(now) {
    if (!cm.vis || moving(footQ())) return;
    const y0 = cmMidY() - chh * 1.3, y1 = cmMidY() + chh * 1.3, hy0 = cmMidY() - chh * 0.6, hy1 = cmMidY() + chh * 0.6;
    const ic = cm.icon, n = navCw();
    if (now >= ic.hit && now < ic.gone) markHole(cmX() - n * 0.45, hy0, cmX() + n * 0.45, hy1);
    if (cm.t <= 0 && now < ic.hit) return;
    const L = cmLeft(), R = cmRight();
    markRect(cmX() + (L - 0.5) * n, y0, cmX() + (R + 0.5) * n, y1, false);
    for (const u of [L, R]) markHole(cmX() + (u - 0.35) * n, hy0, cmX() + (u + 0.35) * n, hy1);
    for (const g of cm.glyphs) if (g.c && g.c.inside) markHole(cmX() + (g.u - 0.35) * n, hy0, cmX() + (g.u + 0.35) * n, hy1);
  }
  function drawContact(now) {
    const ic = cm.icon;
    if (!ic || !cm.vis && now >= ic.gone) return;
    if (moving(footQ())) { drawFootTransit(now); return; }   // on its way between Home and the foot of another page
    ctx.font = `${fs * NAV_SCALE}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const y = cmMidY(), n = navCw();
    if (now >= ic.hit && now < ic.gone) {
      ctx.fillStyle = col(1, 0.6);
      glyph(now < ic.settle || isLoose(cm.ib) ? garbChar(9301, now) : CM_ICON, cmX() + cm.ib.ox, y + cm.ib.oy);
    }
    if (cm.t > 0 || (cm.vis && now >= ic.hit)) {
      const forming = cm.t === 0 && now < ic.settle;   // the brackets form with the +
      ctx.fillStyle = col(1, 0.6);
      glyph(forming || isLoose(cm.bl) ? garbChar(9390, now) : '[', cmX() + cmLeft() * n + cm.bl.ox, y + cm.bl.oy);
      glyph(forming || isLoose(cm.br) ? garbChar(9391, now) : ']', cmX() + cmRight() * n + cm.br.ox, y + cm.br.oy);
    }
    if (cm.t > 0) {
      const copied = cm.copied >= 0 && now - cm.copiedAt < 1.3;
      for (const g of cm.glyphs) {
        const c = g.c;
        if (!c || !c.inside) continue;
        const garb = c.closing || now < c.settle || isLoose(c);
        const lit = g.k === cm.hover;
        ctx.fillStyle = garb ? col((g.id % 7) ? 1 : 3, 0.8)
          : copied && g.k === cm.copied ? col(T_GREEN, 0.9)
          : col(2, 0.72 + 0.28 * (lit ? cm.hk : 0));
        glyph(garb ? garbChar(9400 + g.id * 17, now) : g.ch, cmX() + g.u * n + c.ox, y + c.oy);
      }
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `${fs}px ${MONO}`;
  }

  function layout(grid, centerCol, nameTop, intro, controlsRow) {
    ({ W, H, fs, cw, chh, cols, rows, oy0 } = grid);
    tag = intro;
    navR = controlsRow;
    composeMusic(centerCol);
    composeContact(centerCol);
    composePages(nameTop);
  }
  function afterResize() {
    musReadyAt = cmReadyAt = pg.readyAt = 0;
    for (const e of pg.cells) { e.hit = 0; e.settle = 0; }
  }
  function reveal(G) {
    revealed = true;
    for (const e of pg.cells) { e.hit = G + rnd() * 0.15; e.from = 0; e.settle = e.hit + 0.2 + rnd() * 0.3; }
    pg.readyAt = G + 0.4;
    musReadyAt = G;
    cmReadyAt = G;
  }
  function input(xy, kind) {
    pointer = xy;
    pointerKind = kind;
  }
  function press(e, x, y, now) {
    if (musZone(x, y, now)) { toggleMusic(now); return true; }
    const cz = cmZone(x, y, now);
    if (cz) {
      if (cz.zone === 'icon') openContact(now);
      else if (cz.zone === 'bar' && e.pointerType === 'touch') closeContact(now);
      return true;
    }
    if (cm.open && e.pointerType === 'touch') closeContact(now);
    return pgZone(x, y, now) >= 0;
  }
  function click(e, x, y, now) {
    const k = pgZone(x, y, now);
    if (k >= 0) {
      if (e.pointerType === 'touch') pgWave(k, (x - W / 2) / navCw(), now);   // no hover on phones: the tap sends the garble
      goPage(PAGES[k].id, now);
    }
    const cz = cmZone(x, y, now);
    if (cz && cz.zone === 'item' && now - cm.openedAt > 0.35) activateContact(cz.item, e, now);
  }
  function update(dt, now) {
    stepPages(dt, now);
    stepMusic(dt, now);
    stepContact(dt, now);
  }
  function maskControls(now) {
    maskPages(now);
    maskMusic(now);
    maskContact(now);
  }
  function draw(now) {
    drawMusic(now);
    drawContact(now);
    drawPages(now);
  }
  return {
    layout, afterResize, reveal, input, press, click, update, maskControls, draw,
    pgState, knockButtons, pgTopY, footY,
    setMusicReady(time) { musReadyAt = time; },
    get route() { return route; },
    get progress() { return pageP; },
    get homeRow() { return pg.homeR; },
    get musicRow() { return mus.r; },
    projectsVisible(now) { return route === 'projects' && pageP === 1 && now >= pg.readyAt; },
    hovered(now) {
      const cz = pointer && cmZone(pointer.x, pointer.y, now);
      return mus.hover || (cz && cz.zone !== 'bar') || pg.hover >= 0;
    }
  };
}
