// ══════════════════════════════════════════════════════════════════
//  Music: an original ambient piece, written here and played live with
//  Web Audio (no recordings, nobody else's song). Soft chords drift through
//  four changes; quiet bell notes fall now and then, like drops.
// ══════════════════════════════════════════════════════════════════
function createMusic() {
  const VOL = 0.4;                               // quiet by default (about -35 dB)
  const FADE_IN = 3, FADE_OUT = 1.8;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  // D major 9, B minor 9, G major 7, A add 9: each held for one bar of eight seconds
  const CHORDS = [[50, 57, 61, 64, 66], [47, 54, 57, 61, 62], [43, 50, 54, 59, 61], [45, 52, 57, 59, 64]];
  const BELLS = [62, 64, 66, 69, 71, 74, 76, 78, 81];   // D major pentatonic
  const BAR = 8;
  let ac = null, bus, master, timer = null, stopT = null, nextBar = 0, nextBell = 0, bar = 0;

  function room(sec) {                           // a soft, generated reverb tail
    const len = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
    }
    return b;
  }
  function init() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0;
    const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2400; tone.Q.value = 0.4;
    const verb = ac.createConvolver(); verb.buffer = room(3.4);
    const wet = ac.createGain(); wet.gain.value = 0.6;
    const dry = ac.createGain(); dry.gain.value = 0.65;
    bus = ac.createGain();
    bus.connect(dry); bus.connect(verb); verb.connect(wet);
    dry.connect(tone); wet.connect(tone); tone.connect(master); master.connect(ac.destination);
  }
  function voice(type, f, detune, t0, t1, peak, attack, release) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.setValueAtTime(peak, t1);
    g.gain.linearRampToValueAtTime(0, t1 + release);
    o.connect(g); g.connect(bus);
    o.start(t0); o.stop(t1 + release + 0.1);
  }
  function chord(notes, t) {
    notes.forEach((m, j) => {
      const f = mtof(m), pk = 0.028 - j * 0.002;
      voice('sine', f, -5, t, t + BAR, pk, 2.6, 3);
      voice('triangle', f, 6, t + 0.15, t + BAR, pk * 0.5, 2.6, 3);
    });
    voice('sine', mtof(notes[0] - 12), 0, t, t + BAR, 0.05, 2, 3);     // a low root under it
  }
  function bell(t) {
    const m = BELLS[Math.floor(Math.random() * BELLS.length)];
    [[0, 1], [0.42, 0.35]].forEach(([d, k]) => {                       // the note and one soft echo
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = mtof(m);
      g.gain.setValueAtTime(0, t + d);
      g.gain.linearRampToValueAtTime(0.045 * k, t + d + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 2.4);
      o.connect(g); g.connect(bus);
      o.start(t + d); o.stop(t + d + 2.5);
    });
  }
  function schedule() {                          // keep about two seconds of music queued
    const t = ac.currentTime + 2;
    while (nextBar < t) { chord(CHORDS[bar++ % CHORDS.length], nextBar); nextBar += BAR; }
    while (nextBell < t) {
      if (Math.random() < 0.55) bell(nextBell);
      nextBell += [0.5, 0.75, 1, 1.5, 2][Math.floor(Math.random() * 5)];
    }
  }
  function ramp(to, sec) {
    const g = master.gain, t = ac.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + sec);
  }
  return {
    start() {
      if (!ac) init();
      ac.resume();
      clearTimeout(stopT);
      if (!timer) {
        nextBar = ac.currentTime + 0.05; nextBell = ac.currentTime + 3; bar = 0;
        schedule(); timer = setInterval(schedule, 250);
      }
      ramp(VOL, FADE_IN);
    },
    stop() {
      if (!ac) return;
      ramp(0, FADE_OUT);
      clearTimeout(stopT);
      stopT = setTimeout(() => { clearInterval(timer); timer = null; ac.suspend(); }, FADE_OUT * 1000 + 300);
    },
  };
}
