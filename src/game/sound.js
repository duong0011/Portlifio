// Tiny synthesized sound effects (WebAudio): no audio files to download.
let ac = null, master = null, on = false;

export function setSound(v) {
  on = v;
  if (on && !ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { on = false; return false; }
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0.18;
    master.connect(ac.destination);
  }
  if (on && ac.state === "suspended") ac.resume();
  return on;
}
export const soundOn = () => on;

function tone(freq, start, dur, { type = "square", gain = 0.5, slide = 0 } = {}) {
  const t = ac.currentTime + start;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

const SFX = {
  click: () => tone(660, 0, 0.05, { gain: 0.25 }),
  open: () => { tone(440, 0, 0.06, { type: "triangle" }); tone(660, 0.05, 0.08, { type: "triangle" }); },
  deny: () => tone(180, 0, 0.16, { type: "sawtooth", gain: 0.25, slide: -60 }),
  quack: () => tone(520, 0, 0.16, { type: "sawtooth", gain: 0.18, slide: -260 }),
  pickup: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.06, 0.12, { gain: 0.35 })),
  fix: () => { tone(784, 0, 0.1, { type: "triangle" }); tone(1175, 0.09, 0.2, { type: "triangle" }); },
  door: () => tone(220, 0, 0.25, { type: "triangle", gain: 0.35, slide: 120 }),
  whoosh: () => { tone(160, 0, 0.5, { type: "sine", gain: 0.3, slide: 520 }); tone(90, 0.05, 0.45, { type: "triangle", gain: 0.2, slide: 260 }); },
  success: () => [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.11, 0.2, { gain: 0.35 })),
  // the lion drum (festival A11): the big drum's "tùng", the rim's "cắc" on the beat, a soft count tick
  drum: () => { tone(110, 0, 0.28, { type: "sine", gain: 0.9, slide: -55 }); tone(70, 0, 0.32, { type: "triangle", gain: 0.5, slide: -20 }); },
  cac: () => tone(1250, 0, 0.045, { type: "square", gain: 0.12 }),
  tick: () => tone(880, 0, 0.03, { type: "triangle", gain: 0.12 }),
};

export function sfx(name) {
  if (!on || !ac || !SFX[name]) return;
  try { SFX[name](); } catch { /* audio is optional */ }
}
