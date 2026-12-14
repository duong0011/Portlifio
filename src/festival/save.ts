// The festival's save, schema 2 (GDD v2 "Tiến trình & save"): parse, validate, migrate from schema 1 (GDD v1), and a
// store over localStorage that never throws. Written on events (a stamp, a part, a setting, a phase), never per frame.
import { ACTIVITY, ACTIVITIES, DEFAULT_PART, NIGHT, PART, RETIRED, isActivityId, type ActivityId, type ClockSpeed } from "./data.ts";

export interface LanternState { frame: string; offering: string | null; word: string | null; wish: string | null; light: string }
export interface Released extends LanternState { night: number; wishText: string | null; at: number }
export interface Settings {
  audio: boolean; quality: "auto" | "low" | "medium" | "high"; reducedMotion: boolean; reducedFlashes: boolean;
  assist: boolean; mode: "festival" | "developer"; clockSpeed: ClockSpeed;
}
export interface NightState { index: number; clockMin: number; fired: string[]; midnightDone: boolean }
export interface SaveV2 {
  schemaVersion: 2;
  completedActivityIds: ActivityId[];
  bestScores: Partial<Record<ActivityId, number>>;
  unlockedCosmetics: string[];
  equippedCosmetics: Record<string, string>;
  foodTasted: string[];
  constellations: string[];
  secrets: string[];
  /** The player's wish text (A10), at most 120 characters, plain text. */
  wish: string | null;
  album: { kind: string; at: number; data: Record<string, unknown> }[];
  settings: Settings;
  night: NightState;
  lantern: LanternState;
  unlockedParts: string[];
  goldParts: string[];
  banhChung: { state: "none" | "boiling" | "ready" | "taken"; startClockMin: number | null };
  /** The last 7 lanterns released (drawn on the river); the album keeps every one. */
  released: Released[];
  legacyActivityIds: string[];
}

export const KEY = "ttd.festival.v2";
export const KEY_V1 = "ttd.festival.v1";
export const WISH_MAX = 120;
export const RELEASED_MAX = 7;

export function fresh(): SaveV2 {
  return {
    schemaVersion: 2, completedActivityIds: [], bestScores: {}, unlockedCosmetics: [], equippedCosmetics: {},
    foodTasted: [], constellations: [], secrets: [], wish: null, album: [],
    settings: { audio: true, quality: "auto", reducedMotion: false, reducedFlashes: false, assist: false, mode: "festival", clockSpeed: "normal" },
    night: { index: 1, clockMin: NIGHT.start, fired: [], midnightDone: false },
    lantern: { frame: DEFAULT_PART.frame, offering: null, word: null, wish: null, light: DEFAULT_PART.light },
    unlockedParts: [DEFAULT_PART.frame, DEFAULT_PART.light], goldParts: [],
    banhChung: { state: "none", startClockMin: null }, released: [], legacyActivityIds: [],
  };
}

// ------------------------------------------------------------ validation helpers (anything odd falls back to fresh values)
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);
const uniq = <T,>(a: T[]) => [...new Set(a)];
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);
/** Plain text, at most WISH_MAX characters (code points), no control characters. Rendered with textContent only. */
export function cleanWish(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = [...v.replace(/[\u0000-\u001f\u007f]/g, " ").trim()].slice(0, WISH_MAX).join("");
  return t || null;
}
const part = (v: unknown, slot: string) => (typeof v === "string" && PART.get(v)?.slot === slot ? v : null);

function lanternOf(v: unknown, unlocked: Set<string>): LanternState {
  const o = isObj(v) ? v : {};
  const ok = (id: string | null) => (id && unlocked.has(id) ? id : null);
  return {
    frame: ok(part(o.frame, "frame")) ?? DEFAULT_PART.frame,
    offering: ok(part(o.offering, "offering")),
    word: ok(part(o.word, "word")),
    wish: ok(part(o.wish, "wish")),
    light: ok(part(o.light, "light")) ?? DEFAULT_PART.light,
  };
}

function settingsOf(v: unknown): Settings {
  const o = isObj(v) ? v : {}, d = fresh().settings;
  return {
    audio: bool(o.audio, d.audio), quality: oneOf(o.quality, ["auto", "low", "medium", "high"] as const, d.quality),
    reducedMotion: bool(o.reducedMotion, d.reducedMotion), reducedFlashes: bool(o.reducedFlashes, d.reducedFlashes),
    assist: bool(o.assist, d.assist), mode: oneOf(o.mode, ["festival", "developer"] as const, d.mode),
    clockSpeed: oneOf(o.clockSpeed, ["normal", "slow", "stop"] as const, d.clockSpeed),
  };
}

/** Parts a completed activity gives when a save does not say which (migration): all of them unless there is a choice. */
const partsFor = (id: ActivityId) => { const a = ACTIVITY.get(id)!; return a.pick ? [] : a.parts; };

export type Notice = null | "corrupt" | "newer" | "migrated";

/** Any stored value → a valid schema-2 save. Unknown or broken data gives a fresh save and a notice; nothing throws. */
export function migrate(raw: unknown): { save: SaveV2; notice: Notice } {
  if (!isObj(raw)) return { save: fresh(), notice: raw == null ? null : "corrupt" };
  const version = raw.schemaVersion;
  if (version !== 1 && version !== 2) return { save: fresh(), notice: typeof version === "number" && version > 2 ? "newer" : "corrupt" };
  const s = fresh();
  const ids = strs(raw.completedActivityIds);
  s.completedActivityIds = uniq(ids.filter(isActivityId));
  s.legacyActivityIds = uniq([...strs(raw.legacyActivityIds), ...ids.filter((i) => RETIRED.includes(i))]);
  if (isObj(raw.bestScores)) for (const [k, v] of Object.entries(raw.bestScores)) if (isActivityId(k) && typeof v === "number" && Number.isFinite(v)) s.bestScores[k] = v;
  s.unlockedCosmetics = uniq(strs(raw.unlockedCosmetics));
  if (isObj(raw.equippedCosmetics)) for (const [k, v] of Object.entries(raw.equippedCosmetics)) if (typeof v === "string") s.equippedCosmetics[k] = v;
  s.foodTasted = uniq(strs(raw.foodTasted));
  s.constellations = uniq(strs(raw.constellations));
  s.secrets = uniq(strs(raw.secrets));
  s.wish = cleanWish(raw.wish);
  s.album = Array.isArray(raw.album) ? raw.album.filter(isObj).map((a) => ({ kind: String(a.kind ?? "photo"), at: num(a.at, 0), data: isObj(a.data) ? a.data : {} })) : [];
  s.settings = settingsOf(raw.settings);
  if (version === 1) {
    // schema 1 had no lantern: give the parts its stamps stand for, so nothing done before is lost
    s.unlockedParts = uniq([...s.unlockedParts, ...s.completedActivityIds.flatMap(partsFor)]);
    if (s.wish) s.unlockedParts.push("wish.tag");
    return { save: s, notice: "migrated" };
  }
  s.unlockedParts = uniq([...s.unlockedParts, ...strs(raw.unlockedParts).filter((p) => PART.has(p))]);
  s.goldParts = uniq(strs(raw.goldParts).filter((p) => s.unlockedParts.includes(p)));
  const unlocked = new Set(s.unlockedParts);
  s.lantern = lanternOf(raw.lantern, unlocked);
  if (isObj(raw.night)) {
    const n = raw.night;
    s.night = {
      index: Math.max(1, Math.floor(num(n.index, 1))),
      clockMin: Math.min(NIGHT.midnight, Math.max(NIGHT.start, num(n.clockMin, NIGHT.start))),
      fired: uniq(strs(n.fired)), midnightDone: bool(n.midnightDone, false),
    };
  }
  if (isObj(raw.banhChung)) {
    const b = raw.banhChung;
    s.banhChung = { state: oneOf(b.state, ["none", "boiling", "ready", "taken"] as const, "none"), startClockMin: typeof b.startClockMin === "number" ? b.startClockMin : null };
  }
  if (Array.isArray(raw.released)) {
    s.released = raw.released.filter(isObj).map((r) => ({ ...lanternOf(r, new Set(PART.keys())), night: num(r.night, 1), wishText: cleanWish(r.wishText), at: num(r.at, 0) })).slice(-RELEASED_MAX);
  }
  return { save: s, notice: null };
}

/** The denominator: every activity ID of the registry (14). */
export const TOTAL = ACTIVITIES.length;

export interface Store {
  readonly available: boolean;
  load(): { save: SaveV2; notice: Notice };
  write(save: SaveV2): boolean;
  /** Reset after the player confirmed (GDD: reset progress with a confirmation). */
  reset(): SaveV2;
}

/** Storage → store. A missing or throwing storage (private mode) still plays the session, unsaved. */
export function createStore(storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null): Store {
  let available = !!storage;
  const read = (k: string) => { try { return storage?.getItem(k) ?? null; } catch { available = false; return null; } };
  return {
    get available() { return available; },
    load() {
      let text = read(KEY), from = KEY;
      if (text === null) { text = read(KEY_V1); from = KEY_V1; }
      if (text === null) return { save: fresh(), notice: null };
      let raw: unknown;
      try { raw = JSON.parse(text); } catch { return { save: fresh(), notice: "corrupt" }; }
      const out = migrate(raw);
      if (out.notice === "corrupt" || out.notice === "newer") {
        try { storage?.setItem(`${from}.backup`, text); } catch { /* keep going */ }
      }
      return out;
    },
    write(save) {
      if (!storage) return false;
      try { storage.setItem(KEY, JSON.stringify(save)); available = true; return true; } catch { available = false; return false; }
    },
    reset() {
      try { storage?.removeItem(KEY); } catch { /* nothing stored */ }
      return fresh();
    },
  };
}
