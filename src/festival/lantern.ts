// Lantern service (GDD v2 "cả đêm là để làm một chiếc hoa đăng"): the slots, equipping unlocked parts at the hub's table
// (with a draft that cancel throws away, QA26), the four HUD pips, and releasing the lantern at midnight.
import { DEFAULT_PART, FIRST_RELEASE_COSMETIC, PART, type Slot } from "./data.ts";
import { RELEASED_MAX, type LanternState, type SaveV2 } from "./save.ts";

/** The HUD's four pips: lit when the slot holds more than its default. Lời gửi is the word or the wish. */
export function pips(l: LanternState) {
  return {
    frame: l.frame !== DEFAULT_PART.frame,
    offering: l.offering !== null,
    message: l.word !== null || l.wish !== null,
    light: l.light !== DEFAULT_PART.light,
  };
}

/** Put a part in its slot. Only unlocked parts; the wish tag only with a wish written. Returns the new lantern or null. */
export function equip(save: SaveV2, l: LanternState, partId: string): LanternState | null {
  const p = PART.get(partId);
  if (!p || !save.unlockedParts.includes(partId)) return null;
  if (p.slot === "wish" && !save.wish) return null;
  return { ...l, [p.slot]: partId };
}

/** Empty a slot; frame and light go back to their defaults (a lantern always has a shape and a flame). */
export function clear(l: LanternState, slot: Slot): LanternState {
  if (slot === "frame" || slot === "light") return { ...l, [slot]: DEFAULT_PART[slot] };
  return { ...l, [slot]: null };
}

/** The hub table: edit a draft; commit writes it to the save, cancel leaves the save as it was. */
export function openTable(save: SaveV2) {
  let draft: LanternState = { ...save.lantern };
  const history: LanternState[] = [];
  return {
    get draft() { return draft; },
    equip(partId: string) { const next = equip(save, draft, partId); if (!next) return false; history.push(draft); draft = next; return true; },
    clear(slot: Slot) { history.push(draft); draft = clear(draft, slot); },
    undo() { const prev = history.pop(); if (prev) draft = prev; return !!prev; },
    commit() { save.lantern = { ...draft }; return save.lantern; },
    cancel() { draft = { ...save.lantern }; history.length = 0; },
  };
}

/** Release the lantern of this night onto the river. Once per night; keeps the last 7 on the river, all in the album. */
export function release(save: SaveV2, now: number): { ok: boolean; firstEver: boolean; cosmetic: string | null } {
  if (save.released.some((r) => r.night === save.night.index)) return { ok: false, firstEver: false, cosmetic: null };
  const firstEver = !save.album.some((a) => a.kind === "lantern");
  const entry = { ...save.lantern, night: save.night.index, wishText: save.lantern.wish ? save.wish : null, at: now };
  save.released = [...save.released, entry].slice(-RELEASED_MAX);
  save.album.push({ kind: "lantern", at: now, data: { ...entry } });
  let cosmetic: string | null = null;
  if (!save.unlockedCosmetics.includes(FIRST_RELEASE_COSMETIC)) { save.unlockedCosmetics.push(FIRST_RELEASE_COSMETIC); cosmetic = FIRST_RELEASE_COSMETIC; }
  return { ok: true, firstEver, cosmetic };
}

/** A short description for the HUD and the album. */
export function describe(l: LanternState, wishText: string | null): string {
  const n = (id: string | null) => (id ? PART.get(id)?.name ?? id : null);
  return [n(l.frame), n(l.offering), n(l.word), l.wish && wishText ? `“${wishText}”` : null, n(l.light)].filter(Boolean).join(" · ");
}
