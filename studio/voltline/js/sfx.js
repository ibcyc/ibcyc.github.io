'use strict';
/*
  事件 → 聲音的對照表。遊戲邏輯（app.js）只發出「發生了什麼」，這裡決定配什麼聲音。
  規則：同一類的事配同一個聲音（例如所有「刪除」都是 remove、所有「開始」都是 start），
  想換聲音只改這張表或 audio.js 的配方，不用動遊戲邏輯。
*/
(() => {
  const by = (yes, no) => d => (d && (d.on || d.dir) ? yes : no);
  const MAP = {
    // 介面
    'ui:click': 'tap', 'ui:preview': 'tap', 'ui:menu': 'menu', 'ui:toggle': by('toggleOn', 'toggleOff'), 'ui:warn': 'warn',
    // 拿起、放下、做出來、刪掉
    'part:pick': 'pick', 'item:pick': 'pick',
    'part:drop': 'drop', 'item:drop': 'drop', 'text:commit': 'drop',
    'part:new': 'build', 'part:snap': 'snap',
    'part:delete': 'remove', 'item:delete': 'remove', 'task:delete': 'remove', 'sub:delete': 'remove',
    // 接上、取消連接
    'belt:connect': 'link', 'clock:link': 'link', 'clock:unlink': 'unlink',
    // 各零件
    'motor:dir': by('motorOn', 'motorOff'), 'portal:rotate': 'rotate', 'portal:warp': 'warp',
    'item:dispatch': 'dispatch', 'item:void': 'vanish',
    'charger:dock': 'dock', 'charger:eject': 'eject', 'charger:grind': 'grind',
    'clock:alarm': 'alarm', 'text:key': 'type', 'lift:start': 'lift', 'lift:end': 'clank',
    'box:in': 'dock', 'box:out': 'eject', 'box:grow': 'grow', 'cat:launch': 'launch', 'cat:land': 'clank', 'gen:make': 'eject',
    'btn:press': 'press', 'rk:fire': 'rkFire', 'rk:boom': 'boom', 'mon:signal': 'signal', 'det:pass': 'blip', 'stand:in': 'dock', 'claw:grab': 'grab', 'beacon:in': 'dock', 'comb:in': 'dock', 'comb:fuse': 'fuse', 'comb:make': 'snap', 'frame:in': 'pulse', 'frame:empty': 'motorOff', 'beacon:empty': 'motorOff', 'beacon:out': 'drop', 'claw:drop': 'drop', 'claw:start': 'motorOn', 'fw:up': 'fwUp', 'fw:pop': 'fwPop',
    // 任務進度
    'task:start': 'start', 'sub:start': 'start', 'clock:start': 'start',
    'task:pause': 'pause', 'sub:pause': 'pause', 'clock:pause': 'pause',
    'sub:done': 'charge', 'task:full': 'full', 'task:achieve': 'achieve',
    'task:create': 'create', 'sub:create': 'create',
    'task:revert': 'revert', 'sub:undone': 'revert',
    // 場景
    'scene:undo': 'undo', 'scene:redo': 'redo',
    // 生活
    'kitty:meow': 'meow', 'kitty:purr': 'purr', 'kitty:land': 'pat', 'kitty:splash': 'splash', 'tree:grow': by('toggleOn', 'toggleOff'),
    'ws:run': 'wsRun', 'trash:eat': 'trash', 'focus:on': 'focusOn', 'focus:off': 'focusOff', 'shk:pulse': 'shk'
  };
  // 這兩個是「補位」：剛剛已經有別的聲音（例如按鈕本身觸發了開始），就不再多響一聲
  const FILLER = new Set(['ui:click', 'ui:warn', 'det:pass']);
  let lastAt = 0, burst = 0;
  WS.on('*', (data, type) => {
    const m = MAP[type]; if (!m) return;
    const name = typeof m === 'function' ? m(data) : m, now = performance.now();
    if (FILLER.has(type) && now - lastAt < 80) return;
    // 同一瞬間的好幾個聲音錯開一點點，不要糊在一起（最多錯開三個）
    burst = now - lastAt < 60 ? Math.min(burst + 1, 3) : 0;
    if (WS.audio.sfx(name, burst * 0.09)) lastAt = now;
  });
  // 所有按鈕都有一聲輕的點擊（按鈕自己有聲音時會被上面的規則略過）
  document.addEventListener('click', e => { if (e.target.closest('button')) WS.emit('ui:click'); });
  // 效果生成器、程式裡的「叮 咚 嗶 鈴 音階」：要帶音高，所以不走上面的表
  WS.on('fx:sound', d => { if (d) WS.audio.sfx('fx_' + d.snd, 0, d.shift || 0); });
  WS.sfxMap = MAP;
})();
