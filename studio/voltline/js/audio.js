'use strict';
/*
  聲音：全部用 Web Audio 現場合成，原創，不用任何錄音。
  音樂：低音域的慢和弦加偶爾的柔和撥弦。淡入淡出的方式跟 ibcyc.com 一樣：
        主音量線性拉到目標（淡入 3 秒），關掉時線性降到 0（淡出 1.8 秒）再暫停。
  音效：短、低、軟；全部過低通濾波，不用尖銳的高頻。
  瀏覽器要求使用者先互動，所以第一次點擊或按鍵時才真的開始。
*/
(() => {
  // 音量滑桿 0~1；音樂 0.6 ≈ 跟 ibcyc 差不多，音效 0.7 比之前大聲約一倍
  const MUSIC_MAX = 0.5, SFX_MAX = 1.6, FADE_IN = 3, FADE_OUT = 1.8;
  let musicVol = 0.6, sfxVol = 0.7;
  const VOL = () => MUSIC_MAX * musicVol;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  // F 大七、D 小九、B♭ 大七、C sus2：每個和弦 10 秒，整體壓在中低音域
  const CHORDS = [[41, 48, 52, 57, 60], [38, 45, 50, 53, 57], [34, 41, 45, 50, 53], [36, 43, 48, 50, 55]];
  const PLUCK = [53, 55, 57, 60, 62, 65, 67];          // F 大調五聲音階，最高到 G4
  const BAR = 10;
  let ac = null, out, musicBus, sfxBus, master, timer = null, stopT = null, nextBar = 0, nextPluck = 0, bar = 0;
  let wantMusic = false, unlocked = false;
  const last = {};

  function room(sec) {
    const len = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return b;
  }
  function init() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createGain(); out.gain.value = 1; out.connect(ac.destination);
    // 音樂
    master = ac.createGain(); master.gain.value = 0;
    const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 1500; tone.Q.value = 0.3;
    const verb = ac.createConvolver(); verb.buffer = room(4);
    const wet = ac.createGain(); wet.gain.value = 0.55;
    const dry = ac.createGain(); dry.gain.value = 0.6;
    musicBus = ac.createGain();
    musicBus.connect(dry); musicBus.connect(verb); verb.connect(wet);
    dry.connect(tone); wet.connect(tone); tone.connect(master); master.connect(out);
    // 音效：獨立的低通，不吃音樂的淡入淡出
    const sTone = ac.createBiquadFilter(); sTone.type = 'lowpass'; sTone.frequency.value = 1800; sTone.Q.value = 0.2;
    const sVerb = ac.createConvolver(); sVerb.buffer = room(1.2);
    const sWet = ac.createGain(); sWet.gain.value = 0.25;
    sfxBus = ac.createGain(); sfxBus.gain.value = SFX_MAX * sfxVol;
    sfxBus.connect(sTone); sfxBus.connect(sVerb); sVerb.connect(sWet); sWet.connect(sTone); sTone.connect(out);
  }
  function voice(type, f, detune, t0, t1, peak, attack, release) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.setValueAtTime(peak, t1);
    g.gain.linearRampToValueAtTime(0, t1 + release);
    o.connect(g); g.connect(musicBus);
    o.start(t0); o.stop(t1 + release + 0.1);
  }
  function chord(notes, t) {
    notes.forEach((m, j) => {
      const f = mtof(m), pk = 0.03 - j * 0.003;
      voice('sine', f, -4, t, t + BAR, pk, 3.2, 3.6);
      voice('triangle', f, 5, t + 0.25, t + BAR, pk * 0.4, 3.2, 3.6);
    });
    voice('sine', mtof(notes[0] - 12), 0, t, t + BAR, 0.045, 2.5, 3.6);
  }
  function pluck(t) {
    const m = PLUCK[Math.floor(Math.random() * PLUCK.length)];
    [[0, 1], [0.55, 0.3]].forEach(([d, k]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.value = mtof(m);
      g.gain.setValueAtTime(0, t + d);
      g.gain.linearRampToValueAtTime(0.035 * k, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 2.8);
      o.connect(g); g.connect(musicBus);
      o.start(t + d); o.stop(t + d + 2.9);
    });
  }
  function schedule() {
    const t = ac.currentTime + 2;
    while (nextBar < t) { chord(CHORDS[bar++ % CHORDS.length], nextBar); nextBar += BAR; }
    while (nextPluck < t) {
      if (Math.random() < 0.4) pluck(nextPluck);
      nextPluck += [1, 1.5, 2, 3][Math.floor(Math.random() * 4)];
    }
  }
  function ramp(to, sec) {
    const g = master.gain, t = ac.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + sec);
  }
  function musicStart() {
    if (!unlocked) return;
    if (!ac) init();
    ac.resume();
    clearTimeout(stopT); stopT = null;
    if (!timer) {
      nextBar = ac.currentTime + 0.05; nextPluck = ac.currentTime + 4; bar = 0;
      schedule(); timer = setInterval(schedule, 250);
    }
    ramp(VOL(), FADE_IN);
  }
  function musicStop() {
    if (!ac || !timer) return;
    ramp(0, FADE_OUT);
    clearTimeout(stopT);
    stopT = setTimeout(() => { clearInterval(timer); timer = null; stopT = null; }, FADE_OUT * 1000 + 300);
  }

  // ---------- 音效 ----------
  // 配方是幾個短音：[音高, 起點秒, 長度秒, 音量, 波形, 滑到的音高]
  //   波形 sine / triangle / square / sawtooth：音高是 MIDI，滑音也是 MIDI
  //   波形 noise：音高欄位改成低通的赫茲，滑音是結束時的赫茲（像一陣風往上或往下）
  //   第 7 欄 stutter：音量忽大忽小幾下（卡住的齒輪）
  const RECIPES = {
    // 貓咪、工作站、垃圾桶、專注模式
    meow:      [[67, 0, 0.26, 0.05, 'triangle', 72], [72, 0.16, 0.32, 0.045, 'triangle', 63]],
    purr:      [[170, 0, 0.9, 0.06, 'noise', 120, 12], [31, 0, 0.9, 0.035, 'triangle', 31, 12]],
    pat:       [[50, 0, 0.07, 0.05, 'sine']],
    splash:    [[1500, 0, 0.2, 0.035, 'noise', 500]],
    wsRun:     [[45, 0, 0.12, 0.13, 'sine'], [57, 0.06, 0.14, 0.06, 'triangle'], [64, 0.13, 0.2, 0.05, 'triangle'], [69, 0.2, 0.28, 0.045, 'sine']],
    trash:     [[900, 0, 0.22, 0.06, 'noise', 200], [43, 0, 0.18, 0.07, 'triangle', 36]],
    focusOn:   [[57, 0, 0.5, 0.05, 'sine', 50], [45, 0.1, 0.7, 0.045, 'sine']],
    focusOff:  [[45, 0, 0.4, 0.045, 'sine', 52], [57, 0.12, 0.5, 0.05, 'sine']],
    // 震框機：很低的隆隆聲，一陣往外散的風聲
    shk:       [[28, 0, 0.55, 0.07, 'sawtooth', 26, 7], [240, 0, 0.6, 0.05, 'noise', 70], [40, 0.05, 0.4, 0.04, 'triangle', 36]],
    tap:       [[57, 0, 0.07, 0.10, 'sine']],
    toggleOn:  [[55, 0, 0.12, 0.09, 'triangle'], [62, 0.07, 0.16, 0.08, 'triangle']],
    toggleOff: [[62, 0, 0.12, 0.08, 'triangle'], [55, 0.07, 0.16, 0.08, 'triangle']],
    menu:      [[50, 0, 0.1, 0.08, 'sine'], [57, 0.05, 0.12, 0.06, 'sine']],
    warn:      [[48, 0, 0.18, 0.08, 'triangle'], [47, 0.12, 0.22, 0.07, 'triangle']],
    // 拿起、放下（零件和物件都一樣）
    pick:      [[45, 0, 0.09, 0.13, 'sine'], [52, 0.03, 0.08, 0.05, 'triangle']],
    drop:      [[40, 0, 0.14, 0.15, 'sine'], [47, 0.02, 0.1, 0.05, 'triangle']],
    // 新做出一個零件：落地一聲再往上兩個音，像組好了
    build:     [[38, 0, 0.18, 0.16, 'sine'], [700, 0, 0.06, 0.05, 'noise', 300], [52, 0.07, 0.12, 0.07, 'triangle'], [59, 0.15, 0.22, 0.06, 'triangle']],
    // 刪掉（零件、物件、任務、子任務都一樣）：往下滑、帶一點碎掉的雜訊
    remove:    [[57, 0, 0.26, 0.09, 'triangle', 45], [1100, 0.02, 0.22, 0.06, 'noise', 220]],
    // 接上（輸送帶、時鐘連電池）：兩下有金屬感的方波
    link:      [[50, 0, 0.1, 0.035, 'square'], [57, 0.06, 0.16, 0.03, 'square'], [62, 0.06, 0.2, 0.05, 'sine']],
    unlink:    [[57, 0, 0.1, 0.03, 'square'], [50, 0.06, 0.16, 0.03, 'square'], [45, 0.06, 0.2, 0.05, 'sine']],
    // 馬達：低沉的鋸齒波轉起來、慢下來
    motorOn:   [[31, 0, 0.42, 0.06, 'sawtooth', 40], [43, 0.05, 0.32, 0.03, 'triangle', 52]],
    motorOff:  [[40, 0, 0.42, 0.06, 'sawtooth', 29], [52, 0, 0.3, 0.03, 'triangle', 43]],
    rotate:    [[64, 0, 0.04, 0.05, 'square'], [59, 0.06, 0.05, 0.05, 'square']],
    // 傳送門：吸進去的上升風聲＋從另一邊「啵」出來
    warp:      [[260, 0, 0.26, 0.09, 'noise', 2200], [48, 0, 0.24, 0.07, 'sine', 72], [67, 0.2, 0.1, 0.08, 'sine'], [55, 0.22, 0.22, 0.06, 'triangle', 50]],
    // 掉進虛空消失：往下沉的風聲
    vanish:    [[1600, 0, 0.5, 0.06, 'noise', 180], [55, 0, 0.45, 0.04, 'sine', 36]],
    // 從派發點送出：輕輕一彈
    dispatch:  [[45, 0, 0.08, 0.11, 'sine', 52], [57, 0.04, 0.12, 0.06, 'triangle'], [62, 0.09, 0.14, 0.04, 'triangle']],
    dock:      [[52, 0, 0.2, 0.08, 'triangle'], [57, 0.12, 0.28, 0.08, 'triangle']],
    eject:     [[57, 0, 0.16, 0.07, 'triangle'], [52, 0.1, 0.24, 0.07, 'triangle'], [600, 0.08, 0.12, 0.03, 'noise', 250]],
    grind:     [[520, 0, 0.55, 0.16, 'noise', 520, 6], [70, 0, 0.3, 0.2, 'sine', 42]],
    // 開始、暫停（任務、子任務、時鐘倒數都一樣）：電源打開／關掉
    start:     [[43, 0, 0.3, 0.08, 'sine', 55], [62, 0.16, 0.26, 0.07, 'triangle'], [67, 0.24, 0.3, 0.04, 'sine']],
    pause:     [[55, 0, 0.3, 0.08, 'sine', 43], [57, 0, 0.14, 0.06, 'triangle'], [50, 0.1, 0.22, 0.05, 'triangle']],
    charge:    [[53, 0, 0.35, 0.08, 'triangle'], [57, 0.11, 0.35, 0.08, 'triangle'], [60, 0.22, 0.5, 0.08, 'triangle']],
    full:      [[53, 0, 0.4, 0.08, 'triangle'], [57, 0.12, 0.4, 0.08, 'triangle'], [60, 0.24, 0.4, 0.08, 'triangle'], [65, 0.38, 0.9, 0.08, 'sine']],
    // 任務整個完成、收進「完成」：低音墊底的琶音，最後一個音留長
    achieve:   [[41, 0, 1.2, 0.07, 'sine'], [53, 0, 0.5, 0.07, 'triangle'], [57, 0.1, 0.5, 0.07, 'triangle'], [60, 0.2, 0.5, 0.07, 'triangle'], [65, 0.3, 0.6, 0.07, 'triangle'], [69, 0.44, 1.4, 0.06, 'sine'], [72, 0.6, 1.2, 0.03, 'sine']],
    // 新增任務／子任務：一聲五度的輕響
    create:    [[60, 0, 0.32, 0.07, 'sine'], [67, 0.03, 0.36, 0.05, 'sine']],
    // 取消完成、回到任務
    revert:    [[60, 0, 0.12, 0.07, 'triangle'], [55, 0.08, 0.22, 0.07, 'triangle', 53]],
    alarm:     [[57, 0, 0.6, 0.09, 'sine'], [64, 0.2, 0.7, 0.08, 'sine'], [57, 0.75, 0.6, 0.08, 'sine'], [64, 0.95, 0.9, 0.07, 'sine']],
    // 復原：倒吸一口氣；重做：往前推
    undo:      [[1800, 0, 0.2, 0.05, 'noise', 300], [60, 0, 0.2, 0.06, 'sine', 50]],
    redo:      [[300, 0, 0.2, 0.05, 'noise', 1800], [50, 0, 0.2, 0.06, 'sine', 60]],
    // 升降機：機械絞盤轉起來；放到另一條輸送帶上「喀」一聲
    lift:      [[33, 0, 0.5, 0.05, 'sawtooth', 38], [400, 0, 0.45, 0.04, 'noise', 700], [45, 0.02, 0.12, 0.06, 'square']],
    // 彈射器：彈簧一壓一彈，音高往上滑
    launch:    [[38, 0, 0.07, 0.07, 'triangle'], [45, 0.07, 0.3, 0.09, 'triangle', 64], [700, 0.07, 0.2, 0.03, 'noise', 1400]],
    // 箱子變大：木箱撐開的低音「啵」
    grow:      [[43, 0, 0.14, 0.1, 'sine', 50], [48, 0.08, 0.2, 0.06, 'triangle'], [300, 0, 0.1, 0.03, 'noise', 500]],
    // 按鈕：短短一下「喀」
    press:     [[45, 0, 0.06, 0.09, 'triangle'], [1500, 0, 0.03, 0.04, 'noise', 700]],
    // 火箭炮：低沉的一推＋往上竄的風聲；爆炸：很低的轟一聲，不刺耳
    rkFire:    [[36, 0, 0.18, 0.12, 'sine', 30], [500, 0, 0.5, 0.07, 'noise', 2200]],
    boom:      [[33, 0, 0.7, 0.2, 'sine', 22], [900, 0, 0.9, 0.12, 'noise', 90], [40, 0.02, 0.25, 0.06, 'triangle', 28]],
    // 監測器送出訊號：兩個輕的音
    blip:      [[64, 0, 0.05, 0.035, 'sine']],
    // 效果生成器的音效（都偏低、偏柔）
    fx_ding:   [[67, 0, 0.55, 0.05, 'sine'], [79, 0, 0.25, 0.012, 'sine']],
    fx_dong:   [[43, 0, 0.3, 0.13, 'sine', 31], [320, 0, 0.07, 0.035, 'noise', 120]],
    fx_beep:   [[69, 0, 0.12, 0.02, 'square']],
    fx_bell:   [[64, 0, 1.0, 0.04, 'sine'], [76, 0, 0.6, 0.012, 'sine'], [71, 0.01, 0.7, 0.01, 'triangle']],
    fuse:      [[45, 0, 0.7, 0.05, 'triangle', 57], [52, 0.35, 0.6, 0.05, 'triangle', 64], [57, 0.8, 0.6, 0.05, 'sine', 69], [64, 1.3, 0.5, 0.05, 'sine', 69], [57, 2.3, 0.9, 0.06, 'triangle']],
    pulse:     [[43, 0, 0.5, 0.06, 'triangle', 55], [55, 0.2, 0.7, 0.04, 'sine'], [62, 0.45, 0.9, 0.035, 'sine']],
    grab:      [[50, 0, 0.07, 0.05, 'square'], [45, 0.05, 0.14, 0.06, 'triangle']],
    snap:      [[60, 0, 0.07, 0.06, 'triangle'], [67, 0.07, 0.18, 0.06, 'triangle']],
    signal:    [[62, 0, 0.09, 0.06, 'triangle'], [69, 0.09, 0.14, 0.05, 'triangle']],
    // 煙花：往上的哨音、炸開的悶響，接著一陣細碎的劈啪
    fwUp:      [[300, 0, 0.7, 0.04, 'noise', 1500], [60, 0, 0.6, 0.025, 'sine', 72]],
    fwPop:     [[38, 0, 0.35, 0.14, 'sine', 30], [1200, 0, 0.35, 0.08, 'noise', 200], [2400, 0.25, 0.6, 0.035, 'noise', 1800, 7]],
    clank:     [[41, 0, 0.12, 0.13, 'sine'], [900, 0, 0.06, 0.05, 'noise', 300], [52, 0.03, 0.08, 0.04, 'square']],
    // 在場景上打字：很輕的一下
    type:      [[1400, 0, 0.03, 0.035, 'noise', 900]]
  };
  let noiseBuf = null;
  function noise() {
    if (!noiseBuf) { const len = Math.floor(ac.sampleRate * 1.5); noiseBuf = ac.createBuffer(1, len, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
    const src = ac.createBufferSource(); src.buffer = noiseBuf; return src;
  }
  function note(t0, [m, d, len, pk, type, to, stutter]) {
    const t = t0 + d, g = ac.createGain();
    let src;
    if (type === 'noise') {
      src = noise();
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
      lp.frequency.setValueAtTime(m, t); if (to) lp.frequency.exponentialRampToValueAtTime(to, t + len);
      src.connect(lp); lp.connect(g);
    } else {
      src = ac.createOscillator(); src.type = type;
      src.frequency.setValueAtTime(mtof(m), t); if (to != null) src.frequency.exponentialRampToValueAtTime(mtof(to), t + len * 0.9);
      src.connect(g);
    }
    g.gain.setValueAtTime(0, t);
    if (stutter) for (let k = 0; k < stutter; k++) g.gain.linearRampToValueAtTime(k % 2 ? pk * 0.3 : pk, t + k * 0.07 + 0.035);
    else g.gain.linearRampToValueAtTime(pk, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(sfxBus);
    src.start(t); src.stop(t + len + 0.05);
  }
  // delay：秒，讓同一瞬間的兩個聲音錯開
  // shift：整個配方移調幾個半音（效果生成器的音高、音階用）
  function sfx(name, delay = 0, shift = 0) {
    if (!WS.audio.sfxOn || !unlocked || !RECIPES[name]) return false;
    const now = performance.now(), key = name + ':' + shift;
    if (now - (last[key] || 0) < 45) return false;            // 同一個音效不要疊太密
    last[key] = now;
    if (!ac) init();
    if (ac.state !== 'running') ac.resume();
    const t0 = ac.currentTime + 0.01 + delay;
    for (const n of RECIPES[name]) note(t0, shift && n[4] !== 'noise' ? [n[0] + shift, n[1], n[2], n[3], n[4], n[5] != null ? n[5] + shift : n[5], n[6]] : n);
    return true;
  }

  // 第一次互動才解鎖；音樂預設開就在這時淡入
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    if (!ac) init();
    ac.resume();
    if (wantMusic && !document.hidden) musicStart();
  }
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, unlock, { capture: true });
  // 切到別的分頁就淡出，回來再淡入
  document.addEventListener('visibilitychange', () => {
    if (!wantMusic) return;
    if (document.hidden) musicStop(); else musicStart();
  });

  WS.audio = {
    sfxOn: true,
    sfx,
    names: () => Object.keys(RECIPES),
    // 調音量：音樂正在播就 0.25 秒滑到新音量
    setVolume(music, sfxV) {
      if (music != null) { musicVol = Math.max(0, Math.min(1, music)); if (ac && timer && !stopT) ramp(VOL(), 0.25); }
      if (sfxV != null) { sfxVol = Math.max(0, Math.min(1, sfxV)); if (ac) sfxBus.gain.setTargetAtTime(SFX_MAX * sfxVol, ac.currentTime, 0.05); }
    },
    setMusic(on) { wantMusic = on; if (on) musicStart(); else musicStop(); },
    get unlocked() { return unlocked; },
    get playing() { return !!timer && !stopT; }
  };
})();
