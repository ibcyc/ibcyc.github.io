'use strict';
/*
  場景資料（schema "workstation/2"），整份就是一個 JSON：
  {
    settings: { beltSpeed 格/秒, gravity 格/秒², smart 智能模式(依截止時間加快), dispatchEvery 秒, maxInFlight, music 音樂, sfx 音效 },
    activeStation,
    stations: [{
      id, grid:{cols,rows}, camera:{x,y}, activeOutlet,
      parts: [
        { id, type:"axle",    x, y },
        { id, type:"motor",   x, y, dir },        // 貼在轉軸正下方才有作用；1 正轉(往右/往上) -1 反轉 0 停
        { id, type:"belt",    a, b },             // 兩個轉軸 id；一個轉軸最多接兩條
        { id, type:"outlet",  x, y, label },      // 派發點
        { id, type:"charger", x, y, slots:[ {task, sub, state:"pending"|"active"|null, startedAt, at} | null ×3 ] }
      ],
      items: [ { id, kind:"battery"|"sub"|"rock", task, sub, x, y, vx, vy, belt, s, ejected, wait, box, bt } ]   // wait：排隊等著從充電座掉出來的秒數；box：收在哪個箱子（bt 是放進去的順序）
    }],
    tasks: [ { id, title, pri 0~3（驚嘆號數，沒有子任務時用）, auto 自動派發, due 截止 ISO|null, createdAt, done, achievedAt,
               subs:[ { id, title, pri 0~3, done, doneAt, spent(ms) } ] } ],   // subs 的順序就是新增順序
    log: [ { t, ev, task, sub } ]
  }
  充滿的電池掉進虛空就算完成（achievedAt）。
  電池在哪裡（倉庫 / 場上 / 充電座）由 items 與 slots 推導，不另外存。
  "_" 開頭的欄位只在執行期存在，存檔時丟掉。
*/
(() => {
  const WS = window.WS;
  const KEY = 'ws-workstation-v2', OLD = 'ws-workstation-v1', SCHEMA = 'workstation/2';
  const PRI = { 0: '低', 1: '中', 2: '高', 3: '急' };
  const CH_W = 17, CH_H = 9, GATE_W = 5, GATE_H = 4, SLOTS = 3;

  const norm = s => String(s).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const clean = (s, n = 80) => String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, n);
  const rid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const iso = () => new Date().toISOString();
  const str = v => (typeof v === 'string' ? v : null);
  const int = (v, lo, hi, d) => { v = Number.isFinite(v) ? Math.round(v) : d; return Math.max(lo, Math.min(hi, v)); };
  const num = (v, lo, hi, d) => { v = Number.isFinite(v) ? v : d; return Math.max(lo, Math.min(hi, v)); };

  function demo() {
    const t = iso();
    const sub = (id, title, done, pri = 0) => ({ id, title, pri, done, doneAt: done ? t : null, spent: 0 });
    return {
      schema: SCHEMA, savedAt: null,
      settings: { beltSpeed: 6, gravity: 40, smart: false, dispatchEvery: 600, maxInFlight: 2, music: true, sfx: true, musicVol: 0.6, sfxVol: 0.7, whFold: false },
      activeStation: 'ws-01',
      stations: [{
        // 預設地圖：派發 → 輸送帶 → 傳送門 → 充電座 → 輸送帶 → 升降機 → 夾取平臺 → 夾子 → 電池組合器 → 脈波框架
        id: 'ws-01', grid: { cols: 200, rows: 72 }, camera: { x: 0, y: 0, z: 0.7, cx: 70, cy: 22 }, activeOutlet: 'o1',
        parts: [
          // 文字
          { id: 't1', type: 'text', x: 14, y: 1, text: '任務 → 充電 → 組合 → 脈波', color: 'hi' },
          { id: 't2', type: 'text', x: 3, y: 6, text: '① 派發', color: 'rain' },
          { id: 't3', type: 'text', x: 44, y: 9, text: '② 充電：子任務做完就充滿', color: 'rain' },
          { id: 't4', type: 'text', x: 86, y: 2, text: '③ 夾子把電池放進組合器，湊滿 5 顆合成脈波方塊', color: 'rain' },
          { id: 't5', type: 'text', x: 123, y: 38, text: '④ 脈波框架：方塊放進來就一直發出脈波', color: 'rain' },
          // ① 派發點 → 輸送帶 1 → 傳送門
          { id: 'o1', type: 'outlet', x: 6, y: 3, label: 'A' },
          { id: 'a1', type: 'axle', x: 4, y: 9 }, { id: 'a2', type: 'axle', x: 30, y: 9 },
          { id: 'm1', type: 'motor', x: 4, y: 10, dir: 1 },
          { id: 'b1', type: 'belt', a: 'a1', b: 'a2' },
          { id: 'p1', type: 'portal', x: 24, y: 9, color: 'blue', dir: 0, pair: 'p1o', belt: 'b1', f: 0.8 },
          { id: 'p1o', type: 'portal', x: 52, y: 5, color: 'orange', dir: 1, pair: 'p1' },
          // ② 充電座
          { id: 'c1', type: 'charger', x: 44, y: 11, slots: [null, null, null] },
          // 充電座下面：輸送帶 2 → 升降機 → 輸送帶 3（夾取平臺）
          { id: 'a3', type: 'axle', x: 40, y: 27 }, { id: 'a4', type: 'axle', x: 72, y: 27 },
          { id: 'm2', type: 'motor', x: 40, y: 28, dir: 1 },
          { id: 'b2', type: 'belt', a: 'a3', b: 'a4' },
          { id: 'a5', type: 'axle', x: 74, y: 18 }, { id: 'a6', type: 'axle', x: 94, y: 18 },
          { id: 'm3', type: 'motor', x: 74, y: 19, dir: 1 },
          { id: 'b3', type: 'belt', a: 'a5', b: 'a6' },
          { id: 'l1', type: 'lift', x: 68, y: 18, w: 5, dir: 'up', top: 'b3', bot: 'b2' },
          { id: 'h1', type: 'pad', x: 84, y: 18, belt: 'b3' },
          { id: 'e1', type: 'rail', x: 82, y: 6, w: 34 },
          { id: 'q1', type: 'claw', x: 86, y: 6, rail: 'e1', a: 86, b: 108, mode: 'auto' },
          // ③ 電池組合器 → ④ 脈波框架
          { id: 'i1', type: 'comb', x: 98, y: 16, out: 'down' },
          { id: 'F1', type: 'frame', x: 101, y: 35, rate: 60 },
          // 合成方塊時：監測器 → 效果生成器放煙花 → 四個角落的震框機一起震
          { id: 'w1', type: 'monitor', x: 124, y: 20, link: 'i1', when: 'make' },
          { id: 'f1', type: 'fx', x: 131, y: 20, kind: 'firework' },
          { id: 't6', type: 'text', x: 122, y: 16, text: '合成方塊時放煙花，四個角落的震框機一起震', color: 'rain' },
          { id: 'V1', type: 'shk', x: 0, y: 0, mode: 'auto', range: 15, fx: ['f1'] },
          { id: 'V2', type: 'shk', x: 195, y: 0, mode: 'auto', range: 15, fx: ['f1'] },
          { id: 'V3', type: 'shk', x: 0, y: 66, mode: 'auto', range: 15, fx: ['f1'] },
          { id: 'V4', type: 'shk', x: 195, y: 66, mode: 'auto', range: 15, fx: ['f1'] },
        ],
        items: []
      }],
      tasks: [
        { id: 'tk1', title: '讀完第一章', pri: 0, auto: false, due: null, createdAt: t, done: false, achievedAt: null, spent: 0,
          subs: [sub('s1', '1.1', true), sub('s2', '1.2', false, 1), sub('s3', '1.3', false), sub('s4', '1.4', false)] },
        { id: 'tk2', title: '整理會議筆記', pri: 0, auto: false, due: null, createdAt: t, done: false, achievedAt: null, spent: 0, subs: [] }
      ],
      log: []
    };
  }

  function sanitizeTasks(src) {
    const out = [], ids = new Set(), names = new Set();
    for (const t of Array.isArray(src) ? src : []) {
      if (!t) continue;
      const title = clean(t.title ?? t.text ?? '');
      const live = !str(t.achievedAt);
      // 名稱只在「還沒完成」的任務之間不能重複；已完成的同名任務不會擠掉新的
      if (!title || (live && names.has(norm(title)))) continue;
      let id = str(t.id) ? t.id.slice(0, 40) : rid('tk');
      if (ids.has(id)) id = rid('tk');
      ids.add(id); if (live) names.add(norm(title));
      // 舊版的 priority 1~4（低 中 高 急）：低、中（舊的預設）→ 沒有驚嘆號，高 → !，急 → !!
      const opri = Number.isFinite(t.pri) ? int(t.pri, 0, 3, 0) : Number.isFinite(t.priority) ? int(t.priority - 2, 0, 3, 0) : 0;
      const subs = [], sids = new Set(), snames = new Set();
      for (const s of Array.isArray(t.subs) ? t.subs : []) {
        if (!s) continue;
        const st = clean(s.title ?? '', 60);
        if (!st || snames.has(norm(st))) continue;
        let sid = str(s.id) ? s.id.slice(0, 40) : rid('s');
        if (sids.has(sid)) sid = rid('s');
        sids.add(sid); snames.add(norm(st));
        subs.push({ id: sid, title: st, pri: Number.isFinite(s.pri) ? int(s.pri, 0, 3, 0) : opri, done: !!s.done, doneAt: s.done ? str(s.doneAt) : null, spent: num(s.spent, 0, 1e12, 0) });
      }
      const due = str(t.due) && !isNaN(Date.parse(t.due)) ? t.due : null;
      out.push({ id, title, pri: opri, auto: t.auto === true, due, outlet: str(t.outlet), createdAt: str(t.createdAt) || iso(), done: !!t.done, achievedAt: str(t.achievedAt), spent: num(t.spent, 0, 1e12, 0), subs, ...(t.fake ? { fake: true } : {}), ...(t.rust ? { rust: true } : {}), ...(str(t.fusedAt) ? { fusedAt: t.fusedAt } : {}), ...(str(t.rep) ? { rep: t.rep.slice(0, 40) } : {}), ...(str(t.ws) ? { ws: t.ws.slice(0, 24) } : {}) });
    }
    return out;
  }

  const BOOST_MUL = [0.5, 2, 4, 8, 16];
  const TEXT_TONES = ['hi', 'rain', 'blue', 'green', 'yellow', 'orange', 'red'];
  function textLines(v) {
    const L = String(v ?? '').split('\n').slice(0, 8).map(l => l.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+$/, '').slice(0, 60));
    while (L.length && !L[L.length - 1].trim()) L.pop();
    return L;
  }
  function sanitizeStation(s, tasks, d) {
    const g = s.grid || {};
    // v3.23 場景放大：舊的比較小的場景載入時自動長到 200×72（零件位置不變，往右、往下多出空間）
    const cols = Math.max(200, int(g.cols, 40, 400, 200)), rows = Math.max(72, int(g.rows, 20, 200, 72));
    const live = new Map(tasks.filter(t => !t.achievedAt).map(t => [t.id, t]));
    const achT = new Map(tasks.filter(t => t.achievedAt).map(t => [t.id, t]));   // 已完成的任務：電池可以被派出來放展示架
    const ids = new Set(), parts = [];
    const nid = (p, pre) => { let id = str(p.id) ? p.id.slice(0, 24) : ''; if (!id || ids.has(id)) id = pre + 'x' + parts.length; ids.add(id); return id; };
    const src = Array.isArray(s.parts) ? s.parts : [];
    for (const p of src) {
      if (!p || !['axle', 'motor', 'outlet', 'charger', 'portal', 'clock', 'text', 'lift', 'box', 'boost', 'catapult', 'gen', 'rocket', 'button', 'monitor', 'fx', 'det', 'stand', 'filt', 'rail', 'claw', 'pad', 'beacon', 'comb', 'frame', 'cat', 'tree', 'pool', 'trash', 'ws', 'focus', 'shk'].includes(p.type)) continue;
      if (p.type === 'text' && !textLines(p.text).length) continue;
      const q = { id: nid(p, p.type[0]), type: p.type, x: int(p.x, 0, cols - 1, 0), y: int(p.y, 0, rows - 1, 0) };
      if (p.type === 'motor') q.dir = [1, -1, 0].includes(p.dir) ? p.dir : 0;
      if (p.type === 'outlet') q.label = (str(p.label) || 'A').slice(0, 1).toUpperCase();
      if (p.type === 'charger') q.slots = [];
      // 派發點、充電座的出口方向：往下（預設）、往左、往右
      if (p.type === 'charger' || p.type === 'outlet' || p.type === 'box' || p.type === 'gen') q.out = ['left', 'right'].includes(p.out) ? p.out : 'down';
      // 箱子：x 是中心欄、y 是箱底那一列（箱子往上長大）
      // 加速模塊：貼在馬達正下方，或升降機下面那條輸送帶的正下方（lift 記住是哪台）；mul 倍率
      if (p.type === 'boost') { q.mul = BOOST_MUL.includes(p.mul) ? p.mul : 2; if (str(p.lift)) q.lift = p.lift; else if (str(p.gen)) q.gen = p.gen; else if (str(p.claw)) q.claw = p.claw; }
      // 生成器：x 是最左欄、y 是最上列（11×3）；make 是生成的東西（目前只有石頭）、off 是停止中
      if (p.type === 'gen') { q.make = ['fe', 'fb'].includes(p.make) ? p.make : 'rock'; if (p.off) q.off = true; if (p.rxm === 'flip') q.rxm = 'flip'; }
      // 火箭炮：mode pos 轟炸 (tx, ty)、dir 往 ang 方向直射（畫面上的角度，y 往下）
      if (p.type === 'rocket') { q.mode = p.mode === 'pos' ? 'pos' : 'dir'; q.ang = num(p.ang, -Math.PI, Math.PI, -Math.PI / 3); q.tx = int(p.tx, 0, cols - 1, Math.min(cols - 1, q.x + 24)); q.ty = int(p.ty, 0, rows - 1, Math.max(0, q.y - 8)); }
      // 按鈕：host 是放進去的火箭炮或效果
      if (p.type === 'button' && str(p.host)) q.host = p.host;
      // 監測器：link 是綁定的充電座、when 是什麼時候送訊號（充滿／每完成一格／放入電池）
      // 監測器：link 是看著的零件（充電座／箱子／時鐘／篩選器／派發點／展示架），when 什麼時候送，n 是箱子「滿 N 個」
      if (p.type === 'monitor') { q.link = str(p.link); q.when = ['full', 'step', 'dock', 'in', 'out', 'n', 'alarm', 'hit', 'all', 'grab', 'drop', 'empty', 'make', 'run', 'lvl'].includes(p.when) ? p.when : 'full'; if (p.when === 'n') q.n = int(p.n, 1, 99, 5); if (str(p.det)) q.det = p.det; }
      // 通量偵測模塊：w 是長度（3~40）、rot 0 橫的 1 直的
      if (p.type === 'det') { q.w = int(p.w, 3, 40, 7); q.rot = p.rot ? 1 : 0; }
      // 展示架：y 是插座那一列、h 是柱子高度（0~24）
      if (p.type === 'stand') q.h = int(p.h, 0, 24, 2);
      // 平臺：w 是長度；夾子：rail 在哪個平臺上、a 夾的位置、b 放的位置、mode auto / sig / off
      if (p.type === 'rail') q.w = int(p.w, 5, 160, 20);
      // 夾取平臺：belt 貼在哪條輸送帶、off 放行；箱子：gate open / shut、rxm 收到訊號時 flip 切換開關
      if (p.type === 'pad') { if (str(p.belt)) q.belt = p.belt; if (p.off) q.off = true; }
      // 成就燈塔：dur 一顆滿的電池亮幾秒、out 退出方向
      // 電池組合器：out 出口；脈波框架：rate 任務時間對運行時間的比例、out 退出方向
      if (p.type === 'comb') q.out = ['down', 'left', 'right'].includes(p.out) ? p.out : 'down';
      if (p.type === 'tree' && p.big) q.big = true;
      if (p.type === 'tree' && p.hv === false) q.hv = false;
      if (p.type === 'pool') { q.w = int(p.w, 8, 48, 16); q.h = int(p.h, 3, 12, 4); q.fish = int(p.fish, 0, 2, 1); }
      if (p.type === 'trash' && str(p.belt)) q.belt = p.belt;
      if (p.type === 'focus' && p.on) q.on = true;
      if (p.type === 'shk') { q.mode = p.mode === 'trig' ? 'trig' : 'auto'; q.range = [15, 30, 60, 0].includes(p.range) ? p.range : 30; q.fx = (Array.isArray(p.fx) ? p.fx : []).filter(x => str(x)).slice(0, 40).map(x => x.slice(0, 24)); }
      if (p.type === 'ws') {
        const c = p.cfg && typeof p.cfg === 'object' ? p.cfg : {};
        q.name = String(p.name ?? '').slice(0, 20); q.count = int(p.count, 0, 1e9, 0); q.rot = int(p.rot, 0, 1e9, 0); if (Number.isFinite(p.at)) q.at = p.at;
        q.cfg = { mode: ['all', 'one', 'rand'].includes(c.mode) ? c.mode : 'all', dup: ['skip', 'num', 'merge'].includes(c.dup) ? c.dup : 'num', cool: int(c.cool, 0, 86400, 0), send: c.send === true,
          tpl: (Array.isArray(c.tpl) ? c.tpl : [{ title: '工作 {n}' }]).filter(t => t && typeof t === 'object').slice(0, 20).map(t => ({ title: String(t.title ?? '').slice(0, 80), pri: int(t.pri, 0, 3, 0), due: ['none', 'h', 'd'].includes(t.due) ? t.due : 'none', dn: int(t.dn, 1, 999, 1), auto: t.auto === true, subs: String(t.subs ?? '').slice(0, 1000), sm: ['all', 'rand', 'rot'].includes(t.sm) ? t.sm : 'all', sk: int(t.sk, 1, 50, 1), _r: int(t._r, 0, 1e9, 0) })) };
      }
      if (p.type === 'frame') { q.rate = [60, 6, 1].includes(p.rate) ? p.rate : 60; if (p.out === 'left') q.out = 'left'; }
      if (p.type === 'beacon') { q.dur = [30, 60, 300, 1800].includes(p.dur) ? p.dur : 60; if (p.out === 'left') q.out = 'left'; }
      if (p.type === 'box') { if (['open', 'shut'].includes(p.gate)) q.gate = p.gate; if (p.rxm === 'flip') q.rxm = 'flip'; }
      if (p.type === 'claw') { if (str(p.rail)) q.rail = p.rail; q.a = int(p.a, 0, 400, q.x); q.b = int(p.b, 0, 400, q.x); q.mode = ['auto', 'sig', 'off'].includes(p.mode) ? p.mode : 'auto'; }
      // 篩選器：box 是裝上的箱子、kind 篩什麼、yes / no 是符合／其他的出口（left/down/right/none）
      if (p.type === 'filt' && !str(p.box) && !str(p.claw) && str(p.belt)) { q.belt = p.belt; q.by = p.by === 'down' ? 'down' : 'pass'; q.bn = p.bn === 'pass' ? 'pass' : 'down'; }
      if (p.type === 'monitor' && [1, 2, 3].includes(p.rot)) q.rot = p.rot;
      if (p.type === 'filt' && p.off) q.off = true;
      if (p.type === 'filt') { const D = ['left', 'down', 'right', 'none']; q.kind = ['any', 'battery', 'sub', 'rock', 'fe', 'fbat', 'rust', 'full', 'ach'].includes(p.kind) ? p.kind : 'battery'; q.yes = D.includes(p.yes) ? p.yes : 'left'; q.no = D.includes(p.no) ? p.no : 'right'; if (str(p.box)) q.box = p.box; else if (str(p.claw)) q.claw = p.claw; }
      // 派發點 ach：正在派出已完成的電池
      if (p.type === 'outlet' && p.ach) q.ach = true;
      // 效果生成器：mode fw 煙花／snd 音效；snd 是哪種聲音，pitch 音高（-12 / 0 / 12）
      if (p.type === 'fx') { q.kind = 'firework'; if (p.mode === 'snd') { q.mode = 'snd'; q.snd = ['ding', 'dong', 'beep', 'bell', 'scale'].includes(p.snd) ? p.snd : 'ding'; q.pitch = [-12, 0, 12].includes(p.pitch) ? p.pitch : 0; } }
      // 彈射器：發射台（role L）＋落點（role T）成對；可以貼在輸送帶上（跟傳送門一樣記住比例位置）
      if ((p.type === 'catapult' || p.type === 'portal') && p.off) q.off = true;
      if (p.type === 'catapult') { q.role = p.role === 'T' ? 'T' : 'L'; q.pair = str(p.pair); if (str(p.belt)) { q.belt = p.belt; q.f = num(p.f, 0, 1, 0.5); } }
      if (p.type === 'text') { q.text = textLines(p.text).join('\n'); q.color = TEXT_TONES.includes(p.color) ? p.color : 'hi'; if (p.frame) q.frame = true; if (str(p.mon)) { q.mon = p.mon; q.dx = int(p.dx, -400, 400, 0); q.dy = int(p.dy, -200, 200, 0); } }   // 文字零件：最多 8 行、每行 60 字
      // 升降機：top / bot 是上下兩條輸送帶，x 是最左邊那格、w 是寬度，dir 往上或往下送
      if (p.type === 'lift') { q.top = str(p.top); q.bot = str(p.bot); q.w = int(p.w, 3, 400, 5); q.dir = p.dir === 'down' ? 'down' : 'up'; }
      if (p.type === 'clock') {
        // 時鐘：link 是同步的任務；沒連接就是倒數（dur 秒、state idle/run/pause/done、endAt 是結束的時間戳）
        q.link = live.has(p.link) ? p.link : null;
        q.dur = int(p.dur, 60, 5999 * 60, 1500);
        q.state = ['idle', 'run', 'pause', 'done'].includes(p.state) ? p.state : 'idle';
        q.endAt = q.state === 'run' ? num(p.endAt, 0, 1e15, 0) : null;
        q.remain = num(p.remain, 0, q.dur, q.dur);
      }
      if (p.type === 'portal') {
        q.color = p.color === 'orange' ? 'orange' : 'blue'; q.pair = str(p.pair); q.dir = int(p.dir, 0, 3, 0);
        if (str(p.belt)) { q.belt = p.belt; q.f = num(p.f, 0, 1, 0.5); }
      }
      parts.push(q);
    }
    // 輸送帶：兩端轉軸都要存在、不重複、每個轉軸最多兩條
    const axles = new Set(parts.filter(p => p.type === 'axle').map(p => p.id));
    const deg = new Map(), pairs = new Set();
    for (const p of src) {
      if (!p || p.type !== 'belt' || !axles.has(p.a) || !axles.has(p.b) || p.a === p.b) continue;
      const key = [p.a, p.b].sort().join('|');
      if (pairs.has(key) || (deg.get(p.a) || 0) >= 2 || (deg.get(p.b) || 0) >= 2) continue;
      pairs.add(key); deg.set(p.a, (deg.get(p.a) || 0) + 1); deg.set(p.b, (deg.get(p.b) || 0) + 1);
      parts.push({ id: nid(p, 'b'), type: 'belt', a: p.a, b: p.b });
    }
    // 傳送門：一定要成對（一藍一橘、互相指著），貼著的輸送帶不在了就變成憑空放置
    const beltIds = new Set(parts.filter(p => p.type === 'belt').map(p => p.id));
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; if (p.type !== 'portal') continue;
      const m = parts.find(q => q.type === 'portal' && q.id === p.pair);
      if (!m || m.pair !== p.id || m.color === p.color) { parts.splice(i, 1); continue; }
      if (p.belt && !beltIds.has(p.belt)) { delete p.belt; delete p.f; }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; if (p.type !== 'catapult') continue;
      const m = parts.find(q => q.type === 'catapult' && q.id === p.pair);
      if (!m || m.pair !== p.id || m.role === p.role) { parts.splice(i, 1); continue; }
      if (p.belt && !beltIds.has(p.belt)) { delete p.belt; delete p.f; }
    }
    // 升降機：兩條輸送帶都要在
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if (p.type === 'lift' && (!beltIds.has(p.top) || !beltIds.has(p.bot) || p.top === p.bot)) parts.splice(i, 1); }
    // 充電座插槽：任務、子任務都只能出現一次
    const slotted = new Set(), subOut = new Set();
    for (const c of parts.filter(p => p.type === 'charger')) {
      const orig = src.find(p => p && p.id === c.id && p.type === 'charger');
      const sl = orig && Array.isArray(orig.slots) ? orig.slots : [];
      for (let i = 0; i < SLOTS; i++) {
        const v = sl[i], t = v && live.get(v.task);
        if (!t || slotted.has(t.id)) { c.slots.push(null); continue; }
        slotted.add(t.id);
        const sub = v.sub && t.subs.find(x => x.id === v.sub && !x.done);
        if (sub) subOut.add(t.id + '/' + sub.id);
        const solo = !t.subs.length && !t.done, act = v.state === 'active' && (sub || solo);
        c.slots.push({ task: t.id, sub: sub ? sub.id : null, state: sub ? (act ? 'active' : 'pending') : act ? 'active' : null, startedAt: act ? num(v.startedAt, 0, 1e15, Date.now()) : null, at: sub || solo ? num(v.at, 0, 1e15, 0) : 0 });
      }
      // 電池都往前擠：充電座上的數字永遠是 1..n
      const filled = c.slots.filter(Boolean);
      c.slots = filled.concat(Array(SLOTS - filled.length).fill(null));
    }
    const belts = new Set(parts.filter(p => p.type === 'belt').map(p => p.id));
    for (const p of parts) if (p.type === 'boost' && p.lift && !parts.some(q => q.type === 'lift' && q.id === p.lift)) delete p.lift;
    for (const p of parts) if (p.type === 'boost' && p.gen && !parts.some(q => q.type === 'gen' && q.id === p.gen)) delete p.gen;
    for (const p of parts) if (p.type === 'boost' && p.claw && !parts.some(q => q.type === 'claw' && q.id === p.claw)) delete p.claw;
    for (const p of parts) if (p.type === 'pad' && p.belt && !parts.some(q => q.type === 'belt' && q.id === p.belt)) delete p.belt;
    for (const p of parts) if (p.type === 'button' && p.host && !parts.some(q => q.id === p.host && (q.type === 'rocket' || q.type === 'fx' || q.type === 'gen'))) delete p.host;
    for (const p of parts) if (p.type === 'monitor' && p.link && !parts.some(q => q.id === p.link && ['charger', 'box', 'clock', 'filt', 'outlet', 'stand', 'claw', 'pad', 'beacon', 'comb', 'frame', 'ws'].includes(q.type))) p.link = null;
    for (const p of parts) if (p.type === 'monitor' && p.det && !parts.some(q => q.id === p.det && q.type === 'det')) delete p.det;
    for (const p of parts) if (p.type === 'filt' && p.box && !parts.some(q => q.id === p.box && q.type === 'box')) delete p.box;
    for (const p of parts) if (p.type === 'filt' && p.belt && !parts.some(q => q.id === p.belt && q.type === 'belt')) delete p.belt;
    for (const p of parts) if (p.type === 'trash' && p.belt && !parts.some(q => q.id === p.belt && q.type === 'belt')) delete p.belt;
    for (const p of parts) if (p.type === 'shk') p.fx = [...new Set(p.fx)].filter(id => parts.some(q => q.id === id && q.type === 'fx'));
    for (const p of parts) if (p.type === 'filt' && p.claw && !parts.some(q => q.id === p.claw && q.type === 'claw')) delete p.claw;
    for (const p of parts) if (p.type === 'claw' && p.rail && !parts.some(q => q.id === p.rail && q.type === 'rail')) delete p.rail;
    for (const p of parts) if (p.type === 'text' && p.mon && !parts.some(q => q.id === p.mon && q.type === 'monitor')) { delete p.mon; delete p.dx; delete p.dy; }
    const boxes = new Set(parts.filter(p => p.type === 'box').map(p => p.id));
    const stands = new Set(parts.filter(p => p.type === 'stand').map(p => p.id)), onStand = new Set();
    const standOf = it => (stands.has(it.stand) && !onStand.has(it.stand) && !boxes.has(it.box) ? (onStand.add(it.stand), { stand: it.stand }) : {});
    // 裝在燈塔裡的電池（一座燈塔一顆）、燈塔電量 pow
    const beacons = new Set(parts.filter(p => p.type === 'beacon').map(p => p.id)), inBeacon = new Set();
    const beaconOf = it => (beacons.has(it.beacon) && !inBeacon.has(it.beacon) && !it.stand && !boxes.has(it.box) ? (inBeacon.add(it.beacon), { beacon: it.beacon }) : {});
    const powOf = it => (Number.isFinite(it.pow) && it.pow < 1 ? { pow: num(it.pow, 0, 1, 1) } : {});
    // 插在電池組合器裡的電池（ci 第幾槽）、放在脈波框架裡的方塊
    const combs = new Set(parts.filter(p => p.type === 'comb').map(p => p.id)), inComb = new Set();
    const combOf = it => (combs.has(it.comb) && Number.isInteger(it.ci) && it.ci >= 0 && it.ci < 5 && !inComb.has(it.comb + ':' + it.ci) && !it.stand && !it.beacon && !boxes.has(it.box) ? (inComb.add(it.comb + ':' + it.ci), { comb: it.comb, ci: it.ci }) : {});
    const frames = new Set(parts.filter(p => p.type === 'frame').map(p => p.id)), inFrame = new Set();
    const frameOf = it => (frames.has(it.frame) && !inFrame.has(it.frame) && !boxes.has(it.box) ? (inFrame.add(it.frame), { frame: it.frame }) : {});
    // 收在箱子裡的東西：箱子不在了就留在原地掉下去
    const boxOf = it => (boxes.has(it.box) ? { box: it.box, bt: num(it.bt, 0, 1e15, 0) } : {});
    const items = [], batt = new Set(), iids = new Set();
    for (const it of Array.isArray(s.items) ? s.items : []) {
      if (!it) continue;
      if (it.kind === 'cube') {   // 脈波方塊：帶著 5 個任務的時間
        let id = str(it.id) ? it.id.slice(0, 24) : rid('i'); if (iids.has(id)) id = rid('i'); iids.add(id);
        const onBelt = belts.has(it.belt) && Number.isFinite(it.s), c = it.cube || {}, titles = (Array.isArray(c.titles) ? c.titles : []).filter(x => str(x)).slice(0, 5).map(x => x.slice(0, 80));
        items.push({ id, kind: 'cube', task: null, sub: null, x: num(it.x, -5, cols + 5, 0), y: num(it.y, -5, rows, 0), vx: 0, vy: num(it.vy, -40, 40, 0), belt: onBelt ? it.belt : null, s: onBelt ? it.s : null, ejected: null, wait: 0,
          cube: { ms: num(c.ms, 0, 1e13, 0), n: int(c.n, 0, 5, titles.length), titles, ...(c.used ? { used: true } : {}) }, ...boxOf(it), ...frameOf(it), ...powOf(it) });
        continue;
      }
      if (it.kind === 'rock') {   // 石頭：沒有任務，只是測試用的東西
        let id = str(it.id) ? it.id.slice(0, 24) : rid('i'); if (iids.has(id)) id = rid('i'); iids.add(id);
        const onBelt = belts.has(it.belt) && Number.isFinite(it.s);
        items.push({ id, kind: 'rock', ...(it.fe ? { fe: true } : {}), task: null, sub: null, x: num(it.x, -5, cols + 5, 0), y: num(it.y, -5, rows, 0), vx: 0, vy: num(it.vy, -40, 40, 0), belt: onBelt ? it.belt : null, s: onBelt ? it.s : null, ejected: str(it.ejected), wait: num(it.wait, 0, 10, 0), ...boxOf(it), ...standOf(it), ...(it.kind === 'battery' ? { ...beaconOf(it), ...powOf(it), ...combOf(it) } : {}) });
        continue;
      }
      const t = live.get(it.task) || (it.kind === 'battery' ? achT.get(it.task) : null); if (!t) continue;
      let sub = null;
      if (it.kind === 'sub') {
        const sb = t.subs.find(x => x.id === it.sub);
        if (!sb || sb.done || subOut.has(t.id + '/' + sb.id)) continue;
        subOut.add(t.id + '/' + sb.id); sub = sb.id;
      } else if (it.kind === 'battery') {
        if (batt.has(t.id) || slotted.has(t.id)) continue;
        batt.add(t.id);
      } else continue;
      let id = str(it.id) ? it.id.slice(0, 24) : rid('i');
      if (iids.has(id)) id = rid('i');
      iids.add(id);
      const onBelt = belts.has(it.belt) && Number.isFinite(it.s);
      items.push({ id, kind: it.kind, task: t.id, sub, x: num(it.x, -5, cols + 5, 0), y: num(it.y, -5, rows, 0), vx: 0, vy: num(it.vy, -40, 40, 0), belt: onBelt ? it.belt : null, s: onBelt ? it.s : null, ejected: str(it.ejected), wait: num(it.wait, 0, 10, 0), ...boxOf(it), ...standOf(it), ...(it.kind === 'battery' ? { ...beaconOf(it), ...powOf(it), ...combOf(it) } : {}) });
    }
    const outlets = parts.filter(p => p.type === 'outlet');
    const cam = s.camera || {};
    return {
      id: str(s.id) || d.id, grid: { cols, rows }, camera: { x: num(cam.x, -200, cols + 200, 0), y: num(cam.y, -200, rows + 200, 0), z: num(cam.z, 0.5, 2.5, 1), ...(Number.isFinite(cam.cx) && Number.isFinite(cam.cy) ? { cx: num(cam.cx, -200, cols + 200, cols / 2), cy: num(cam.cy, -200, rows + 200, rows / 2) } : {}) },
      activeOutlet: outlets.some(o => o.id === s.activeOutlet) ? s.activeOutlet : (outlets[0] ? outlets[0].id : null),
      parts, items
    };
  }

  function sanitize(o) {
    if (!o || typeof o !== 'object' || (!Array.isArray(o.stations) && !Array.isArray(o.tasks))) throw new Error('不是工作站的 JSON');
    const d = demo();
    const st = o.settings || {};
    const out = {
      schema: SCHEMA, savedAt: str(o.savedAt),
      settings: {
        beltSpeed: num(st.beltSpeed, 1, 30, 6), gravity: num(st.gravity, 5, 120, 40),
        smart: !!st.smart, music: st.music !== false, sfx: st.sfx !== false, musicVol: num(st.musicVol, 0, 1, 0.6), sfxVol: num(st.sfxVol, 0, 1, 0.7), whFold: st.whFold === true, dispatchEvery: num(st.dispatchEvery, 5, 86400, 600), maxInFlight: int(st.maxInFlight, 1, 10, 2)
      },
      activeStation: null, stations: [], tasks: sanitizeTasks(o.tasks), log: [],
      // 掉出場外的脈波方塊（暫放在「完成」最上面）
      lost: (Array.isArray(o.lost) ? o.lost : []).filter(c => c && typeof c === 'object' && str(c.id)).slice(0, 200).map(c => {
        const q = c.cube || {}, titles = (Array.isArray(q.titles) ? q.titles : []).filter(x => str(x)).slice(0, 5).map(x => x.slice(0, 80));
        return { id: c.id.slice(0, 24), cube: { ms: num(q.ms, 0, 1e13, 0), n: int(q.n, 0, 5, titles.length), titles, ...(q.used ? { used: true } : {}) }, ...(Number.isFinite(c.pow) && c.pow < 1 ? { pow: num(c.pow, 0, 1, 1) } : {}), ...(str(c.outlet) ? { outlet: c.outlet.slice(0, 24) } : {}), at: str(c.at) ? c.at.slice(0, 40) : '' };
      }),
      // 重複任務：照週期把任務加到「任務」（due 是新增後幾天截止，0 = 不設）
      repeats: (Array.isArray(o.repeats) ? o.repeats : []).filter(r => r && typeof r === 'object' && str(r.id) && String(r.title ?? '').trim()).slice(0, 200).map(r => ({ id: r.id.slice(0, 40), title: String(r.title).replace(/\s+/g, ' ').trim().slice(0, 80), pri: int(r.pri, 0, 3, 0), subs: String(r.subs ?? '').slice(0, 600), n: int(r.n, 1, 999, 1), unit: ['hour', 'day', 'week'].includes(r.unit) ? r.unit : 'day', at: /^\d{2}:\d{2}$/.test(r.at) ? r.at : '09:00', due: int(r.due, 0, 365, 1), auto: r.auto === true, on: r.on !== false, next: str(r.next), last: str(r.last), made: int(r.made, 0, 1e9, 0) })),
      // 成就統計：各自可以重置，since 是上次重置的時間
      stats: (sv => ({ pulses: int(sv.pulses, 0, 1e9, 0), taskMs: num(sv.taskMs, 0, 1e15, 0), runMs: num(sv.runMs, 0, 1e15, 0), cubes: int(sv.cubes, 0, 1e9, 0),
        since: Object.fromEntries(['pulses', 'taskMs', 'runMs', 'cubes'].filter(k => sv.since && str(sv.since[k])).map(k => [k, sv.since[k].slice(0, 40)])) }))(o.stats && typeof o.stats === 'object' ? o.stats : {})
    };
    const src = Array.isArray(o.stations) && o.stations.length && o.schema === SCHEMA ? o.stations : d.stations;
    const sids = new Set();
    for (const s of src) {
      if (!s || typeof s !== 'object') continue;
      const q = sanitizeStation(s, out.tasks, d.stations[0]);
      if (sids.has(q.id)) continue;
      sids.add(q.id); out.stations.push(q);
    }
    if (!out.stations.length) out.stations.push(sanitizeStation(d.stations[0], out.tasks, d.stations[0]));
    out.activeStation = sids.has(o.activeStation) ? o.activeStation : out.stations[0].id;
    for (const e of Array.isArray(o.log) ? o.log.slice(-2000) : []) if (e && str(e.t) && str(e.ev)) out.log.push({ t: e.t, ev: e.ev, task: str(e.task), sub: str(e.sub) });
    return out;
  }

  const store = WS.store = {
    state: null, _dirty: false, PRI, CH_W, CH_H, GATE_W, GATE_H, SLOTS, norm, textLines, TEXT_TONES, BOOST_MUL,
    station() { return this.state.stations.find(s => s.id === this.state.activeStation) || this.state.stations[0]; },
    task(id) { return this.state.tasks.find(t => t.id === id); },
    sub(t, sid) { return t ? t.subs.find(s => s.id === sid) : null; },
    find(q) {
      const n = norm(q); if (!n) return null;
      const live = this.state.tasks.filter(t => !t.achievedAt);
      return live.find(t => norm(t.title) === n) || live.find(t => norm(t.title).startsWith(n)) || null;
    },
    // 電量：子任務完成比例取底到 10 格；沒有子任務就看 done
    level(t) {
      if (!t) return 0;
      if (!t.subs.length) return t.done ? 10 : 0;
      return Math.floor(t.subs.filter(s => s.done).length / t.subs.length * 10);
    },
    full(t) { return !!t && (t.subs.length ? t.subs.every(s => s.done) : t.done); },
    // 任務的優先度：有子任務就看還沒完成的子任務裡最高的；沒有就看任務自己的
    pri(t) {
      if (!t) return 0;
      if (!t.subs.length) return t.pri;
      return t.subs.reduce((m, s) => (s.done ? m : Math.max(m, s.pri)), 0);
    },
    // 下一個要派的子任務：驚嘆號多的先，一樣多就照新增順序
    nextSub(t, skip) {
      let best = null;
      for (const s of t.subs) if (!s.done && s.id !== skip && (!best || s.pri > best.pri)) best = s;
      return best;
    },
    log(ev, task, sub) {
      const L = this.state.log;
      L.push({ t: iso(), ev, task: task || null, sub: sub || null });
      if (L.length > 2000) L.splice(0, L.length - 2000);
      this.dirty();
    },
    addTask(title, pri) {
      const t = clean(title);
      if (!t) return { status: 'empty' };
      const ex = this.state.tasks.find(x => !x.achievedAt && norm(x.title) === norm(t));
      if (ex) return { status: 'exists', task: ex };
      const task = { id: rid('tk'), title: t, pri: pri || 0, auto: false, due: null, createdAt: iso(), done: false, achievedAt: null, spent: 0, subs: [] };
      this.state.tasks.push(task);
      this.log('create', task.id);
      return { status: 'created', task };
    },
    addSubs(t, titles, pri = 0) {
      let n = 0;
      for (const raw of titles) {
        const s = clean(raw, 60);
        if (!s || t.subs.some(x => norm(x.title) === norm(s))) continue;
        t.subs.push({ id: rid('s'), title: s, pri, done: false, doneAt: null, spent: 0 });
        n++;
      }
      if (n) this.dirty();
      return n;
    },
    nextPartId(type) {
      const pre = { belt: 'b', axle: 'a', motor: 'm', outlet: 'o', charger: 'c', gate: 'g', portal: 'p', clock: 'k', text: 't', lift: 'l', box: 'x', boost: 's', catapult: 'j', gen: 'n', rocket: 'r', button: 'u', monitor: 'w', fx: 'f', det: 'd', stand: 'v', filt: 'y', rail: 'e', claw: 'q', pad: 'h', beacon: 'z', comb: 'i', frame: 'F', cat: 'C', tree: 'T', pool: 'P', trash: 'G', ws: 'W', focus: 'Q', shk: 'V' }[type];
      let n = 0;
      for (const s of this.state.stations) for (const q of s.parts) if (q.id[0] === pre) { const k = parseInt(q.id.slice(1), 10); if (k > n) n = k; }
      return pre + (n + 1);
    },
    itemId() { return rid('i'); },
    dirty() { this._dirty = true; },
    toJSON(pretty) {
      return JSON.stringify(this.state, (k, v) => (k && k[0] === '_') ? undefined
        : (typeof v === 'number' && !Number.isInteger(v)) ? Math.round(v * 100) / 100 : v, pretty ? 2 : 0);
    },
    save() {
      try { this.state.savedAt = iso(); localStorage.setItem(KEY, this.toJSON(false)); this._dirty = false; return true; }
      catch (e) { return false; }
    },
    load() {
      let raw = null, old = null;
      try { raw = localStorage.getItem(KEY); old = localStorage.getItem(OLD); } catch (e) { /* 沒有 storage 也能跑 */ }
      if (raw) { try { this.state = sanitize(JSON.parse(raw)); return; } catch (e) { /* 壞檔就重來 */ } }
      this.state = demo();
      // 從第一版搬過來：舊的待辦變成任務
      if (old) {
        try {
          const o = JSON.parse(old);
          const tasks = sanitizeTasks((o.todos || []).map(x => ({ id: x.id, title: x.text, done: x.done, createdAt: x.createdAt })));
          if (tasks.length) { this.state.tasks = tasks; this.state.stations[0] = sanitizeStation(this.state.stations[0], tasks, this.state.stations[0]); }
        } catch (e) { /* 忽略 */ }
      }
    },
    import(text) { this.state = sanitize(JSON.parse(text)); this.dirty(); },
    reset() { this.state = demo(); this.dirty(); },
    // 只換場景（任務、設定都不動）
    defaultStation() { return demo().stations[0]; }
  };
})();
