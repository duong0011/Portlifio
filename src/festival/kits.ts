// The four controllers every activity is built from (GDD v2 "4 bộ điều khiển"), as input-free logic: the scene feeds
// them time and pointer positions, they say what happened. Each has an assist mode (wider windows, slower meters) and
// none needs precise timing to complete (the GDD: a score of 0 still completes; skill only earns the gold trim).

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// ------------------------------------------------------------ THROW: aim, charge, release (A03 darts, A04 rings)
/** Hold to charge: power swings 0 → 1 → 0 (a ping-pong meter), release fires with the aim and the power at that moment. */
export function throwKit(opts: { period?: number; assist?: boolean } = {}) {
  const period = (opts.period ?? 1.4) * (opts.assist ? 1.6 : 1);
  let aim = { x: 0, y: 0 }, t = 0, charging = false;
  const power = () => { const u = (t / period) % 2; return u < 1 ? u : 2 - u; };
  return {
    get aim() { return aim; },
    get charging() { return charging; },
    get power() { return charging ? power() : 0; },
    setAim(x: number, y: number) { aim = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) }; },
    press() { charging = true; t = 0; },
    update(dt: number) { if (charging) t += dt; },
    /** Release: the throw. With the assist, the throw drifts toward the aim's centre less (spread halved). */
    release(): { x: number; y: number; power: number } | null {
      if (!charging) return null;
      charging = false;
      const p = power(), spread = (1 - p) * (opts.assist ? 0.12 : 0.25);
      return { x: aim.x, y: aim.y - spread, power: p };
    },
  };
}
/** Score of a throw landing at (x, y) on a round target of radius 1 centred at 0: rings worth 50/25/10, outside 0. */
export const ringScore = (x: number, y: number, rings: [number, number][] = [[0.15, 50], [0.45, 25], [1, 10]]) => {
  const r = Math.hypot(x, y);
  for (const [radius, pts] of rings) if (r <= radius) return pts;
  return 0;
};

// ------------------------------------------------------------ CUE: hit on the beat (A06 lô tô, A11 lion drum)
export type Judge = "perfect" | "good" | "miss";
/** A chart of cue times (seconds). press(t) judges the nearest unjudged cue; cues passed without a press are misses. */
export function cueKit(chart: number[], opts: { perfect?: number; good?: number; assist?: boolean } = {}) {
  const k = opts.assist ? 1.8 : 1;
  const perfect = (opts.perfect ?? 0.06) * k, good = (opts.good ?? 0.14) * k;
  const cues = [...chart].sort((a, b) => a - b).map((at) => ({ at, judge: null as Judge | null }));
  const tally = { perfect: 0, good: 0, miss: 0 };
  let combo = 0, best = 0;
  const mark = (c: (typeof cues)[number], j: Judge) => {
    c.judge = j; tally[j]++;
    combo = j === "miss" ? 0 : combo + 1; best = Math.max(best, combo);
  };
  return {
    get tally() { return tally; }, get combo() { return combo; }, get bestCombo() { return best; },
    get done() { return cues.every((c) => c.judge !== null); },
    /** Upcoming cues for drawing (time and whether judged). */
    get cues() { return cues; },
    /** Time passes: cues more than `good` late without a press are misses. */
    update(now: number) { for (const c of cues) if (!c.judge && now - c.at > good) mark(c, "miss"); },
    press(now: number): Judge | null {
      const c = cues.find((q) => !q.judge && Math.abs(now - q.at) <= good);
      if (!c) return null;     // a press between cues costs nothing
      const j: Judge = Math.abs(now - c.at) <= perfect ? "perfect" : "good";
      mark(c, j);
      return j;
    },
    /** 0..100: perfect 1, good 0.6. */
    score() { return Math.round((100 * (tally.perfect + 0.6 * tally.good)) / Math.max(1, cues.length)); },
  };
}

// ------------------------------------------------------------ DRAG: trace a shape (A09 calligraphy, A13 stars, A08, A15)
export type P2 = [number, number];
const segDist = (p: P2, a: P2, b: P2) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const u = L ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L) : 0;
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
};
const toPath = (p: P2, path: P2[]) => { let d = Infinity; for (let i = 1; i < path.length; i++) d = Math.min(d, segDist(p, path[i - 1], path[i])); return path.length === 1 ? Math.hypot(p[0] - path[0][0], p[1] - path[0][1]) : d; };
/**
 * Trace a guide path (in any units; `tol` in the same units). Coverage: how much of the guide the stroke went along;
 * accuracy: how much of the stroke stayed near the guide. Complete when coverage reaches `need`.
 */
export function dragKit(guide: P2[], opts: { tol?: number; need?: number; samples?: number; assist?: boolean } = {}) {
  const tol = (opts.tol ?? 0.08) * (opts.assist ? 1.7 : 1), need = opts.need ?? 0.8;
  // the guide resampled evenly: each sample is covered once a stroke point comes within tol
  const samples: P2[] = [];
  const n = opts.samples ?? 40;
  const lens = [0]; for (let i = 1; i < guide.length; i++) lens.push(lens[i - 1] + Math.hypot(guide[i][0] - guide[i - 1][0], guide[i][1] - guide[i - 1][1]));
  const total = lens[lens.length - 1];
  for (let s = 0; s <= n; s++) {
    const d = (total * s) / n; let i = 1; while (i < lens.length - 1 && lens[i] < d) i++;
    const seg = lens[i] - lens[i - 1] || 1, u = (d - lens[i - 1]) / seg;
    samples.push(guide.length === 1 ? guide[0] : [guide[i - 1][0] + (guide[i][0] - guide[i - 1][0]) * u, guide[i - 1][1] + (guide[i][1] - guide[i - 1][1]) * u]);
  }
  const covered = new Array(samples.length).fill(false);
  let inside = 0, points = 0, down = false;
  return {
    get down() { return down; },
    start(p: P2) { down = true; this.move(p); },
    move(p: P2) {
      if (!down) return;
      points++; if (toPath(p, guide) <= tol) inside++;
      samples.forEach((q, i) => { if (!covered[i] && Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol * 1.5) covered[i] = true; });
    },
    end() { down = false; },
    get coverage() { return covered.filter(Boolean).length / covered.length; },
    get accuracy() { return points ? inside / points : 0; },
    get complete() { return this.coverage >= need; },
    reset() { covered.fill(false); inside = 0; points = 0; down = false; },
    /** 0..100 */
    score() { return Math.round(100 * this.coverage * (0.5 + 0.5 * this.accuracy)); },
  };
}

// ------------------------------------------------------------ REST: stay a while (A01 gate, A02 fireflies, A07, A10, A12, A14)
/** Stay for `seconds`; moving away (cancel) resets. Progress 0..1; reduced motion changes nothing here. */
export function restKit(seconds: number) {
  let t = 0, active = false, done = false;
  return {
    get progress() { return clamp(t / seconds); }, get active() { return active; }, get done() { return done; },
    start() { if (!done) { active = true; t = 0; } },
    update(dt: number) { if (!active || done) return false; t += dt; if (t >= seconds) { done = true; active = false; return true; } return false; },
    cancel() { active = false; t = 0; },
  };
}
