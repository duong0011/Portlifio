// Tiny synthesized sound effects (WebAudio): no audio files to download.
// Sound is on unless the visitor switched it off, but browsers refuse audio before a click or key: wakeSound(), called on
// each of those (game.js), makes the AudioContext then, and wakes it again when a phone has put it to sleep.
let ac = null, master = null, on = true;

export function wakeSound() {
  if (!on) return;
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0.45;   // the loudest (the drum) peaks near 0.6; much lower and laptop speakers lose the clicks
    master.connect(ac.destination);
  }
  if (ac.state !== "running") ac.resume().catch(() => {});
}
export function setSound(v) {
  on = v;
  wakeSound();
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

// Filtered noise: air, paper, wood, wheels. `from` → `to` is where the filter sits, `attack` how softly it comes in.
let hiss = null;
function noise(start, dur, { from = 1000, to = from, q = 0.8, gain = 0.5, attack = 0.005, filter = "bandpass" } = {}) {
  if (!hiss) {
    hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ac.currentTime + start;
  const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  n.buffer = hiss; n.loop = true;
  f.type = filter; f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(master);
  n.start(t, Math.random() * 0.5); n.stop(t + dur + 0.02);
}
/** Something solid touching wood: a short low body and the contact's click. */
function knock(start, freq, gain) {
  tone(freq, start, 0.09, { type: "sine", gain, slide: -freq * 0.35 });
  noise(start, 0.025, { from: freq * 9, q: 0.7, gain: gain * 0.6, attack: 0.002 });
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

  // the studio: a real room in daylight, so soft and made of its materials, where the arcade's and the fair's are blips
  hover: () => tone(1500, 0, 0.04, { type: "sine", gain: 0.16 }),
  tap: () => knock(0, 420, 0.4),
  panel: () => { noise(0, 0.2, { from: 900, to: 2600, gain: 0.5, attack: 0.07 }); tone(587, 0.06, 0.16, { type: "sine", gain: 0.16 }); },
  close: () => { noise(0, 0.18, { from: 2200, to: 700, gain: 0.45, attack: 0.03 }); knock(0.1, 240, 0.3); },
  glide: () => noise(0, 0.7, { from: 320, to: 800, q: 0.6, gain: 0.65, attack: 0.3 }),   // the camera going closer
  // held things: the pin comes out and the card swings up; turned in the hand; back on its spot
  badge: () => { tone(900, 0, 0.05, { type: "sine", gain: 0.35, slide: 700 }); noise(0.04, 0.3, { from: 1400, to: 3800, gain: 0.5, attack: 0.09 }); },
  phone: () => { knock(0, 520, 0.3); noise(0.03, 0.22, { from: 700, to: 1600, gain: 0.35, attack: 0.08 }); tone(988, 0.2, 0.14, { type: "sine", gain: 0.28 }); tone(1319, 0.31, 0.26, { type: "sine", gain: 0.28 }); },
  turn: () => noise(0, 0.09, { from: 1800, to: 2600, gain: 0.45, attack: 0.03 }),
  place: () => { knock(0, 300, 0.45); knock(0.06, 360, 0.18); },
  // Duong's chair: casters on the floor, then the gas spring as he gets up
  chair: () => { noise(0, 0.6, { from: 380, to: 620, q: 1, gain: 1, attack: 0.15 }); knock(0.08, 210, 0.35); knock(0.3, 230, 0.35); noise(0.7, 0.3, { from: 2600, to: 1500, gain: 0.35, attack: 0.05 }); },
  book: () => { noise(0, 0.24, { from: 600, to: 1500, gain: 0.55, attack: 0.1 }); knock(0.24, 190, 0.5); noise(0.36, 0.16, { from: 3000, to: 1800, gain: 0.3, attack: 0.04 }); },
  frame: () => { knock(0, 620, 0.25); tone(2093, 0.01, 0.5, { type: "sine", gain: 0.12 }); tone(3140, 0.01, 0.3, { type: "sine", gain: 0.06 }); },
  printer: () => {
    knock(0, 260, 0.3);
    for (let i = 0; i < 5; i++) { noise(0.12 + i * 0.17, 0.13, { from: 1100, to: 1500, q: 3, gain: 0.6, attack: 0.03 }); tone(118, 0.12 + i * 0.17, 0.13, { type: "triangle", gain: 0.22, slide: 26 }); }
    noise(1.0, 0.28, { from: 1600, to: 3600, gain: 0.45, attack: 0.08 });
  },
  latch: () => { knock(0, 700, 0.3); knock(0.09, 330, 0.4); },
  copy: () => { tone(880, 0, 0.08, { type: "sine", gain: 0.3 }); tone(1319, 0.08, 0.2, { type: "sine", gain: 0.3 }); },
};

/** Hover plays at most this often (ms): a pointer crossing the room passes over many things. */
const HOVER_GAP = 90;
let lastHover = -Infinity;

export function sfx(name) {
  if (!on || !ac || !SFX[name]) return;
  if (name === "hover") {
    const now = performance.now();
    if (ac.state !== "running" || now - lastHover < HOVER_GAP) return;
    lastHover = now;
  }
  try { SFX[name](); } catch { /* audio is optional */ }
}
