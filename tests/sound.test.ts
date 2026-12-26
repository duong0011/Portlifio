// The studio's interaction sounds (src/game/sound.js, wired in src/game/game.js), on a stand-in AudioContext that counts
// what gets started. sfx() ignores a name it does not know, so a typo would be silent: every name used is played here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

let started = 0, contexts = 0;
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(v: number) { assert.ok(v > 0, "an exponential ramp cannot reach 0"); } });
const node = () => ({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), type: "", buffer: null, loop: false,
  connect(to: unknown) { return to; }, start() { started++; }, stop() {} });
class FakeContext {
  state = "running"; currentTime = 0; sampleRate = 8000; destination = {};
  constructor() { contexts++; }
  createGain = node; createOscillator = node; createBiquadFilter = node; createBufferSource = node;
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { getChannelData: () => d }; }
  async resume() { this.state = "running"; }
}
Object.assign(globalThis, { window: { AudioContext: FakeContext } });

let copy = 0;
const load = () => import(`../src/game/sound.js?${copy++}`);
const plays = (sound: { sfx(n: string): void }, name: string) => { const n = started; sound.sfx(name); return started > n; };
const src = (f: string) => readFileSync(new URL("../src/" + f, import.meta.url), "utf8");

test("sound is on from the first click, with nothing to switch on", async () => {
  const s = await load();
  contexts = 0;
  assert.equal(plays(s, "tap"), false, "no audio before a click: the browser would refuse it");
  assert.equal(contexts, 0);
  s.wakeSound();
  assert.equal(s.soundOn(), true);
  assert.equal(plays(s, "tap"), true);
  s.wakeSound();
  assert.equal(contexts, 1, "one AudioContext however many clicks");
});

test("switched off, nothing plays, and a click does not switch it back on", async () => {
  const s = await load();
  s.setSound(false);
  s.wakeSound();
  assert.equal(plays(s, "tap"), false);
  s.setSound(true);
  assert.equal(plays(s, "tap"), true);
});

test("sweeping the pointer over many things does not rattle", async () => {
  const s = await load();
  s.wakeSound();
  assert.equal(plays(s, "hover"), true);
  assert.equal(plays(s, "hover"), false);
});

test("every sound the site asks for exists", async () => {
  const files = ["game", "festival", "world"].flatMap((d) => readdirSync(new URL("../src/" + d, import.meta.url)).map((f) => `${d}/${f}`)).filter((f) => /\.(js|ts)$/.test(f) && f !== "game/sound.js");
  const names = new Set<string>();
  for (const f of files) for (const call of src(f).matchAll(/\bsfx\(([^;]*?)\)/g)) for (const n of call[1].matchAll(/[?:(]\s*"([\w-]+)"|^"([\w-]+)"/g)) names.add(n[1] ?? n[2]);
  const objects = src("game/game.js").match(/const OBJECT_SOUND = \{([\s\S]*?)\};/)?.[1] ?? "";
  for (const n of objects.matchAll(/:\s*"([\w-]+)"/g)) names.add(n[1]);
  assert.ok(names.has("printer") && names.has("place") && names.has("close"), "found: " + [...names]);
  for (const n of names) { const s = await load(); s.wakeSound(); assert.ok(plays(s, n), `sfx("${n}") plays nothing`); }
});

test("each thing in the studio has its own sound", () => {
  const objects = src("game/game.js").match(/const OBJECT_SOUND = \{([\s\S]*?)\};/)?.[1] ?? "";
  for (const id of ["duong", "badge-supercent", "badge-iit", "badge-maru", "bookshelf", "education", "phone", "printer", "door", "window"])
    assert.match(objects, new RegExp(`(^|[\\s,{])"?${id}"?:`), `${id} has no sound`);
});
