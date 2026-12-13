'use strict';
/*
  簡化物理。座標單位是「格」，(x+0.5, y+0.5) 是格子中心。
  輸送帶是兩個轉軸中心連成的線段；長度用等比空間量（y 乘上 ASPECT，因為格子是瘦長的）。
  物件在輸送帶上時「貼著」：用 (belt, s) 表示，s 是從 P0 量起的距離。
  P0 = x 較小的那端（直的輸送帶取下面那端）；轉動方向 r=+1 時往 P1 走，也就是往右 / 往上。
*/
(() => {
  const WS = window.WS, store = WS.store;
  const sim = WS.sim = {};
  const ASPECT = 1.8;
  sim.ASPECT = ASPECT;

  sim.partAt = (st, type, x, y) => st.parts.find(p => p.type === type && p.x === x && p.y === y);
  sim.byId = (st, id) => st.parts.find(p => p.id === id);
  sim.beltsOf = (st, axleId) => st.parts.filter(p => p.type === 'belt' && (p.a === axleId || p.b === axleId));

  // 動力：馬達 → 正上方的轉軸 → 經過輸送帶與共用轉軸傳遍整串。同一串裡方向衝突就卡住。
  sim.power = st => {
    const axles = st.parts.filter(p => p.type === 'axle');
    const adj = new Map(axles.map(a => [a.id, []]));
    for (const b of st.parts) if (b.type === 'belt' && adj.has(b.a) && adj.has(b.b)) { adj.get(b.a).push(b.b); adj.get(b.b).push(b.a); }
    const comp = new Map(); let ci = 0;
    for (const a of axles) {
      if (comp.has(a.id)) continue;
      const q = [a.id]; comp.set(a.id, ci);
      while (q.length) { const x = q.pop(); for (const y of adj.get(x)) if (!comp.has(y)) { comp.set(y, ci); q.push(y); } }
      ci++;
    }
    const cdir = new Map(), jam = new Set(), driven = new Set();
    for (const m of st.parts) {
      if (m.type !== 'motor') continue;
      const ax = sim.partAt(st, 'axle', m.x, m.y - 1);
      if (!ax) continue;
      const c = comp.get(ax.id); driven.add(c);
      if (!m.dir) continue;
      if (cdir.has(c) && cdir.get(c) !== m.dir) jam.add(c); else cdir.set(c, m.dir);
    }
    // 每條輸送帶的方向（r = +1 往 P1、-1 往 P0）沿著整串傳下去：
    // 流進一個轉軸的東西，一定要從同一個轉軸接著的下一條流出去。
    // 這樣「往右 → 往下 → 往右」的階梯也能一路接上，垂直那段會是往下。
    const belts = st.parts.filter(b => b.type === 'belt' && adj.has(b.a) && adj.has(b.b));
    const ends = new Map(belts.map(b => { const G = sim.geo(st, b, null); return [b.id, G ? { a0: G.a0, a1: G.a1, dx: Math.abs(G.x1 - G.x0) } : null]; }));
    const byAxle = new Map(axles.map(a => [a.id, []]));
    for (const b of belts) if (ends.get(b.id)) { byAxle.get(b.a).push(b); byAxle.get(b.b).push(b); }
    const br = new Map(), bk = new Map();
    for (const m of st.parts) {
      if (m.type !== 'motor' || !m.dir) continue;
      const ax = sim.partAt(st, 'axle', m.x, m.y - 1); if (!ax) continue;
      const c = comp.get(ax.id); if (jam.has(c)) continue;
      // 馬達那個轉軸上的第一條（優先比較橫的那條）：正轉就是往右（直的就是往上）
      const first = byAxle.get(ax.id).slice().sort((p, q) => ends.get(q.id).dx - ends.get(p.id).dx)[0];
      if (!first) continue;
      const mine = new Map([[first.id, m.dir]]), q = [first];
      let bad = false;
      while (q.length && !bad) {
        const b = q.shift(), e = ends.get(b.id), r = mine.get(b.id);
        for (const axId of [e.a0, e.a1]) {
          const into = (r > 0 && axId === e.a1) || (r < 0 && axId === e.a0);
          for (const h of byAxle.get(axId)) {
            if (h.id === b.id) continue;
            const he = ends.get(h.id);
            const hr = into ? (he.a0 === axId ? 1 : -1) : (he.a1 === axId ? 1 : -1);
            if (mine.has(h.id)) { if (mine.get(h.id) !== hr) bad = true; continue; }
            mine.set(h.id, hr); q.push(h);
          }
        }
      }
      // 同一串有兩個馬達、算出來方向打架 → 整串卡住
      for (const [id, r] of mine) if (br.has(id) && br.get(id) !== r) bad = true;
      if (bad) { jam.add(c); continue; }
      for (const [id, r] of mine) br.set(id, r);
      // 馬達正下方的加速模塊：整串輸送帶跟著變快（兩個馬達都有就取快的）
      const k = sim.boostMul(st, m);
      for (const id of mine.keys()) bk.set(id, Math.max(bk.get(id) || 0, k));
    }
    for (const b of belts) if (jam.has(comp.get(b.a))) br.delete(b.id);
    const rot = new Map();
    for (const a of axles) { const c = comp.get(a.id); rot.set(a.id, jam.has(c) ? 0 : (cdir.get(c) || 0)); }
    return { rot, br, bk, comp, jam, driven };
  };

  sim.geo = (st, b, pw) => {
    const A = sim.byId(st, b.a), B = sim.byId(st, b.b);
    if (!A || !B) return null;
    let p = A, q = B;
    if (B.x < A.x || (B.x === A.x && B.y > A.y)) { p = B; q = A; }
    const x0 = p.x + 0.5, y0 = p.y + 0.5, x1 = q.x + 0.5, y1 = q.y + 0.5;
    const L = Math.hypot(x1 - x0, (y1 - y0) * ASPECT) || 0.001;
    return { id: b.id, a0: p.id, a1: q.id, x0, y0, x1, y1, L, r: pw ? pw.br.get(b.id) || 0 : 0, k: pw ? pw.bk.get(b.id) || 1 : 1 };
  };
  // 加速模塊倍率：馬達正下方那格；升降機看 lift 欄位
  sim.boostMul = (st, m) => { const b = st.parts.find(q => q.type === 'boost' && !q.lift && !q.gen && !q.claw && q.x === m.x && q.y === m.y + 1); return b ? b.mul * (b._burst > performance.now() ? 2 : 1) : 1; };
  sim.liftMul = (st, e) => { const b = st.parts.find(q => q.type === 'boost' && q.lift === e.id); return b ? b.mul * (b._burst > performance.now() ? 2 : 1) : 1; };

  // 箱子：東西越多箱子越大。等級 L：內寬 5+2L、內高 1+L，每一列放 3+L 個（一個字一個空格）
  sim.BOX_MAX = 30;
  sim.boxLevel = n => { let L = 0; while (L < 4 && (3 + L) * (1 + L) < n) L++; return L; };
  sim.boxGeo = (p, n) => {
    const L = sim.boxLevel(n), half = L + 3;
    return { L, iw: 5 + 2 * L, ih: 1 + L, per: 3 + L, left: p.x - half, right: p.x + half, top: p.y - L - 2, bottom: p.y };
  };
  sim.boxCount = (st, p) => st.items.reduce((a, i) => a + (i.box === p.id ? 1 : 0), 0);
  // 疊在派發點正上方的箱子：放出來的東西從派發點出去
  sim.boxOutlet = (st, p) => st.parts.find(o => o.type === 'outlet' && o.y === p.y + 1 && o.x + 2 === p.x) || null;
  // 派發點出口的位置與速度。東西的 y 是「底部」：一出來就在出口正下方，
  // 下面最近的輸送帶一定接得到（以前電池整顆放在出口下面，底部會跑到近的輸送帶下面直接掉下去）
  sim.outletExit = (o, bat) => {
    const side = o.out === 'left' ? -1 : o.out === 'right' ? 1 : 0;
    return side ? { x: side < 0 ? o.x - 1.5 : o.x + 6.5, y: o.y + 0.9, vx: side * 6 } : { x: o.x + 2.5, y: o.y + 2.2, vx: 0 };
  };
  sim.boxExit = (st, p, bat) => {
    const o = sim.boxOutlet(st, p); if (o) return sim.outletExit(o, bat);
    const G = sim.boxGeo(p, sim.boxCount(st, p)), side = p.out === 'left' ? -1 : p.out === 'right' ? 1 : 0;
    return side ? { x: side < 0 ? G.left - 1.5 : G.right + 2.5, y: p.y + 0.9, vx: side * 6 } : { x: p.x + 0.5, y: p.y + 1.6, vx: 0 };
  };
  sim.posOn = (G, s) => { const f = Math.max(0, Math.min(1, s / G.L)); return { x: G.x0 + (G.x1 - G.x0) * f, y: G.y0 + (G.y1 - G.y0) * f }; };
  sim.foot = it => (it.kind === 'battery' ? 2 : it.kind === 'rock' ? 5 : it.kind === 'cube' ? 8 : 6);   // 沿輸送帶佔的寬度

  sim.spawn = (kind, task, sub, outletId) => {
    const st = store.station();
    const os = st.parts.filter(p => p.type === 'outlet').sort((a, b) => (a.label < b.label ? -1 : 1));
    const o = os.find(p => p.id === outletId) || os[0];
    if (!o) return null;
    // 出口朝下就從下面掉出來；朝左右就從側邊丟出去
    const E = sim.outletExit(o, kind === 'battery');
    const it = { id: store.itemId(), kind, task, sub: sub || null, x: E.x, y: E.y, vx: E.vx, vy: 0, belt: null, s: null, ejected: null };
    st.items.push(it);
    return { item: it, outlet: o };
  };

  // 傳送門：中心點（貼在輸送帶上就跟著輸送帶走）、方向、開口半寬
  sim.PDIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];   // → ↓ ← ↑
  sim.portalCenter = (st, p, geo) => {
    if (p.belt) {
      let G = geo ? geo.get(p.belt) : null;
      if (!G) { const b = sim.byId(st, p.belt); G = b && b.type === 'belt' ? sim.geo(st, b, null) : null; }
      if (G) { const q = sim.posOn(G, (p.f || 0) * G.L); return { x: q.x, y: q.y, G }; }
    }
    return { x: p.x + 0.5, y: p.y + 0.5, G: null };
  };
  // 物件「畫出來」佔的範圍（跟 app 的 itemGeo 同一套算法，單位是格）。
  // 輸送帶上的東西會往法線方向抬高畫，電池還是立著的，所以不能只看 (x, y) 那一點。
  sim.body = (it, geo) => {
    const G = it.belt && geo && geo.get(it.belt);
    // 垂直輸送帶：畫面上是正立、掛在帶子表面那側（跟 app 的 itemGeo 一樣）
    if (G && Math.abs(G.x1 - G.x0) < 0.3) {
      const sd = G.r > 0 ? -1 : 1;   // 往下流掛右邊、往上流掛左邊（跟 app 一樣）
      if (it.kind === 'battery') return sd > 0 ? { x0: it.x + 0.6, x1: it.x + 13.6, y0: it.y - 0.5, y1: it.y + 0.5, cx: it.x + 7.1, cy: it.y } : { x0: it.x - 13.6, x1: it.x - 0.6, y0: it.y - 0.5, y1: it.y + 0.5, cx: it.x - 7.1, cy: it.y };
      if (it.kind === 'cube') { const c = it.x + sd * 4.5; return { x0: c - 3.5, x1: c + 3.5, y0: it.y - 2, y1: it.y + 2, cx: c, cy: it.y }; }
      const c = it.x + sd * (it.kind === 'rock' ? 3.5 : 4), h = it.kind === 'rock' ? 2.5 : 3;
      return { x0: c - h - 0.5, x1: c + h + 0.5, y0: it.y - 0.5, y1: it.y + 0.5, cx: c, cy: it.y };
    }
    let tx = 1, ty = 0;
    if (G) { const dx = G.x1 - G.x0, dy = (G.y1 - G.y0) * ASPECT, l = Math.hypot(dx, dy) || 1; tx = dx / l; ty = dy / l; }
    let nx = ty, ny = -tx;
    if (ny > 1e-6 || (Math.abs(ny) <= 1e-6 && nx > 0)) { nx = -nx; ny = -ny; }
    // (u, v) 是以「列高」為單位的畫面方向位移；橫向換成格要乘 ASPECT
    const lift = G ? 0.5 : 0, P = (u, v) => [it.x + (nx * lift + u) * ASPECT, it.y + ny * lift + v];
    // 脈波方塊：7×4，底邊貼著表面
    if (it.kind === 'cube') { const c = P(nx * 2, ny * 2); return { x0: c[0] - 3.5, x1: c[0] + 3.5, y0: c[1] - 2, y1: c[1] + 2, cx: c[0], cy: c[1] }; }
    let a, b;
    if (it.kind === 'battery') { a = P(0, 0); b = P(nx * 13 / ASPECT, ny * 13 / ASPECT); }
    else {
      const up = it.kind === 'rock' ? 0.5 : 0.55, h = (it.kind === 'rock' ? 2.5 : 3) / ASPECT;
      a = P(nx * up - tx * h, ny * up - ty * h); b = P(nx * up + tx * h, ny * up + ty * h);
    }
    return { x0: Math.min(a[0], b[0]) - 0.5, x1: Math.max(a[0], b[0]) + 0.5, y0: Math.min(a[1], b[1]) - 0.5, y1: Math.max(a[1], b[1]) + 0.5, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 };
  };
  sim.portalHalf = p => (p.dir % 2 ? { x: 2.5, y: 0.7 } : { x: 0.7, y: 1.5 });

  // 升降機：輸送帶在 x 那一點的高度、兩條輸送帶上下重疊的格子範圍（扣掉兩端轉軸那一格）
  sim.yAt = (G, x) => { const dx = G.x1 - G.x0; return Math.abs(dx) < 0.3 ? null : G.y0 + (x - G.x0) / dx * (G.y1 - G.y0); };
  sim.liftSpan = (T, B) => {
    if (!T || !B || Math.abs(T.x1 - T.x0) < 0.3 || Math.abs(B.x1 - B.x0) < 0.3) return null;
    const min = Math.floor(Math.max(Math.min(T.x0, T.x1), Math.min(B.x0, B.x1))) + 1;
    const max = Math.floor(Math.min(Math.max(T.x0, T.x1), Math.max(B.x0, B.x1))) - 1;
    return max - min + 1 >= 3 ? { min, max } : null;
  };
  sim.liftBelts = (st, p, geo) => {
    const g = id => (geo && geo.get(id)) || (sim.byId(st, id) ? sim.geo(st, sim.byId(st, id), null) : null);
    return { T: g(p.top), B: g(p.bot) };
  };
  sim.CB_W = 23; sim.CB_H = 10;
  sim.dockBox = p => {
    const comb = p.type === 'comb';
    return { x0: p.x, x1: p.x + (comb ? sim.CB_W : store.CH_W), y0: p.y, y1: p.y + (comb ? sim.CB_H : store.CH_H) };
  };
  sim.chargerBox = sim.dockBox;
  const inBox = (b, x, y) => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1;

  sim.step = (dt, ev) => {
    const st = store.station();
    const items = st.items.filter(i => !i.box && !i.stand && !i.claw && !i.beacon && !i.comb && !i.frame);
    if (!items.length) return;
    const { beltSpeed: spd, gravity: g } = store.state.settings;
    const { cols, rows } = st.grid;
    const pw = sim.power(st);
    const geo = new Map();
    for (const b of st.parts) if (b.type === 'belt') { const G = sim.geo(st, b, pw); if (G) geo.set(b.id, G); }
    const G_ = [...geo.values()];

    const detach = (it, ax) => {
      it.belt = null; it.s = null; it.vx = 0; it.vy = 0;
      if (ax) { it.x = ax.x + 0.5; it.y = ax.y + 0.5; }
    };
    // 到了轉軸：有接著的、而且方向是離開這個轉軸的輸送帶就接過去；沒有就垂直往下掉
    const reachEnd = (it, G, axId) => {
      const next = G_.find(H => H.id !== G.id && H.r && ((H.a0 === axId && H.r > 0) || (H.a1 === axId && H.r < 0)));
      if (next) { it.belt = next.id; it.s = next.a0 === axId ? 0 : next.L; return; }
      detach(it, sim.byId(st, axId));
    };

    for (const it of items) if (it.belt && !geo.has(it.belt)) detach(it, null);
    // 記住這一步之前的位置，傳送門用來判斷有沒有穿過
    for (const it of items) { if (it._tp > 0) it._tp -= dt; const bd = sim.body(it, geo); it._px = it.x; it._py = it.y; it._bx = bd.cx; it._by = bd.cy; it._pb = it.belt; it._ps = it.belt ? it.s : null; }

    // 升降機：中心點在來源輸送帶上的位置（s）。忙碌中（載貨或平台還沒回來）就是一個停止線
    const lifts = st.parts.filter(p => p.type === 'lift');
    const liftStop = new Map();
    for (const e of lifts) {
      e._k = sim.liftMul(st, e);
      if (e._busy > 0) e._busy -= dt;
      if (e._rt > 0) e._rt -= dt;
      const S_ = geo.get(e.dir === 'down' ? e.top : e.bot); if (!S_ || Math.abs(S_.x1 - S_.x0) < 0.3) continue;
      e._cs = (e.x + e.w / 2 - S_.x0) / (S_.x1 - S_.x0) * S_.L; e._src = S_.id;
      if (e._busy > 0) { if (!liftStop.has(S_.id)) liftStop.set(S_.id, []); liftStop.get(S_.id).push(e._cs); }
    }
    // 夾取平臺：輸送帶上的停止點（東西停在平臺中間）
    const padStop = new Map();
    for (const p of st.parts) if (p.type === 'pad' && p.belt && !p.off) {
      const G = geo.get(p.belt); if (!G || Math.abs(G.x1 - G.x0) < 0.3) continue;
      const cs = (p.x + 3.5 - G.x0) / (G.x1 - G.x0) * G.L; if (cs < 0 || cs > G.L) continue;
      if (!padStop.has(G.id)) padStop.set(G.id, []); padStop.get(G.id).push(cs);
    }
    let moving = false;
    for (const G of G_) {
      if (!G.r) continue;
      const list = items.filter(i => i.belt === G.id && !i._held && !i.fly);
      list.sort((a, b) => (G.r > 0 ? b.s - a.s : a.s - b.s));   // 前面的先走
      let prev = null;
      for (const it of list) {
        let ns = it.s + G.r * spd * G.k * dt;
        if (prev && prev.belt === G.id) {
          const gap = (sim.foot(prev) + sim.foot(it)) / 2;
          ns = G.r > 0 ? Math.min(ns, prev.s - gap) : Math.max(ns, prev.s + gap);
          if (G.r > 0 ? ns < it.s : ns > it.s) ns = it.s;
        }
        for (const cs of liftStop.get(G.id) || []) {
          const gap = sim.foot(it) / 2 + 1.5;
          if (G.r > 0 && it.s <= cs - gap + 0.01 && ns > cs - gap) ns = Math.max(it.s, cs - gap);
          if (G.r < 0 && it.s >= cs + gap - 0.01 && ns < cs + gap) ns = Math.min(it.s, cs + gap);
        }
        for (const cs of padStop.get(G.id) || []) {
          if (G.r > 0 && it.s <= cs + 0.01 && ns > cs) ns = Math.max(it.s, cs);
          if (G.r < 0 && it.s >= cs - 0.01 && ns < cs) ns = Math.min(it.s, cs);
        }
        if (ns !== it.s) moving = true;
        it.s = ns; prev = it;
        if (G.r > 0 && ns >= G.L) reachEnd(it, G, G.a1);
        else if (G.r < 0 && ns <= 0) reachEnd(it, G, G.a0);
      }
    }

    // 升降機：來源輸送帶上的東西走進範圍就被接走，垂直送到另一條輸送帶的同一個 x
    for (const e of lifts) {
      if (e._busy > 0 || e._cs == null) continue;
      const T = geo.get(e.top), B = geo.get(e.bot); if (!T || !B) continue;
      const SRC = geo.get(e._src), dst = e.dir === 'down' ? B : T, cs = e._cs, cx = e.x + e.w / 2;
      for (const it of items) {
        if (it.lift || it.belt !== e._src || it._held || it.wait > 0 || it._lf > 0) continue;
        // 這一步有沒有經過正中間（或剛好被放在正中間）
        const ps = it._pb === e._src && it._ps != null ? it._ps : it.s;
        if (!((ps - cs) * (it.s - cs) <= 0 || Math.abs(it.s - cs) < 0.3)) continue;
        const y1 = sim.yAt(dst, cx), y0 = sim.yAt(SRC, cx); if (y1 == null || y0 == null) continue;
        const dur = Math.min(1.4, Math.max(0.45, Math.abs(y1 - y0) * 0.08)) / (e._k || 1);
        it.lift = { e: e.id, dst: dst.id, x: cx, y0, y1, t: 0, dur };
        it.belt = null; it.s = null; it.vx = it.vy = 0; it.x = cx; it.y = y0; moving = true;
        e._busy = dur * 2 + 0.15; e._rdur = dur; e._rt = 0;   // 送上去＋平台回來
        if (ev.lift) ev.lift(it, e, 'start');
        break;   // 一次只載一個
      }
    }
    for (const it of items) {
      if (!it.lift) continue;
      const L = it.lift, D = geo.get(L.dst), e = sim.byId(st, L.e);
      L.t += dt; moving = true;
      const k = Math.min(1, L.t / L.dur), q = k * k * (3 - 2 * k);
      it.x = L.x; it.y = L.y0 + (L.y1 - L.y0) * q;
      if (!D || !e) { it.lift = null; continue; }   // 升降機或輸送帶被拆了：直接掉下去
      if (k >= 1) {
        it.belt = D.id; it.s = Math.max(0, Math.min(D.L, (L.x - D.x0) / (D.x1 - D.x0) * D.L));
        const p = sim.posOn(D, it.s); it.x = p.x; it.y = p.y;
        it.lift = null; it._lf = 0.6;
        e._rt = e._rdur || L.dur; e._rdur = e._rt; e._ry0 = L.y1; e._ry1 = L.y0;   // 平台空著回到接貨那端
        if (ev.lift) ev.lift(it, e, 'end');
      }
    }
    const rails = st.parts.filter(p => p.type === 'rail');   // 平臺：東西掉上去會停在上面
    for (const it of items) {
      if (it._held || it.lift || it.fly) continue;
      if (it._lf > 0) it._lf -= dt;
      if (it.wait > 0) { it.wait = Math.max(0, it.wait - dt); continue; }   // 還在充電座裡排隊
      if (it.belt) { const p = sim.posOn(geo.get(it.belt), it.s); it.x = p.x; it.y = p.y; continue; }
      it.vy = Math.min(it.vy + g * dt, 40);
      it.vx *= Math.max(0, 1 - dt * 2);
      const nx = it.x + it.vx * dt, ny = it.y + it.vy * dt;
      let land = null, ly = Infinity;
      if (it.vy > 0) for (const G of G_) {
        const dx = G.x1 - G.x0;
        if (Math.abs(dx) < 0.3) continue;                       // 直的輸送帶接不住掉下來的東西
        // 端點（轉軸那格）也接得住，不然從轉軸正上方掉下來會剛好穿過去
        const lo = Math.min(G.x0, G.x1) - 0.5, hi = Math.max(G.x0, G.x1) + 0.5;
        if (nx < lo || nx > hi) continue;
        const yb0 = G.y0 + (it.x - G.x0) / dx * (G.y1 - G.y0), yb1 = G.y0 + (nx - G.x0) / dx * (G.y1 - G.y0);
        // 要從線的上方掉下來才算（剛從這個轉軸脫離、正好在線上的不算，免得又被同一條接回去）
        if (it.y < yb0 - 0.001 && ny >= yb1 && yb1 < ly) { ly = yb1; land = G; }
      }
      if (land) { it.belt = land.id; it.s = Math.max(0, Math.min(land.L, (nx - land.x0) / (land.x1 - land.x0) * land.L)); it.vx = it.vy = 0; const p = sim.posOn(land, it.s); it.x = p.x; it.y = p.y; delete it.rest; continue; }
      // 平臺頂端（第 p.y 列的上緣）：從上面掉下來、或本來就停在上面
      let rest = null;
      if (it.vy >= 0) for (const R of rails) { if (nx < R.x - 0.2 || nx > R.x + R.w + 0.2) continue; if (it.y <= R.y + 0.001 && ny >= R.y && (!rest || R.y < rest.y)) rest = R; }
      if (rest) { const was = it.rest === rest.id && Math.abs(it.vx) < 0.05; it.y = rest.y; it.vy = 0; it.vx *= 0.8; if (Math.abs(it.vx) < 0.05) it.vx = 0; it.x = it.vx ? nx : it.x; it.rest = rest.id; if (!was) moving = true; continue; }
      delete it.rest;
      it.x = nx; it.y = ny; moving = true;
    }

    // 箱子：從上面的開口掉進去就收起來（滿了就彈開）
    for (const p of st.parts) {
      if (p.type !== 'box') continue;
      const n = sim.boxCount(st, p), B = sim.boxGeo(p, n), capY = B.top + 1;
      for (const it of items) {
        if (it.box || it.belt || it.lift || it.fly || it._held || it.wait > 0 || it.vy <= 0) continue;
        if (!(it._py < capY && it.y >= capY && it.x >= B.left + 1 && it.x < B.right)) continue;
        if (sim.boxCount(st, p) >= sim.BOX_MAX) { it.y = capY - 0.05; it.vy = -9; it.vx = it.x < p.x + 0.5 ? -5 : 5; if (ev.boxFull) ev.boxFull(it, p); continue; }
        it.box = p.id; it.bt = (st._bt = Math.max(st._bt || 0, Date.now()) + 1); it.belt = null; it.s = null; it.vx = it.vy = 0; moving = true;
        if (ev.box) ev.box(it, p, 'in');
      }
    }

    // 彈射器：東西進到發射台（貼在輸送帶上就是經過那一點；憑空放置就是從上面掉進杯子裡），
    // 沿拋物線飛到配對的落點
    for (const a of st.parts) {
      if (a.type !== 'catapult' || a.role !== 'L' || a.off) continue;
      if (a._cd > 0) a._cd -= dt;
      const b = sim.byId(st, a.pair); if (!b) continue;
      const A = sim.portalCenter(st, a, geo);
      for (const it of items) {
        if (it.box || it.lift || it.fly || it._held || it.wait > 0 || it._tp > 0) continue;
        let hit = false;
        if (A.G) { const sa = (a.f || 0) * A.G.L; hit = it.belt === a.belt && it._pb === a.belt && it._ps != null && it._ps !== it.s && (it._ps - sa) * (it.s - sa) <= 0; }
        else hit = !it.belt && it.vy > 0 && Math.abs(it.x - A.x) < 1.6 && it._py < A.y - 0.5 && it.y >= A.y - 0.5;
        if (!hit) continue;
        const Bc = sim.portalCenter(st, b, geo), x0 = A.x, y0 = A.G ? A.y - 2.5 : A.y - 0.5, x1 = Bc.x, y1 = Bc.G ? Bc.y : Bc.y - 0.5;
        const dist = Math.hypot(x1 - x0, (y1 - y0) * ASPECT);
        it.fly = { a: a.id, b: b.id, x0, y0, x1, y1, h: 3 + dist * 0.16, t: 0, dur: Math.min(1.6, Math.max(0.5, 0.45 + dist * 0.014)) };
        it.belt = null; it.s = null; it.vx = it.vy = 0; it.x = x0; it.y = y0; it.ejected = null; moving = true;
        a._cd = 0.3;
        if (ev.catapult) ev.catapult(it, a, b, 'launch');
      }
    }
    for (const it of items) {
      if (!it.fly) continue;
      const F = it.fly, a = sim.byId(st, F.a), b = sim.byId(st, F.b);
      F.t += dt; moving = true;
      const k = Math.min(1, F.t / F.dur);
      it.x = F.x0 + (F.x1 - F.x0) * k; it.y = F.y0 + (F.y1 - F.y0) * k - F.h * 4 * k * (1 - k);
      if (!a || !b) { it.fly = null; continue; }   // 被拆了：從半空中掉下去
      if (k >= 1) {
        const Bc = sim.portalCenter(st, b, geo);
        it.fly = null; it._tp = 0.35;
        if (Bc.G) { it.belt = b.belt; it.s = (b.f || 0) * Bc.G.L; const q = sim.posOn(Bc.G, it.s); it.x = q.x; it.y = q.y; }
        else { it.vx = Math.sign(F.x1 - F.x0) * 2; it.vy = 6; }
        if (ev.catapult) ev.catapult(it, a, b, 'land');
      }
    }

    // 傳送門：從藍色穿進去，從配對的橘色出來；方向跟著橘色轉（兩個同方向就是原方向繼續走）
    const blues = st.parts.filter(p => p.type === 'portal' && p.color === 'blue' && !p.off);
    if (blues.length) for (const it of items) {
      if (it._held || it.wait > 0 || it.lift || it.fly || it.box) continue;
      if (it._tp > 0) continue;
      for (const a of blues) {
        const b = sim.byId(st, a.pair); if (!b) continue;
        const A = sim.portalCenter(st, a, geo);
        let hit = false;
        if (A.G) {
          // 貼在輸送帶上：同一條帶子上的東西經過那個點就進去（哪個方向都可以）
          const sa = (a.f || 0) * A.G.L;
          hit = it.belt === a.belt && it._pb === a.belt && it._ps != null && it._ps !== it.s && (it._ps - sa) * (it.s - sa) <= 0;
        } else {
          // 用畫出來的形狀判斷：中心穿過開口那條線，而且形狀跟開口有重疊
          const [dx, dy] = sim.PDIR[a.dir], h = sim.portalHalf(a), bd = sim.body(it, geo);
          if (dx) hit = (it._bx - A.x) * dx < 0 && (bd.cx - A.x) * dx >= 0 && bd.y1 > A.y - h.y && bd.y0 < A.y + h.y;
          else hit = (it._by - A.y) * dy < 0 && (bd.cy - A.y) * dy >= 0 && bd.x1 > A.x - h.x && bd.x0 < A.x + h.x;
        }
        if (!hit) continue;
        const v = Math.min(20, Math.max(5, it.belt ? spd : Math.hypot(it.x - it._px, it.y - it._py) / dt));
        const B = sim.portalCenter(st, b, geo);
        if (B.G) { it.belt = b.belt; it.s = (b.f || 0) * B.G.L; const q = sim.posOn(B.G, it.s); it.x = q.x; it.y = q.y; it.vx = it.vy = 0; }
        else { const [ex, ey] = sim.PDIR[b.dir]; it.belt = null; it.s = null; it.x = B.x + ex * 0.9; it.y = B.y + ey * 0.9; it.vx = ex * v; it.vy = ey * v; }
        it._tp = 0.25; it.ejected = null; moving = true;
        if (ev.teleport) ev.teleport(it, a, b);
        break;
      }
    }

    // 兩種機器都在每個物理步驟檢查物件的落點，避免快速運送時跳過入口。
    const chargers = st.parts.filter(p => p.type === 'charger');
    const combs = st.parts.filter(p => p.type === 'comb' && !p._fuse);
    for (const it of items.slice()) {
      if (it._held || it.wait > 0 || it.lift || it.fly || it.box || !st.items.includes(it)) continue;
      if (it.kind === 'cube') { if (it.y > rows - 2 || it.x < -4 || it.x > cols + 4) ev.void(it); continue; }
      const c = chargers.find(c => it.ejected !== c.id && inBox(sim.dockBox(c), it.x, it.y));
      if (c) { ev.capture(it, c); continue; }
      if (it.kind === 'battery' && combs.some(p => inBox(sim.dockBox(p), it.x, it.y) && ev.comb(it, p))) continue;
      if (it.y > rows - 2 || it.x < -4 || it.x > cols + 4) ev.void(it);
    }
    if (moving) store.dirty();
  };
})();
