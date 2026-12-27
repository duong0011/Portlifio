// The festival in the field (GDD v2). Ties the pure services (save, night, journal, lantern, activity host, ground,
// slice and phase 3–4 rules) to the scene and a small HUD. All 14 activities: A01 under the gate, A02 the fireflies,
// A03 darts, A04 ring toss, A06 lô tô, A07 a dish at the floating market, A08 bánh chưng (wrap, the pot, take it out),
// A09 the scholar's word, A10 a wish on the tree, A11 the lion drum, A12 the bench, A13 stargazing on the hill, A14 the
// release at midnight, A15 the flower market. The hub table with the lantern as a model; the lion parade by the clock;
// Vịt's hints; the night's moods and Mùng Một; a secret; settings and the 14/14 postcard in the journal.
// The field's look (stage.ts, or the grey block-out with ?blockout) is built by the caller; this adds what moves.
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Light } from "@babylonjs/core/Lights/light";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Geo, type Riverside } from "../world/riverside";
import type { Kit } from "../world/kit";
import type { Player } from "../world/player";
import type { Sky } from "../world/sky";
import { ACTIVITIES, ACTIVITY, COSMETIC_NAME, DEFAULT_PART, NIGHT, PART, PARTS, PHASES, EVENTS, type ActivityId, type Slot } from "./data.ts";
import { createStore, TOTAL, WISH_MAX, type LanternState, type SaveV2 } from "./save.ts";
import { createNight, formatClock } from "./night.ts";
import { createActivityHost } from "./activity.ts";
import { journalView } from "./journal.ts";
import { describe, equip, openTable, pips, release } from "./lantern.ts";
import { restKit } from "./kits.ts";
import { createGround } from "./ground.ts";
import { ANCHOR, AXIS, CANAL, HILL, HUB, PIER, POND, STAR_BENCH, atPier, zoneAt, type XZ } from "./layout.ts";
import { DISHES, MOOD_LIGHT, MOOD_TEXT, hangWish, hintFor, moodAt, taste, type Mood } from "./slice.ts";
import { buildLantern, disposeLanternMaterials } from "./lanternModel.ts";
import { openDarts } from "./darts.ts";
import { ICON } from "./icons.ts";
import { openDrum, openFlowers, openLoto, openPostcard, openRings, openWord, openWrap, type GameHooks, type GameResult } from "./games.ts";
import { openStargaze, type StarLook } from "./stargaze.ts";
import { splitDrum } from "./drumKit.ts";
import { CONTACT as DRUM_CONTACT, type DrumStick } from "../world/drummer";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { createMinimap } from "./minimap.ts";
import { mapSpots, type FairSpot } from "./mapSpots.ts";
import { LIXI_COSMETIC, SECRETS, drumBeat, fireflyCount, lionAt, secretCarpOk, type DanceJudge } from "./rules.ts";

/** The hub's lantern table (block-out position) and its top's height. */
const TABLE: XZ = [-6, -23];
const TABLE_TOP = 0.9;
/** Staying activities: how long, how near the anchor, what the prompt says. */
const STAY: Partial<Record<ActivityId, { stay: number; reach: number; verb: string }>> = {
  A01: { stay: 2, reach: 3.5, verb: "Stand under the gate" },
  A12: { stay: 5, reach: 3, verb: "Sit and watch the river" },
  A02: { stay: 6, reach: 5.4, verb: "Sit and watch the fireflies" },
};
/** Activities played in a dialog (games.ts, darts.ts) and how near their anchor the player must be. */
type GameAct = "A03" | "A04" | "A06" | "A09" | "A11" | "A13" | "A15";
const GAME_REACH: Record<GameAct, number> = { A03: 3.5, A04: 3.5, A06: 5, A09: 2.8, A11: 4.2, A13: 2.6, A15: 3.2 };
const GAME_VERB: Record<GameAct, string> = { A03: "Play darts", A04: "Play ring toss", A06: "Play bingo", A09: "Ask for calligraphy", A11: "Drum for the lion dance", A13: "Gaze at the stars", A15: "Choose a blossom branch" };
/** The footbridge's top (the secret's spot). */
const BRIDGE_TOP = { x: (CANAL.x0 + CANAL.x1) / 2, z: CANAL.bridgeZ };
const ZONE_NAME = { garden: "Spring Garden", market: "River Market", hub: "Village Square", games: "Fairground", river: "Riverside" } as const;
const SLOT_NAME: Record<Slot, string> = { frame: "Frame", offering: "Offering", word: "Message (word)", wish: "Message (wish)", light: "Light" };

// the HUD, the prompt, toasts, the countdown and the panel are styled by the game's UI kit (src/game/ui.css); here only
// what is the festival's own
const css = `
.fest-fade{position:fixed;inset:0;z-index:9;background:#fff3d6;opacity:0;pointer-events:none;transition:opacity .9s}
.fest-fade.on{opacity:.85}
/* A13 on the hill: the see-through star dialog has the screen to itself (the game's bars, the grass stats, Vịt and its
   bubble, toasts and prompts too) */
body.fest-sky .fest-hud,body.fest-sky .fest-act,body.fest-sky .fest-panel,body.fest-sky .fest-toast,body.fest-sky .walk-help,
body.fest-sky .talk-bubble,body.fest-sky .talk-prompt,body.fest-sky .hud-top,body.fest-sky .hud-bottom,body.fest-sky .field-ui,
body.fest-sky #duckie,body.fest-sky #bubble{visibility:hidden}
/* A11 at the drum: the strip along the bottom and the stage over it (the clock and the toasts stay at the top) */
body.fest-drumming .fest-hud,body.fest-drumming .fest-dock,body.fest-drumming .fest-act,body.fest-drumming .fest-panel,body.fest-drumming .walk-help,
body.fest-drumming .walk-stick,body.fest-drumming .look-hint,body.fest-drumming .talk-bubble,body.fest-drumming .talk-prompt,
body.fest-drumming .hud-bottom,body.fest-drumming .field-ui,body.fest-drumming .fest-map,body.fest-drumming #duckie,
body.fest-drumming #bubble{visibility:hidden}
`;

type Near = ActivityId | "table" | `dish:${string}` | null;

export interface FestivalOpts {
  say?: (text: string) => void;
  /** Activities whose booth is someone else's (the fair's darts and ring toss in the main game): their anchors here, and
   *  the booth's own prompt calls play(id), so the festival does not offer them itself. */
  booths?: Partial<Record<ActivityId, XZ>>;
  /** The field's kit models (world/kit.ts): the lion and the markers use them when they are there, boxes otherwise. */
  kit?: Kit;
  /** A13's first-person sky (stargaze.ts): the field's sky (sky.ts: its fireworks, moon and constellations), the pointer lock. */
  stargaze: { sky: Sky; look: StarLook };
  /** The minimap's field (minimap.ts): the dirt paths (stage.ts) and the fair's own game booths (game.js). */
  map?: { paths?: readonly (readonly [number, number, number, number, number])[]; fair?: () => FairSpot[] };
}

export function createFestival(scene: Scene, river: Riverside, player: Player, opts: FestivalOpts) {
  if (!opts.stargaze?.sky || !opts.stargaze.look) throw new Error("festival: opts.stargaze needs the field's sky and the pointer lock (A13)");
  const anchor = (id: ActivityId): XZ => opts.booths?.[id] ?? ANCHOR[id];
  /** A13's seat: the hill's stone bench (its top from the kit's model, else stage.ts's stand-in stone), facing the river
   *  and the sky over it. Measured on the skinned SitIdle pose (rig_v2): the trousers' lowest point is 0.438 m over the
   *  root, 2.2 cm under the rig's seatHeight, so the seat is given 2.5 cm higher than the stone to rest on it; the hips
   *  3 cm forward of the bench's middle, so the thighs (sloping down to the knees) dip only a little at its front edge. */
  const benchTop = opts.kit?.get("env_stone_bench")?.max.y ?? 0.32;
  const STAR_SEAT = { x: STAR_BENCH.c[0] + Math.sin(STAR_BENCH.yaw) * 0.03, z: STAR_BENCH.c[1] + Math.cos(STAR_BENCH.yaw) * 0.03, yaw: STAR_BENCH.yaw, y: STAR_BENCH.y + benchTop + 0.025 };
  // ------------------------------------------------------------ services
  let storage: Storage | null = null;
  try { storage = window.localStorage; } catch { /* blocked */ }
  const store = createStore(storage);
  const loaded = store.load();
  const save: SaveV2 = loaded.save;
  const night = createNight(save);
  /** Toast for the next result instead of the journal's own (A07 names the dish). */
  let quietResult = false;
  const host = createActivityHost(save, {
    onResult: (r, o) => {
      const def = ACTIVITY.get(r.activityId)!;
      if (!quietResult) toast(o.newlyDiscovered ? `Tết Journal: ${def.name} ✓ (${save.completedActivityIds.length}/${TOTAL})` : `${def.name}: already stamped`);
      else if (o.newlyDiscovered) toast(`Tết Journal: ${def.name} ✓ (${save.completedActivityIds.length}/${TOTAL})`);
      quietResult = false;
      for (const p of o.newParts) autoEquip(p);
      for (const p of o.newGold) toast(`Gold rim: ${PART.get(p)?.name ?? p}`);
      for (const c of o.newCosmetics) toast(`Gift: ${COSMETIC_NAME[c] ?? c.replace("cosmetic.", "")}`);
      refreshTableModel();
      refreshMarkers();
      persist();
    },
  });
  /** A new part goes onto the lantern when its slot is still empty (or default); the table changes it later. */
  function autoEquip(partId: string) {
    const p = PART.get(partId); if (!p) return;
    const now = save.lantern[p.slot];
    const next = (now === null || now === DEFAULT_PART[p.slot as "frame" | "light"]) ? equip(save, save.lantern, partId) : null;
    if (next) { save.lantern = next; toast(`New part: ${p.name}, added to your lantern`); }
    else toast(`New part: ${p.name} (add it at the lantern table)`);
  }
  const ground = createGround(river.bankZ);
  player.setGround(ground);
  // the pier's root: the bench, its kumquat and bin, and the fishing spot stand where the axis meets the pier; their
  // circles go so the deck can be reached (their meshes stay until the art pass)
  const bank0 = river.bankZ(AXIS.x);
  const cleared = river.obstacles.filter((o) => Math.abs(o.x - AXIS.x) <= PIER.half + 0.3 && o.z < bank0 + 6);   // the bench line is at lateral 5.45
  for (const o of cleared) river.obstacles.splice(river.obstacles.indexOf(o), 1);

  let warnedNoSave = false;
  const persist = () => { if (!store.write(save) && !warnedNoSave) { warnedNoSave = true; toast("Progress can't be saved (the browser blocks storage). You can still play."); } };
  const say = (text: string) => opts.say?.(text);

  // ------------------------------------------------------------ DOM
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement = document.body) => { const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e; };
  /** Text that changes only now and then, set per frame: the DOM is touched only when it does change. */
  const setText = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
  const button = (parent: HTMLElement, text: string, fn: () => void, cls = "") => { const b = el("button", cls, parent); b.type = "button"; b.textContent = text; b.onclick = fn; return b; };
  // the HUD (ui.css): the player's card at the top-left (the lantern as the portrait, the clock on its name plate, the
  // phase, the lantern's four parts as a bar) and a dock of icon buttons down the right edge
  const hud = el("div", "fest-hud");
  el("span", "portrait plaque", hud).innerHTML = ICON.lotus;
  const card = el("div", "card dialog-box", hud);
  const clock = el("b", "clock name-tab", card);
  const phaseEl = el("span", "phase", card);
  const lvEl = el("span", "lv", card);
  const pipsEl = el("span", "pips bar seg", card);
  const pipEls = ["Frame", "Offering", "Message", "Light"].map((t) => { const i = el("i", "", pipsEl); i.title = t; return i; });
  const dock = el("nav", "fest-dock"); dock.setAttribute("aria-label", "Tết Bên Sông");
  /** An icon button: the picture, its label plaque, a red count badge (hidden while 0). */
  const iconButton = (icon: string, text: string, fn: () => void) => {
    const b = button(dock, "", fn, "icon-btn");
    el("span", "ico", b).innerHTML = icon;
    const label = el("span", "label plaque", b); label.textContent = text;
    const badge = el("span", "badge", b); badge.hidden = true; badge.setAttribute("aria-hidden", "true");
    return Object.assign(b, { label, badge });
  };
  const journalBtn = iconButton(ICON.journal, "Tết Journal", () => (panelKind === "journal" ? closePanel() : showJournal()));
  const tableBtn = iconButton(ICON.lantern, "Build lantern", () => (panelKind === "table" ? closePanel() : showTable()));
  const skipBtn = iconButton(ICON.clock, "Skip to midnight", () => { if (night.skip()) { toast("It's 23:55. Head to the pier for midnight."); say(hintFor(save)); persist(); } });
  const nextBtn = iconButton(ICON.moon, "New night", () => { night.nextNight(); mung1 = false; drawReleased(); clearSkyLanterns(); persist(); toast(`Night ${save.night.index} begins: 21:00`); });
  const mungBtn = iconButton(ICON.envelope, "New Year's Day", () => goMung1());
  /** Stamps in the journal not yet looked at: the Tết Journal button's badge. */
  let seenStamps = save.completedActivityIds.length;
  const actBtn = el("button", "fest-act plaque"); actBtn.type = "button";
  const toasts = el("div", "fest-toast");
  const count = el("div", "fest-count");
  const panel = el("div", "fest-panel dialog-box framed");
  const fade = el("div", "fest-fade");

  function toast(text: string) {
    const d = el("div", "", toasts); d.textContent = text;   // text only: wishes are the player's own words
    setTimeout(() => d.remove(), 3400);
    while (toasts.children.length > 4) toasts.firstElementChild!.remove();
  }
  if (loaded.notice === "migrated") toast("Your old progress was moved to the new version.");
  if (loaded.notice === "corrupt") toast("Your old progress was damaged; starting over (a copy was kept).");
  if (loaded.notice === "newer") toast("Your progress is from a newer version; starting over here (a copy was kept).");

  // ------------------------------------------------------------ panels: the journal, the lantern table, the wish tree
  let panelKind: "journal" | "table" | "wish" | null = null;
  let table: ReturnType<typeof openTable> | null = null;
  let wishRun: string | null = null;
  function closePanel() {
    if (panelKind === "table") table?.cancel();
    if (panelKind === "wish" && wishRun) { host.exit(wishRun); wishRun = null; }
    table = null; panelKind = null; panel.classList.remove("on");
    refreshTableModel();
  }
  function showJournal() {
    if (panelKind && panelKind !== "journal") closePanel();
    panelKind = "journal"; panel.replaceChildren(); seenStamps = save.completedActivityIds.length;
    el("h4", "", panel).textContent = `Tết Journal · ${save.completedActivityIds.length}/${TOTAL}`;
    const ol = el("ol", "", panel);
    for (const a of journalView(save)) {
      const li = el("li", a.status === "planned" ? "planned" : "", ol);
      el("span", a.done ? "st done" : "st", li).textContent = a.done ? "✓" : "·";
      el("span", "", li).textContent = `${a.id} ${a.name}${a.status === "planned" ? " (coming soon)" : ""}${a.best !== null ? ` · ${a.best}` : ""}`;
    }
    if (save.foodTasted.length) el("div", "preview", panel).textContent = `Tasted: ${DISHES.filter((d) => save.foodTasted.includes(d.id)).map((d) => d.name).join(", ")}`;
    el("div", "preview", panel).textContent = `Secrets: ${save.secrets.length}/${SECRETS.length}${save.secrets.length ? ` · ${SECRETS.filter((x) => save.secrets.includes(x.id)).map((x) => x.name).join(", ")}` : ""}`;
    if (save.released.length) el("div", "preview", panel).textContent = `Lanterns released: ${save.released.length} (the river keeps the last 7)`;
    // settings (GDD v2: assist, the clock's three speeds, reduced motion)
    el("h5", "", panel).textContent = "Settings";
    const set = el("div", "set", panel);
    const check = (label: string, get: () => boolean, put: (v: boolean) => void) => {
      const l = el("label", "", set), c = el("input", "", l); c.type = "checkbox"; c.checked = get();
      c.onchange = () => { put(c.checked); persist(); };
      el("span", "", l).textContent = label;
    };
    check("Assist (more time, easier aiming)", () => save.settings.assist, (v) => (save.settings.assist = v));
    check("Reduce motion", () => save.settings.reducedMotion, (v) => (save.settings.reducedMotion = v));
    const speeds = el("div", "opts", el("div", "set", panel));
    el("span", "", speeds).textContent = "Clock:";
    for (const [k, name] of [["normal", "Normal"], ["slow", "Slow ×0.5"], ["stop", "Stopped"]] as const)
      button(speeds, name, () => { save.settings.clockSpeed = k; persist(); showJournal(); }, save.settings.clockSpeed === k ? "on" : "");
    const row = el("div", "row", panel);
    if (save.unlockedCosmetics.includes("cosmetic.postcard")) button(row, "Postcard", () => { closePanel(); showPostcard(); });
    button(row, "Close", closePanel);
    panel.classList.add("on");
  }
  function showPostcard() {
    if (game) return;
    const l = save.released[save.released.length - 1] ?? save.lantern;
    game = openPostcard({ onFinish: () => {}, onClose: () => { game = null; } },
      { lantern: l, wish: save.released.length ? save.released[save.released.length - 1].wishText : save.wish, night: save.night.index, gold: save.goldParts, stamps: save.completedActivityIds.length });
  }
  function showTable() {
    if (panelKind && panelKind !== "table") closePanel();
    panelKind = "table"; table ??= openTable(save);
    const t = table;
    panel.replaceChildren();
    el("h4", "", panel).textContent = "Lantern Table";
    for (const slot of ["frame", "offering", "word", "wish", "light"] as Slot[]) {
      const box = el("div", "slot", panel);
      el("span", "", box).textContent = SLOT_NAME[slot];
      const opts = el("div", "opts", box);
      if (slot !== "frame" && slot !== "light") button(opts, "Empty", () => { t.clear(slot); showTable(); }, t.draft[slot] === null ? "on" : "");
      for (const p of PARTS.filter((q) => q.slot === slot)) {
        const b = button(opts, p.name + (save.goldParts.includes(p.id) ? " ✦" : ""), () => { t.equip(p.id); showTable(); }, t.draft[slot] === p.id ? "on" : "");
        b.disabled = !save.unlockedParts.includes(p.id) || (slot === "wish" && !save.wish);
        if (b.disabled) b.title = slot === "wish" && save.unlockedParts.includes(p.id) ? "Write a wish at the Wishing Tree first" : "You don't have this part yet";
      }
    }
    el("div", "preview", panel).textContent = describe(t.draft, save.wish);
    const row = el("div", "row", panel);
    button(row, "Undo", () => { t.undo(); showTable(); });
    button(row, "Cancel", closePanel);
    button(row, "Done", () => { t.commit(); table = null; panelKind = null; panel.classList.remove("on"); refreshTableModel(); persist(); toast(`Lantern: ${describe(save.lantern, save.wish)}`); });
    panel.classList.add("on");
    refreshTableModel(t.draft);
  }
  /** A10: write a wish (plain text, at most 120 characters), hang it on the tree; the wish tag goes on the lantern. */
  function showWish() {
    if (panelKind) closePanel();
    const runId = host.begin("A10"); if (!runId) return;
    host.play(runId); wishRun = runId;
    panelKind = "wish"; panel.replaceChildren();
    el("h4", "", panel).textContent = "Wishing Tree";
    el("div", "count", panel).textContent = "Write a wish. It will sail out on your lantern at midnight.";
    const ta = el("textarea", "", panel); ta.maxLength = WISH_MAX; ta.value = save.wish ?? ""; ta.placeholder = "Good health for the family, a peaceful new year…";
    const counter = el("div", "count", panel);
    const row = el("div", "row", panel);
    button(row, "Cancel", closePanel);
    const hang = button(row, "Hang the tag", () => {
      const w = hangWish(save, ta.value); if (!w || !wishRun) return;
      const id = wishRun; wishRun = null;
      host.finish(id, { outcome: "complete", completed: true });
      host.exit(id);
      if (save.unlockedParts.includes("wish.tag") && save.lantern.wish === null) { save.lantern = { ...save.lantern, wish: "wish.tag" }; }
      panelKind = null; panel.classList.remove("on"); refreshTableModel(); persist();
      toast(`Hung: “${w}”`);
    });
    const upd = () => { counter.textContent = `${[...ta.value].length}/${WISH_MAX}`; hang.disabled = !ta.value.trim(); };
    ta.addEventListener("input", upd); upd();
    panel.classList.add("on");
    setTimeout(() => ta.focus(), 0);
  }

  // ------------------------------------------------------------ 3D: the lantern on the table, the ones on the river, sky lanterns
  const root = new TransformNode("festival", scene);
  let tableModel: TransformNode | null = null, tableKey = "";
  function refreshTableModel(l: LanternState = save.lantern) {
    const key = JSON.stringify(l) + save.goldParts.join();
    if (key === tableKey && tableModel) return;
    tableKey = key; tableModel?.dispose(false, false);
    tableModel = buildLantern(scene, l, { gold: save.goldParts, kit: opts.kit });
    tableModel.parent = root; tableModel.position.set(TABLE[0], TABLE_TOP, TABLE[1]); tableModel.scaling.setAll(1.4);
  }
  refreshTableModel();
  let floating: { node: TransformNode; x0: number; z: number; phase: number; born: number }[] = [];
  // (in two rows close to the pier's head, drifting a little: the boats pass beyond them, world/boats.ts)
  function drawReleased(fresh = false) {
    for (const f of floating) f.node.dispose(false, false);
    floating = save.released.map((r, i, all) => {
      const node = buildLantern(scene, r, { gold: save.goldParts, kit: opts.kit }); node.parent = root; node.scaling.setAll(1.8);   // readable from the camera
      const age = all.length - 1 - i;
      return { node, x0: AXIS.x + (age % 2 ? -1 : 1) * age * 1.4, z: bank0 - PIER.length - 1.4 - (age % 2) * 1.1, phase: i * 1.7, born: fresh && age === 0 ? performance.now() / 1000 : -1e9 };
    });
  }
  drawReleased();
  // sky lanterns at the new year: small warm lights rising from the far bank
  const skyMat = new StandardMaterial("fest_sky", scene); skyMat.disableLighting = true; skyMat.emissiveColor = Color3.FromHexString("#ffb347");
  let sky: { m: AbstractMesh; x: number; z: number; v: number; t0: number }[] = [];
  // (the kit's sky lantern, its colours painted in and unlit: one source mesh out of sight, an instance per lantern)
  const skyModel = opts.kit?.get("env_sky_lantern");
  const skyKitMat = new StandardMaterial("fest_sky_kit", scene); skyKitMat.disableLighting = true; skyKitMat.emissiveColor = Color3.White();
  let skySource: Mesh | null = null;
  const skyLantern = (): AbstractMesh => {
    if (!skyModel) { const m = CreateSphere("fest_sky_l", { diameterX: 0.45, diameterY: 0.6, diameterZ: 0.45, segments: 4 }, scene); m.material = skyMat; return m; }
    if (!skySource) {
      const g = new Geo(); for (const q of skyModel.parts) g.add(q, Matrix.Identity());
      skySource = g.mesh("fest_sky_src", scene, skyKitMat); skySource.parent = root; skySource.position.y = -50; skySource.isPickable = false;
    }
    const m = skySource.createInstance("fest_sky_l"); m.scaling.setAll(1.8); return m;   // 0.6 m is a speck at 50 m
  };
  function launchSkyLanterns() {
    clearSkyLanterns();
    const t0 = performance.now() / 1000;
    for (let i = 0, n = save.settings.reducedMotion ? 12 : 36; i < n; i++) {
      const m = skyLantern(); m.parent = root; m.isPickable = false;
      sky.push({ m, x: -40 + Math.random() * 80, z: bank0 - 18 - Math.random() * 25, v: 0.6 + Math.random() * 0.7, t0: t0 + Math.random() * 6 });
    }
  }
  function clearSkyLanterns() { for (const s of sky) s.m.dispose(); sky = []; }
  if (save.night.midnightDone) launchSkyLanterns();

  // ------------------------------------------------------------ the night's mood: the scene's lights dim in the quiet hour
  const lights = scene.lights.map((l: Light) => ({ l, base: l.intensity }));
  let mood: Mood = moodAt(save.night.clockMin, save.night.midnightDone), moodK = MOOD_LIGHT[mood];
  /** Mùng Một: the morning after the release (brighter light, Vịt's red envelope once). */
  let mung1 = false;
  function goMung1() {
    if (!save.night.midnightDone || mung1) return;
    fade.classList.add("on");
    setTimeout(() => {
      mung1 = true; clearSkyLanterns(); fade.classList.remove("on");
      toast("New Year's morning. Happy New Year!");
      if (!save.unlockedCosmetics.includes(LIXI_COSMETIC)) { save.unlockedCosmetics.push(LIXI_COSMETIC); toast("Duckie gave you a red envelope of lucky money"); }
      say("It's New Year's Day! Duckie wishes you peace and good health. Press “New night” when you want to make another lantern.");
      persist();
    }, 900);
  }

  // ------------------------------------------------------------ what moves: the lion, the fireflies, the markers, the pot, the carp
  const fx = (hex: string, lit = 0.35) => { const m = new StandardMaterial("fest_fx_" + hex, scene); m.diffuseColor = Color3.FromHexString(hex); m.emissiveColor = Color3.FromHexString(hex).scale(lit); return m; };
  const mats = { red: fx("#c0392b", 0.45), gold: fx("#f2c14e", 0.6), white: fx("#f4ead2", 0.5), dark: fx("#2a1a14", 0.1), pants: fx("#1f2d5a", 0.25) };
  const glowMat = new StandardMaterial("fest_glow", scene); glowMat.disableLighting = true; glowMat.emissiveColor = Color3.FromHexString("#ffd86b");
  const fireflyMat = new StandardMaterial("fest_firefly", scene); fireflyMat.disableLighting = true; fireflyMat.emissiveColor = Color3.FromHexString("#c8ff7a");
  const part = (m: Mesh, mat: StandardMaterial, parent: TransformNode) => { m.material = mat; m.parent = parent; m.isPickable = false; return m; };
  // kit models (vertex colours; origin on the floor, front +z): a model as up to two meshes under parent, moved by `at`
  const kitMat = new StandardMaterial("fest_kit", scene); kitMat.diffuseColor = Color3.White(); kitMat.specularColor = Color3.Black(); kitMat.emissiveColor = new Color3(0.15, 0.16, 0.2);
  const kitGlowMat = new StandardMaterial("fest_kit_glow", scene); kitGlowMat.disableLighting = true; kitGlowMat.emissiveColor = Color3.White();
  const kitMesh = (name: string, parent: TransformNode, at = Vector3.Zero(), bodyMat = kitMat) => {
    const model = opts.kit?.get(name);
    if (!model) return false;
    const m = Matrix.Translation(at.x, at.y, at.z);
    for (const glow of [false, true]) {
      const g = new Geo();
      for (const q of model.parts) if (q.glow === glow) g.add(q, m);
      if (!g.i.length) continue;
      const mesh = g.mesh(`fest_${name}${glow ? "_glow" : ""}`, scene, glow ? kitGlowMat : bodyMat);
      mesh.parent = parent; mesh.alwaysSelectAsActiveMesh = false; mesh.refreshBoundingInfo();
    }
    return true;
  };
  // the lion: the kit's dance body, head and the two dancers' legs; else boxes (a body under a cloth, a big head with
  // eyes and a gold brow, a tail). The head nods about its neck; each leg swings about its hip.
  const lion = new TransformNode("fest_lion", scene); lion.parent = root;
  const kitBody = kitMesh("env_lion_dance_body", lion);
  let tail: Mesh | null = null;
  if (!kitBody) {
    part(CreateBox("fest_lion_body", { width: 0.8, height: 0.75, depth: 2.0 }, scene), mats.red, lion).position.set(0, 1.05, -0.3);
    tail = part(CreateBox("fest_lion_tail", { width: 0.5, height: 0.2, depth: 0.5 }, scene), mats.gold, lion); tail.position.set(0, 1.2, -1.35);
  }
  const lionHead = new TransformNode("fest_lion_headpivot", scene); lionHead.parent = lion;
  if (kitBody) lionHead.position.set(0, 1.25, 0.95); else lionHead.position.set(0, 1.25, 0.85);
  if (!kitMesh("env_lion_head", lionHead, new Vector3(0, -0.4, 0.3))) {   // the head model's neck at (0, 0.40, -0.30)
    part(CreateBox("fest_lion_head", { width: 1.0, height: 0.85, depth: 0.75 }, scene), mats.red, lionHead);
    part(CreateBox("fest_lion_brow", { width: 1.1, height: 0.18, depth: 0.2 }, scene), mats.gold, lionHead).position.set(0, 0.42, 0.3);
    part(CreateBox("fest_lion_mouth", { width: 0.7, height: 0.12, depth: 0.1 }, scene), mats.white, lionHead).position.set(0, -0.25, 0.4);
    for (const sx of [-1, 1]) {
      part(CreateSphere("fest_lion_eye", { diameter: 0.24, segments: 6 }, scene), mats.white, lionHead).position.set(sx * 0.25, 0.12, 0.36);
      part(CreateSphere("fest_lion_pupil", { diameter: 0.11, segments: 4 }, scene), mats.dark, lionHead).position.set(sx * 0.25, 0.12, 0.47);
      part(CreateSphere("fest_lion_ear", { diameter: 0.25, segments: 4 }, scene), mats.gold, lionHead).position.set(sx * 0.5, 0.42, 0);
    }
    part(CreateCylinder("fest_lion_horn", { diameterTop: 0, diameterBottom: 0.16, height: 0.3, tessellation: 6 }, scene), mats.gold, lionHead).position.set(0, 0.62, 0.1);
  }
  const legs = [[-0.2, 0.55], [0.2, 0.55], [-0.2, -1.0], [0.2, -1.0]].map(([x, z]) => {
    const hip = new TransformNode("fest_lion_hip", scene); hip.parent = lion; hip.position.set(x, 0.75, z);
    if (!kitMesh("env_lion_dancer_leg", hip, new Vector3(0, -0.75, 0))) part(CreateCylinder("fest_lion_leg", { diameter: 0.18, height: 0.75, tessellation: 6 }, scene), mats.pants, hip).position.y = -0.375;
    return hip;
  });
  // the lion dance: lit like the kit's props but kept out of the glow layer (its white fur, blurred into a halo over
  // the night, read as see-through)
  const glowLayer = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: AbstractMesh): void } | undefined;
  for (const m of lion.getChildMeshes()) if (m.material === kitMat) glowLayer?.addExcludedMesh(m);
  // A11 played on the field (games.ts openDrum: a strip over the live scene). The drum is the kit's, built here apart
  // from the yard (stage.ts leaves it out): its body, and its two sticks as meshes of their own (drumKit.ts), lying
  // crossed on the skin until the player takes them up (world/drummer.ts) and back there after. The player plays from
  // behind it facing out over it (+z, the yard's open side), the lion beside it turned three-quarters to the camera,
  // which frames the two from the front at three-quarters (player.frame), swaying slowly. On each strike the skin
  // flashes and sends a ring out, the drum squashes a little; a Perfect throws gold sparks off it and punches the view.
  // The lion dips on the beat, leaps and shakes its head on a Perfect or Great, hops on a Cool, droops on a Bad or Miss.
  const [drumX, drumZ] = ANCHOR.A11;
  const drumModel = opts.kit?.get("env_lion_drum"), drumParts = drumModel ? splitDrum(drumModel) : null;
  const drumNode = new TransformNode("fest_drum", scene); drumNode.parent = root; drumNode.position.set(drumX, 0, drumZ);
  const skinY = drumParts?.skinY ?? 1.425;   // the stand-in drum's cream top (stage.ts) otherwise
  const drumSticks: DrumStick[] = [];
  if (drumParts) {
    const g = new Geo(); g.add(drumParts.body, Matrix.Identity());
    const body = g.mesh("fest_drum_body", scene, kitMat); body.parent = drumNode; body.isPickable = false; body.refreshBoundingInfo();
    for (const [i, st] of drumParts.sticks.entries()) {
      const gs = new Geo(); gs.add(st.part, Matrix.Identity());
      const m = gs.mesh(`fest_drum_stick${i}`, scene, kitMat); m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
      m.rotationQuaternion = st.rot.clone(); m.position.set(drumX + st.grip.x, st.grip.y, drumZ + st.grip.z);
      drumSticks.push({ mesh: m, pos: m.position.clone(), rot: st.rot.clone(), len: st.len, mid: st.mid });
    }
  } else {
    // the stand-in drum: two plain sticks laid crossed on its top
    const stickMat = fx("#8a5a2b", 0.3);
    for (const [i, a] of [0.5, -0.4].entries()) {
      const m = CreateCylinder(`fest_drum_stick${i}`, { height: 0.42, diameterTop: 0.05, diameterBottom: 0.03, tessellation: 8 }, scene);
      m.bakeTransformIntoVertices(Matrix.Translation(0, 0.21, 0)); m.material = stickMat; m.isPickable = false;
      const rot = Quaternion.FromEulerAngles(0, a, -Math.PI / 2);
      const axis = Vector3.TransformNormal(Vector3.Up(), Matrix.FromQuaternionToRef(rot, new Matrix()));
      m.rotationQuaternion = rot.clone(); m.position.set(drumX - axis.x * 0.21, skinY + 0.03, drumZ - axis.z * 0.21);
      drumSticks.push({ mesh: m, pos: m.position.clone(), rot, len: 0.42, mid: 0.21 });
    }
  }
  // lit like the yard's merged kit props, so out of the glow as they are (stage.ts); only the strike's flash glows
  for (const m of [...drumNode.getChildMeshes(), ...drumSticks.map((st) => st.mesh)]) glowLayer?.addExcludedMesh(m);
  const DRUM_STAGE = { play: 0.95, pick: 0.6, lion: [drumX + 2.5, drumZ - 0.5] as XZ, lionYaw: -0.95, alpha: Math.PI / 2 + 0.5, beta: 1.2, sway: 0.1 };
  const flashMat = new StandardMaterial("fest_drum_flash", scene); flashMat.disableLighting = true; flashMat.emissiveColor = Color3.FromHexString("#ffe39a"); flashMat.alpha = 0;
  const flash = CreateCylinder("fest_drum_flash", { diameter: 0.98, height: 0.004, tessellation: 40 }, scene);
  flash.material = flashMat; flash.parent = drumNode; flash.isPickable = false; flash.position.y = skinY + 0.003; flash.setEnabled(false);
  const ringMat = new StandardMaterial("fest_drum_ring", scene); ringMat.disableLighting = true; ringMat.emissiveColor = Color3.FromHexString("#ffd23f"); ringMat.alpha = 0;
  const ring = CreateTorus("fest_drum_ring", { diameter: 1, thickness: 0.014, tessellation: 48 }, scene);
  ring.material = ringMat; ring.parent = drumNode; ring.isPickable = false; ring.position.y = skinY + 0.006; ring.setEnabled(false);
  const SPARKS = 14, sparkBuf = new Float32Array(SPARKS * 16);
  const sparks = CreateBox("fest_drum_sparks", { size: 0.035 }, scene); sparks.material = glowMat; sparks.isPickable = false; sparks.alwaysSelectAsActiveMesh = true;
  sparks.thinInstanceSetBuffer("matrix", sparkBuf, 16, false); sparks.setEnabled(false);
  const sparkSeed = Array.from({ length: SPARKS }, (_, i) => ({ a: (i / SPARKS) * Math.PI * 2 + (i % 3) * 0.4, v: 1.6 + (i * 0.37) % 1.1, out: 0.6 + (i * 0.29) % 0.7, spin: i * 1.7 }));
  /** The game on: the song's beat phase (beat n at base + n * len), the strikes, the lion's reactions to judgements */
  let drumStage: { base: number | null; len: number; hit: number; hitJ: DanceJudge | null; spark: number; recs: { t: number; j: DanceJudge; end: number }[] } | null = null;
  function beginDrumStage(cover: () => number, onReady: () => void) {
    document.body.classList.add("fest-drumming");
    drumStage = { base: null, len: drumBeat(), hit: -9, hitJ: null, spark: -9, recs: [] };
    const fy = player.floorAt(drumX, drumZ), [lx, lz] = DRUM_STAGE.lion, px = drumX, pz = drumZ - DRUM_STAGE.play;
    player.drumAt({ center: new Vector3(drumX, skinY, drumZ), rim: drumParts ? 0.5 : 0.6, yaw: 0, play: DRUM_STAGE.play, pick: DRUM_STAGE.pick, sticks: drumSticks }, onReady);
    flash.setEnabled(true); ring.setEnabled(true);
    // what the shot keeps in view: the player (sticks up), the drum, the lion with room for its leap
    const pts: Vector3[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, 2.1]) pts.push(new Vector3(px + sx * 0.45, fy + y, pz + sz * 0.45));
    for (const sx of [-1, 1]) for (const y of [0, 1]) pts.push(new Vector3(drumX + sx * 0.6, fy + y, drumZ + 0.6));
    const hx = Math.sin(DRUM_STAGE.lionYaw), hz = Math.cos(DRUM_STAGE.lionYaw);
    for (const a of [-1.2, 1.55]) for (const b of [-0.55, 0.55]) for (const y of [0, 2.35]) pts.push(new Vector3(lx + hx * a + hz * b, fy + y, lz + hz * a - hx * b));
    player.frame({ pts, alpha: DRUM_STAGE.alpha, beta: DRUM_STAGE.beta, sway: DRUM_STAGE.sway, cover });
  }
  /** The game is closed: the sticks laid back on the skin, then the camera goes home and the lion back to its round. */
  function endDrumStage() {
    document.body.classList.remove("fest-drumming");
    player.drumOff(() => {
      player.frame(null);
      drumStage = null;
      flash.setEnabled(false); ring.setEnabled(false); sparks.setEnabled(false); drumNode.scaling.setAll(1);
    });
  }
  /** The drum's answer to a strike, from the moment the stick meets the skin (30 ms after the press). */
  function drumTick(t: number) {
    if (!drumStage) return;
    const c = t - drumStage.hit - DRUM_CONTACT;
    const k = c < 0 ? 0 : c < 0.05 ? Math.sin((Math.PI / 2) * (c / 0.05)) : Math.exp(-(c - 0.05) / 0.09);
    drumNode.scaling.set(1 + 0.012 * k, 1 - 0.02 * k, 1 + 0.012 * k);   // the skin gives ~2 cm, as far as the stick goes in
    flashMat.alpha = 0.55 * (c < 0 ? 0 : Math.max(0, 1 - c / 0.25));
    const r = c < 0 ? 1 : Math.min(1, c / 0.4), big = drumStage.hitJ === "perfect" || drumStage.hitJ === "great";
    ring.scaling.setAll(0.12 + 0.88 * (1 - (1 - r) * (1 - r)));
    ringMat.alpha = c < 0 || r >= 1 ? 0 : (big ? 0.95 : 0.7) * (1 - r);
    // a Perfect's sparks: off the skin, up and out, falling, spinning, shrinking
    const sp = t - drumStage.spark;
    sparks.setEnabled(sp >= 0 && sp < 0.7);
    if (sp >= 0 && sp < 0.7) {
      sparkSeed.forEach((q, i) => {
        const x = drumX + Math.cos(q.a) * (0.15 + q.out * sp), z = drumZ + Math.sin(q.a) * (0.15 + q.out * sp), y = skinY + 0.02 + q.v * sp - 4.9 * sp * sp;
        const sc = Math.max(0, 1 - sp / 0.7);
        Matrix.ComposeToRef(new Vector3(sc, sc, sc), Quaternion.FromEulerAngles(q.spin + sp * 9, q.spin, sp * 7), new Vector3(x, y, z), mtx);
        mtx.copyToArray(sparkBuf, i * 16);
      });
      sparks.thinInstanceBufferUpdated("matrix");
    }
  }
  // ---------------------------------------------------------------- the lion's moves
  // By the drum it dances a loop on the song's beat phase (a bob, a sway, its legs stepping: smooth periodic curves) and
  // answers each judgement with an offset eased in and out over the loop: a leap with a head shake (Perfect / Great), a
  // hop (Cool), a droop (Bad / Miss). A new judgement eases the last one out, and the leaps take the higher of the two,
  // so nothing restarts from the ground; height, pitch, yaw and the head's angles then go through critically damped
  // springs, and a leap lands with a little squash and settle. It walks over to the drum when the game starts (from
  // a few metres off when its round has it far away) and off again when it ends.
  type LionPose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; hx: number; hy: number; hz: number; legs: number[]; sq: number };
  const spring = () => ({ x: 0, v: 0 });
  /** A critically damped spring toward `to` (exact for any dt). */
  const springTo = (sp: { x: number; v: number }, to: number, w: number, dt: number) => {
    const y = sp.x - to, c = sp.v + w * y, e = Math.exp(-w * dt);
    sp.x = to + (y + c * dt) * e; sp.v = (sp.v - w * c * dt) * e;
    return sp.x;
  };
  const lionSp = { y: spring(), rx: spring(), ry: spring(), hx: spring(), hy: spring(), hz: spring() };
  let lionMode: "route" | "drum" = "route";
  let lionGo: { t0: number; dur: number; from: LionPose; via: XZ | null; toDrum: boolean } | null = null;
  const lionNow = (): LionPose => ({ x: lion.position.x, y: lion.position.y, z: lion.position.z, rx: lion.rotation.x, ry: lion.rotation.y, rz: lion.rotation.z,
    hx: lionHead.rotation.x, hy: lionHead.rotation.y, hz: lionHead.rotation.z, legs: legs.map((l) => l.rotation.x), sq: lion.scaling.y });
  const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const bumpU = (u: number) => u <= 0 || u >= 1 ? 0 : (1 - Math.cos(2 * Math.PI * u)) / 2;
  const sm01 = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
  /** Its round's pose by the clock (no drum). */
  function lionRoute(t: number, amp: number): LionPose {
    const L = lionAt(save.night.clockMin);
    const hop = L.mode === "perform" ? Math.abs(Math.sin(t * 5.4)) * 0.35 * amp : L.mode === "parade" ? Math.abs(Math.sin(t * 7)) * 0.08 * amp : 0;
    return { x: L.x, y: hop + (L.mode === "rest" ? -0.25 : 0), z: L.z, rx: 0, ry: L.heading + (L.mode === "perform" ? Math.sin(t * 1.3) * 0.6 * amp : 0), rz: 0,
      hx: L.mode === "rest" ? 0.25 : Math.sin(t * (L.mode === "perform" ? 6 : 2)) * 0.18 * amp, hy: Math.sin(t * 1.7) * 0.3 * amp, hz: 0,
      legs: legs.map((_, i) => L.mode === "parade" || L.mode === "perform" ? Math.sin(t * 9 + (i % 2) * Math.PI) * 0.5 * amp : 0), sq: L.mode === "rest" ? -1 : 1 };
  }
  /** Its dance by the drum (springs applied by the caller): the beat's loop plus the judgements' offsets. */
  function lionDance(t: number, amp: number, ds: NonNullable<typeof drumStage>) {
    const [lx, lz] = DRUM_STAGE.lion, f = ds.base === null ? 0 : Math.max(0, (t - ds.base) / ds.len), fr = f % 1;
    const bobK = 0.5 + 0.5 * Math.cos(2 * Math.PI * (fr - 0.15));
    let lift = 0, pitch = 0, yawW = 0, headX = -0.12 * bobK * amp, droop = 0, shakeY = 0, shakeZ = 0, tuck = 0, squash = 0;
    for (const r of ds.recs) {
      const s = t - r.t, out = r.end === Infinity ? 1 : 1 - sm01((t - r.end) / 0.15);
      const big = r.j === "perfect" || r.j === "great";
      if (big || r.j === "cool") {
        const dur = big ? 0.8 : 0.5, u = s / dur, H = (big ? 0.45 : 0.18) * amp;
        lift = Math.max(lift, u < 1 ? H * Math.sin(Math.PI * u) ** 2 : 0);   // up and down with no jolt at either end
        pitch = Math.min(pitch, -(big ? 0.22 : 0.1) * amp * bumpU(u));
        tuck = Math.max(tuck, bumpU(u));
        if (big) yawW += 0.25 * amp * Math.sin(2 * Math.PI * Math.min(1, u)) * bumpU(u) * out;
        squash += (big ? 0.08 : 0.05) * bumpU((s - dur + 0.06) / 0.34);   // the landing: a little squash, then settle
        if (big) { const env = sm01(s / 0.08) * (1 - sm01((s - 0.35) / 0.5)) * out; shakeY += Math.sin(s * 18) * 0.35 * env * amp; shakeZ += Math.sin(s * 18 + 1) * 0.12 * env * amp; }
      } else if (r.j === "bad" || r.j === "miss") {
        droop += sm01(s / 0.18) * (1 - sm01((s - 0.5) / 0.6)) * out;
      }
    }
    return {
      x: lx, z: lz, y: player.floorAt(lx, lz) + lift - (0.07 * bobK + 0.2 * droop) * amp,
      rx: pitch + 0.08 * droop * amp, ry: DRUM_STAGE.lionYaw + Math.sin((Math.PI * f) / 2) * 0.16 * amp + yawW,
      hx: headX + 0.5 * droop, hy: Math.sin(t * 2.4) * 0.12 * amp, shakeY, shakeZ, squash,
      legs: legs.map((_, i) => (1 - tuck) * Math.sin(Math.PI * f + (i % 2) * Math.PI) * 0.3 * amp + tuck * (i < 2 ? -0.6 : 0.5) * amp),
    };
  }
  function lionTick(t: number, dt: number, amp: number) {
    const want = drumStage ? "drum" : "route";
    if (want !== lionMode) {
      // off to the drum or back: from where it is now (or, its round far away, from a few metres off the drum)
      const from = lionNow(), [lx, lz] = DRUM_STAGE.lion;
      const far = Math.hypot(from.x - lx, from.z - lz) > 8, via: XZ = [lx + 3.2, lz + 2.4];
      // (at a lion's walk: about 1.6 m/s at the most along the eased path)
      const S: XZ = want === "drum" && far ? via : [from.x, from.z];
      const E: XZ = want === "drum" ? [lx, lz] : far ? via : (() => { const R = lionRoute(t, amp); return [R.x, R.z] as XZ; })();
      const dist = Math.hypot(E[0] - S[0], E[1] - S[1]);
      lionGo = { t0: t, dur: Math.max(1.2, (1.5 * dist) / 1.6), from, via: far ? via : null, toDrum: want === "drum" };
      if (want === "drum") { lionSp.y.x = far ? player.floorAt(...via) : from.y; lionSp.ry.x = from.ry; lionSp.rx.x = from.rx; lionSp.hx.x = from.hx; lionSp.hy.x = from.hy; lionSp.hz.x = from.hz; for (const k of Object.values(lionSp)) k.v = 0; }
      lionMode = want;
    }
    let P: LionPose;
    if (drumStage) {
      const D = lionDance(t, amp, drumStage);
      const y = springTo(lionSp.y, D.y, 16, dt), rx = springTo(lionSp.rx, D.rx, 16, dt), ry = lionSp.ry.x + wrapA(springTo(lionSp.ry, lionSp.ry.x + wrapA(D.ry - lionSp.ry.x), 14, dt) - lionSp.ry.x);
      P = { x: D.x, y, z: D.z, rx, ry, rz: 0,
        hx: springTo(lionSp.hx, D.hx, 20, dt), hy: springTo(lionSp.hy, D.hy, 20, dt) + D.shakeY, hz: springTo(lionSp.hz, 0, 20, dt) + D.shakeZ,
        legs: D.legs, sq: 1 - D.squash };
    } else P = lionRoute(t, amp);
    // the walk over (to the drum, or away from it): eased along the ground, facing the way it goes, legs stepping
    if (lionGo) {
      const u = (t - lionGo.t0) / lionGo.dur;
      if (u >= 1) lionGo = null;
      else {
        const A = lionGo.toDrum ? (lionGo.via ? { ...lionGo.from, x: lionGo.via[0], z: lionGo.via[1], y: player.floorAt(...lionGo.via) } : lionGo.from) : lionGo.from;
        const Bx = lionGo.toDrum || !lionGo.via ? P.x : lionGo.via[0], Bz = lionGo.toDrum || !lionGo.via ? P.z : lionGo.via[1];
        const k = sm01(u), walkYaw = Math.atan2(Bx - A.x, Bz - A.z), wk = sm01(u / 0.15) * (1 - sm01((u - 0.8) / 0.2));
        const endYaw = lionGo.toDrum || !lionGo.via ? P.ry : walkYaw;
        // turning: into the way it goes over its first 0.7 s, to the way it ends facing over its last 0.7 s
        const el = t - lionGo.t0, yaw0 = A.ry + wrapA(walkYaw - A.ry) * sm01(el / 0.7);
        const ry = yaw0 + wrapA(endYaw - yaw0) * sm01((el - (lionGo.dur - 0.7)) / 0.7);
        const by = lionGo.toDrum || !lionGo.via ? P.y : player.floorAt(Bx, Bz);
        P = { ...P, x: A.x + (Bx - A.x) * k, z: A.z + (Bz - A.z) * k, y: A.y + (by - A.y) * k + Math.abs(Math.sin(t * 7)) * 0.06 * wk * amp, ry,
          rx: A.rx + (P.rx - A.rx) * k, hx: A.hx + (P.hx - A.hx) * k, hy: A.hy + (P.hy - A.hy) * k, hz: A.hz + (P.hz - A.hz) * k,
          legs: P.legs.map((l, i) => (A.legs[i] + (l - A.legs[i]) * k) * (1 - wk) + Math.sin(t * 9 + (i % 2) * Math.PI) * 0.5 * amp * wk), sq: 1 };
        if (!lionGo.toDrum && lionGo.via) { P.legs = legs.map((_, i) => Math.sin(t * 9 + (i % 2) * Math.PI) * 0.5 * amp * wk); }
      }
    }
    lion.position.set(P.x, P.y, P.z);
    lion.rotation.set(P.rx, P.ry, P.rz);
    const sq = P.sq < 0 ? 1 : P.sq;
    lion.scaling.set(1 + (1 - sq) * 0.5, sq, 1 + (1 - sq) * 0.5);
    lionHead.rotation.set(P.hx, P.hy, P.hz);
    if (tail) tail.rotation.y = Math.sin(t * (drumStage ? 6 : 4)) * 0.5 * amp;
    const rest = !drumStage && !lionGo && P.sq === -1;
    legs.forEach((l, i) => { l.rotation.x = P.legs[i]; l.setEnabled(!rest); });
  }
  // fireflies over the pond: one sphere, thin instances
  const fly = CreateSphere("fest_firefly", { diameter: 0.07, segments: 2 }, scene); fly.material = fireflyMat; fly.parent = root; fly.isPickable = false; fly.alwaysSelectAsActiveMesh = true;   // thin instances: not culled by the base sphere's bounds
  const FLY_MAX = 60, flyBuf = new Float32Array(FLY_MAX * 16), flySeed = Array.from({ length: FLY_MAX }, (_, i) => ({ a: i * 2.4, r: 1 + (i * 0.37) % 3.2, h: 0.4 + (i * 0.53) % 1.6, s: 0.4 + (i * 0.13) % 0.5 }));
  fly.thinInstanceSetBuffer("matrix", flyBuf, 16, false);
  // markers over the activities not yet in the journal: a slowly turning gold diamond
  // (the kit's quest marker, one glowing mesh scaled to about 0.7 m: at 0.41 m it reads as one more lantern among the
  // rest; else a gold box turned on its corner)
  const markerModel = opts.kit?.get("env_quest_marker");
  const marker = markerModel ? (() => { const g = new Geo(); for (const q of markerModel.parts) g.add(q, Matrix.Scaling(1.7, 1.7, 1.7)); const m = g.mesh("fest_marker", scene, kitGlowMat);
    m.setVerticesData("color", m.getVerticesData("color")!.map((v, i) => (i % 4 === 3 ? v : v * 2.2)));   // lit from inside: it has to stand out in the evening light
    return m; })()
    : CreateBox("fest_marker", { size: 0.32 }, scene);
  if (!markerModel) marker.material = glowMat;
  marker.parent = root; marker.isPickable = false; marker.alwaysSelectAsActiveMesh = true;
  let markerAt: XZ[] = [], markerY: number[] = [], markerBuf = new Float32Array(16);
  const MARKER_Y: Partial<Record<ActivityId, number>> = { A10: 4.6 };   // over the wish tree's crown (3.6 m), not inside it
  function refreshMarkers() {
    const left = ACTIVITIES.filter((a) => a.id !== "A14" && !save.completedActivityIds.includes(a.id));
    markerAt = left.map((a) => anchor(a.id)); markerY = left.map((a) => MARKER_Y[a.id] ?? 2.9);
    markerBuf = new Float32Array(Math.max(1, markerAt.length) * 16);
    marker.thinInstanceSetBuffer("matrix", markerBuf, 16, false);
    marker.isVisible = markerAt.length > 0;
  }
  refreshMarkers();
  // the pot's fire while it boils
  // the fire under the pot while it boils: the kit's cooking fire (logs, stones, flames), else a glowing disc
  const ember = new TransformNode("fest_ember", scene); ember.parent = root;
  ember.position.set(ANCHOR.A08[0], 0, ANCHOR.A08[1] + 2.0);
  const emberMat = fx("#ff7a2a", 1);
  if (!kitMesh("env_cooking_fire", ember)) { const d = part(CreateCylinder("fest_ember_disc", { diameter: 1.2, height: 0.1, tessellation: 12 }, scene), emberMat, ember); d.position.y = 0.08; }
  // the golden carp (the secret)
  // (the kit's golden carp, head +z, lit a little brighter than the props so it flashes in the dark; else a gold egg)
  const carp = new TransformNode("fest_carp", scene); carp.parent = root; carp.setEnabled(false);
  const carpMat = new StandardMaterial("fest_carp_kit", scene); carpMat.diffuseColor = Color3.White(); carpMat.specularColor = new Color3(0.6, 0.5, 0.3); carpMat.emissiveColor = new Color3(0.5, 0.45, 0.35);
  if (!kitMesh("env_golden_carp", carp, Vector3.Zero(), carpMat)) part(CreateSphere("fest_carp_egg", { diameterX: 0.35, diameterY: 0.25, diameterZ: 0.8, segments: 6 }, scene), mats.gold, carp);
  let carpT = -1, secretStay = 0;

  // ------------------------------------------------------------ interactions
  let near: Near = null;
  let run: { id: ActivityId; runId: string; kit: ReturnType<typeof restKit>; x: number; z: number; dish?: string } | null = null;
  let countdown: { t: number; runId: string } | null = null;
  let game: { close(): void } | null = null;
  const dialogOpen = () => !!document.querySelector("dialog[open]");
  function startStay(id: ActivityId, seconds: number, dish?: string) {
    const runId = host.begin(id); if (!runId) return;
    host.play(runId);
    const kit = restKit(seconds); kit.start();
    const st = player.state;
    run = { id, runId, kit, x: st.x, z: st.z, dish };
  }
  /** A dialog activity: one host run per round (Chơi lại starts a new one); ✕ before the end records nothing. */
  function startGame(id: ActivityId, open: (h: GameHooks) => { close(): void }, after?: (r: GameResult) => void) {
    if (game || run || countdown) return false;
    let runId = host.begin(id); if (!runId) return false;
    host.play(runId);
    game = open({
      onFinish: (r) => { if (runId) host.finish(runId, { outcome: "complete", completed: true, ...r }); after?.(r); },
      onReplay: () => { if (runId) host.exit(runId); runId = host.begin(id); if (runId) host.play(runId); },
      onClose: (finished) => { if (runId) host.exit(runId); if (!finished) toast(`Cancelled: ${ACTIVITY.get(id)!.name}`); runId = null; game = null; persist(); },
    });
    return true;
  }
  const common = () => ({ assist: save.settings.assist });
  function play(id: ActivityId): boolean {
    const def = ACTIVITY.get(id)!;
    switch (id) {
      case "A03": return startGame(id, (h) => openDarts({ onFinish: (score) => h.onFinish({ score }), onReplay: () => h.onReplay!(), onClose: h.onClose },
        { ...common(), best: save.bestScores.A03 ?? null, goldAt: def.goldAt! }));
      case "A04": return startGame(id, (h) => openRings(h, { ...common(), best: save.bestScores.A04 ?? null, goldAt: def.goldAt }));
      case "A06": return startGame(id, (h) => openLoto(h, { ...common(), seed: save.night.index * 977 + Math.floor(save.night.clockMin) }));
      case "A09": return startGame(id, (h) => openWord(h, common()));
      // played at the drum in the yard itself: the strip over the stage, the player drumming, the lion dancing beside
      // (beginDrumStage; the lion in tick)
      case "A11": if (player.drum) return false;   // (still laying the sticks back from the last round)
        return startGame(id, (h) => {
        // the song waits for the sticks to be in hand (hold, then begin)
        let g: ReturnType<typeof openDrum> | null = null;
        const now = () => performance.now() / 1000;
        g = openDrum({ ...h, onClose: (finished) => { endDrumStage(); h.onClose(finished); } }, {
          ...common(), best: save.bestScores.A11 ?? null, hold: true,
          onMove: (j) => {
            if (!drumStage) return;
            // a new judgement takes over from the last: that one is let go (eased out), this one eased in
            const t = now();
            for (const r of drumStage.recs) r.end = Math.min(r.end, t);
            drumStage.recs = [...drumStage.recs.filter((r) => t - r.t < 2), { t, j, end: Infinity }];
          },
          onStrike: (j) => {
            if (drumStage) { drumStage.hit = now(); drumStage.hitJ = j; if (j === "perfect") { drumStage.spark = now() + DRUM_CONTACT; player.punch(1, DRUM_CONTACT); } }
            player.drumHit(j);
          },
          onKey: (a) => player.drumStep(a),
          onBeat: (n) => {
            const len = drumBeat();
            if (drumStage) { const base = now() - n * len; drumStage.len = len; drumStage.base = drumStage.base === null ? base : drumStage.base + (base - drumStage.base) * 0.3; }
            player.drumBeat(n, len);
          },
        });
        beginDrumStage(() => g?.cover ?? 0.25, () => g?.begin());
        return g;
      });
      case "A13": {
        // sat on the hill's bench, in first person, looking round the field's own sky; up and back again after (the HUD
        // comes back once the camera is home: skyHold, in tick)
        return startGame(id, (h) => {
          document.body.classList.add("fest-sky"); skyHold = false;
          const g = openStargaze(scene, player, { ...h, onClose: (finished) => { skyHold = true; stargaze = null; player.lookUp(null); player.standUp(); h.onClose(finished); } },
            { sky: opts.stargaze.sky, look: opts.stargaze.look });
          player.sitOn(STAR_SEAT); player.lookUp(g.view);
          stargaze = g;
          return g;
        });
      }
      case "A15": return startGame(id, (h) => openFlowers(h, common()));
      default: return false;
    }
  }
  /** A08: wrap (a dialog, no stamp yet), the pot boils 30 night minutes, then take it out (the stamp and the part). */
  function pot() {
    const state = night.banhChungState();
    if (state === "none" || state === "taken") {
      if (game) return;
      game = openWrap({
        onFinish: () => {
          const st = night.startBanhChung();
          toast(st === "ready" ? "It's late, so Granny Tu swaps yours for one that's already cooked!" : `The rice cake is in the pot. Ready at ${formatClock(night.banhChungReadyAt!)}.`);
          persist();
        },
        onClose: (finished) => { if (!finished) toast("Cancelled: rice cake"); game = null; },
      }, common());
      return;
    }
    if (state === "boiling") { toast(`The pot is boiling, ready at ${formatClock(night.banhChungReadyAt!)}.`); return; }
    const runId = host.begin("A08"); if (!runId) return;
    host.play(runId); night.takeBanhChung();
    host.finish(runId, { outcome: "complete", completed: true }); host.exit(runId);
    toast("Out comes the rice cake, and it smells wonderful!");
  }
  function interact() {
    if (dialogOpen() || run || countdown || game) return;
    if (!near) return;
    if (near === "table") { showTable(); return; }
    if (near === "A14") {
      const runId = host.begin("A14");
      if (runId) { host.play(runId); countdown = { t: NIGHT.countdown, runId }; }
      return;
    }
    if (near === "A10") { showWish(); return; }
    if (near === "A08") { pot(); return; }
    if (near.startsWith("dish:")) { startStay("A07", 1.5, near.slice(5)); return; }
    if (near in GAME_REACH) { play(near as ActivityId); return; }
    const s = STAY[near as ActivityId];
    if (s) startStay(near as ActivityId, s.stay);
  }
  actBtn.addEventListener("click", interact);
  const onKey = (e: KeyboardEvent) => {
    if (dialogOpen()) return;
    const typing = (e.target as HTMLElement | null)?.closest?.("textarea, input");
    if (e.code === "Escape" && panelKind) { closePanel(); return; }
    if (e.code === "Escape" && run) { host.exit(run.runId); run = null; toast("Cancelled"); return; }
    if (typing || (e.code !== "KeyE" && e.code !== "Enter") || e.repeat || !near || panelKind) return;
    e.preventDefault(); e.stopImmediatePropagation();
    interact();
  };
  addEventListener("keydown", onKey, true);
  // typing a wish must not walk the player (player.ts ignores keys while a field has focus)
  const onHide = () => { if (document.visibilityState === "hidden") persist(); };
  document.addEventListener("visibilitychange", onHide);
  addEventListener("pagehide", persist);

  // ------------------------------------------------------------ per frame
  let lastPhase = night.phase, holdHint = 0, actKey = "", bar: HTMLElement | null = null;
  const engine = scene.getEngine();
  const potLabel = () => {
    const s = night.banhChungState();
    return s === "boiling" ? `Rice cake pot · ready at ${formatClock(night.banhChungReadyAt!)}` : s === "ready" ? "Take the rice cake" : s === "taken" ? "Wrap another rice cake" : "Wrap a rice cake";
  };
  const label = (n: Near) => {
    if (n === "table") return "Build your lantern";
    if (n === "A14") return "Release your lantern";
    if (n === "A10") return save.wish ? "Edit your wish" : "Write a wish";
    if (n === "A08") return potLabel();
    if (n === "A11") { const m = lionAt(save.night.clockMin).mode; return m === "perform" ? "Drum with the lion troupe" : m === "rest" ? "Call the lions out" : GAME_VERB.A11; }
    if (n?.startsWith("dish:")) { const d = DISHES.find((q) => q.id === n.slice(5))!; return `Taste: ${d.name}${save.foodTasted.includes(d.id) ? " (again)" : ""}`; }
    if (n && n in GAME_REACH) return GAME_VERB[n as GameAct];
    return n ? `${STAY[n as ActivityId]!.verb} · ${ACTIVITY.get(n as ActivityId)!.name}` : "";
  };
  const mtx = new Matrix();
  let skyHold = false;   // A13 is over, the HUD stays hidden until the camera is back where it started
  let stargaze: ReturnType<typeof openStargaze> | null = null;   // A13 while it is on (tests read it)
  // the minimap: where everything the E prompt starts is, and how it stands by the clock (mapSpots.ts)
  const minimap = createMinimap({
    bankZ: river.bankZ, obstacles: river.obstacles, paths: opts.map?.paths ?? [],
    player: () => player.state, busy: () => !!panelKind,
    spots: () => mapSpots({ clockMin: save.night.clockMin, midnightDone: save.night.midnightDone, completed: save.completedActivityIds,
      tasted: save.foodTasted, pot: night.banhChungState(), booths: opts.booths, fair: opts.map?.fair?.(), table: TABLE }),
  });
  const tick = () => {
    if (skyHold && !player.lookingUp) { skyHold = false; document.body.classList.remove("fest-sky"); }
    const dt = Math.min(0.1, engine.getDeltaTime() / 1000), t = performance.now() / 1000;
    const st = player.state, pier = atPier(st.x, st.z, river.bankZ), calm = save.settings.reducedMotion;
    const out = night.tick({ dt, atPier: pier, paused: !!panelKind || !!game });
    for (const id of out.events) toast(`${night.label} · ${EVENTS.find((e) => e.id === id)?.name ?? id}`);
    if (out.events.includes("lion-parade")) say("The lion parade sets off from the River Market to the Fairground!");
    if (out.phaseChanged && out.phase !== lastPhase) { lastPhase = out.phase; persist(); }
    if (out.holding && t - holdHint > 20) { holdHint = t; toast("23:45 · Head to the pier, at the end of the main path, for midnight"); }
    if (out.midnight) toast(pier ? "Midnight! Release your lantern (E)" : "Midnight!");

    // mood: the lights ease toward the mood's level (Mùng Một is brighter still)
    const m = moodAt(save.night.clockMin, save.night.midnightDone);
    if (m !== mood) { mood = m; toast(MOOD_TEXT[m]); if (m === "quiet") say(hintFor(save)); }
    moodK += ((mung1 ? 1.5 : MOOD_LIGHT[mood]) - moodK) * Math.min(1, dt * 0.8);
    for (const { l, base } of lights) l.intensity = base * moodK;

    // a staying run: stay put; walking off cancels (nothing recorded)
    if (run) {
      if (Math.hypot(st.x - run.x, st.z - run.z) > 1.5) { host.exit(run.runId); run = null; toast("Cancelled"); }
      else if (run.kit.update(dt)) {
        const r = run; run = null;
        if (r.dish) {
          const d = DISHES.find((q) => q.id === r.dish)!, tasted = taste(save, d.id);
          toast(`${d.name}: delicious! (tasted ${tasted.count}/${DISHES.length})`);
          quietResult = true;
        }
        host.finish(r.runId, { outcome: "complete", completed: true });
        host.exit(r.runId);
      }
    }
    if (countdown) {
      countdown.t -= dt;
      count.textContent = String(Math.max(1, Math.ceil(countdown.t)));
      count.classList.toggle("on", countdown.t > 0);
      if (countdown.t <= 0) {
        const r = release(save, Date.now());
        if (r.ok) {
          night.finishMidnight();
          host.finish(countdown.runId, { outcome: "complete", completed: true });
          drawReleased(true); launchSkyLanterns();
          toast(r.firstEver ? "Your first lantern is out on the river" : "Your lantern is out on the river");
          if (save.lantern.wish && save.wish) toast(`Your wish sails with it: “${save.wish}”`);
          if (r.cosmetic) toast("Gift: New Year's Eve photo frame");
          say("Happy New Year! Look, your lantern is floating down the river.");
          persist();
        }
        host.exit(countdown.runId);
        countdown = null; count.classList.remove("on");
      }
    }

    // the secret: still on the footbridge's top in the quiet hour, a golden carp leaps
    if (!save.secrets.includes(SECRETS[0].id) && !game && secretCarpOk(save.night.clockMin, st.x, st.z, BRIDGE_TOP) && player.gait.speed < 0.2) {
      secretStay += dt;
      if (secretStay >= SECRETS[0].stay) { save.secrets.push(SECRETS[0].id); carpT = 0; toast(`Secret: ${SECRETS[0].name}!`); persist(); }
    } else secretStay = 0;
    if (carpT >= 0) {
      carpT += dt; const u = carpT / 1.4;
      carp.setEnabled(u < 1);
      carp.position.set(BRIDGE_TOP.x - 3 + 6 * u, -0.2 + Math.sin(Math.PI * Math.min(1, u)) * 2.2, BRIDGE_TOP.z - 4);
      carp.rotation.set(-Math.cos(Math.PI * u) * 0.9, Math.PI / 2, 0);
      if (u >= 1) carpT = -1;
    }

    // what is in reach (the nearest wins)
    near = null;
    if (!run && !countdown && !panelKind && !game) {
      let best = Infinity;
      const consider = (n: Near, at: XZ, reach: number) => { const d = Math.hypot(st.x - at[0], st.z - at[1]); if (d < reach && d < best) { best = d; near = n; } };
      consider("table", TABLE, 3.6);   // the table blocks 1.3 m round it
      for (const [id, s] of Object.entries(STAY) as [ActivityId, { reach: number }][]) consider(id, ANCHOR[id], s.reach);
      for (const [id, reach] of Object.entries(GAME_REACH) as [GameAct, number][]) if (!opts.booths?.[id]) consider(id, id === "A13" ? HILL.c : ANCHOR[id], reach);
      consider("A10", ANCHOR.A10, 3);
      consider("A08", [ANCHOR.A08[0], ANCHOR.A08[1] + 2.2], 3.2);
      for (const d of DISHES) consider(`dish:${d.id}`, d.at, 2.5);
      if (pier && save.night.clockMin >= NIGHT.midnight && !save.night.midnightDone) near = "A14";
    }
    actBtn.classList.toggle("on", !!near || !!run);
    const key = run ? `run:${run.id}:${run.dish ?? ""}` : `near:${near}:${save.wish ? 1 : 0}:${(near as Near) === "A08" ? potLabel() : ""}:${(near as Near) === "A11" ? lionAt(save.night.clockMin).mode : ""}`;
    if (key !== actKey) {
      actKey = key; actBtn.replaceChildren(); bar = null;
      if (run) { el("span", "", actBtn).textContent = run.dish ? `Tasting: ${DISHES.find((d) => d.id === run!.dish)!.name}` : STAY[run.id]!.verb; bar = el("i", "", el("span", "bar", actBtn)); }
      else if (near) { el("kbd", "", actBtn).textContent = "E"; el("span", "", actBtn).textContent = label(near); }
    }
    if (run && bar) bar.style.width = `${Math.round(run.kit.progress * 100)}%`;

    // HUD
    setText(clock, night.label);
    setText(phaseEl, `${mung1 ? "New Year's Day" : PHASES.find((p) => p.id === night.phase)?.name ?? "New Year"} · ${ZONE_NAME[zoneAt(st.x, st.z, river.bankZ)]}`);
    const p = pips(save.lantern);
    [p.frame, p.offering, p.message, p.light].forEach((on, i) => pipEls[i].classList.toggle("on", on));
    const stamps = save.completedActivityIds.length, lit = pipEls.filter((i) => i.classList.contains("on")).length;
    setText(journalBtn.label, `Tết Journal ${stamps}/${TOTAL}`);
    setText(journalBtn.badge, String(stamps - seenStamps)); journalBtn.badge.hidden = stamps <= seenStamps;
    setText(lvEl, `Lantern ${lit}/4`);
    minimap.update();
    skipBtn.hidden = !night.canSkip;
    nextBtn.hidden = !save.night.midnightDone;
    mungBtn.hidden = !save.night.midnightDone || mung1;
    tableBtn.hidden = Math.hypot(st.x - HUB.c[0], st.z - HUB.c[1]) > HUB.r + 2 && panelKind !== "table";

    // the lantern on the table turns slowly; the ones on the water bob and drift; the sky lanterns rise
    if (tableModel) tableModel.rotation.y = t * (calm ? 0.15 : 0.4);
    for (const f of floating) {
      const age = t - f.born, out01 = Math.min(1, Math.max(0, age / 6));
      const x = f.x0 + Math.sin(t * 0.07 + f.phase) * 0.6 + 0.15 * Math.sin(t * 0.5 + f.phase);
      const z = f.born > 0 && out01 < 1 ? bank0 - PIER.length + (f.z - bank0 + PIER.length) * out01 : f.z;
      f.node.position.set(x, 0.02 + 0.04 * Math.sin(t * 1.3 + f.phase), z);
      f.node.rotation.y = 0.2 * Math.sin(t * 0.4 + f.phase);
    }
    for (const s of sky) {
      const a = Math.max(0, t - s.t0);
      s.m.position.set(s.x + Math.sin(a * 0.3 + s.x) * 1.5, 1 + Math.min(60, a * s.v), s.z - a * 0.2);
      s.m.isVisible = t > s.t0;
    }
    // the lion: walks its route by the clock, dances in the yard, lies down to rest; at the drum while A11 is played
    lionTick(t, dt, calm ? 0.3 : 1);
    drumTick(t);
    // fireflies: more in the quiet hour; they come round the player who sits with them
    const nFly = fireflyCount(save.night.clockMin), sitting = run?.id === "A02";
    for (let i = 0; i < FLY_MAX; i++) {
      const f = flySeed[i], a = f.a + t * f.s, r = sitting ? 0.6 + f.r * 0.35 : f.r + 0.4;
      const cx = sitting ? st.x : POND.c[0], cz = sitting ? st.z : POND.c[1];
      const on = i < nFly && (Math.sin(t * 2.1 + f.a * 3) > -0.6);
      Matrix.ScalingToRef(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0, mtx);
      mtx.setTranslationFromFloats(cx + Math.cos(a) * r, f.h + 0.25 * Math.sin(t * 1.3 + f.a), cz + Math.sin(a) * r * 0.8);
      mtx.copyToArray(flyBuf, i * 16);
    }
    fly.thinInstanceBufferUpdated("matrix");
    // markers bob over what is left to do
    markerAt.forEach(([x, z], i) => {
      Matrix.RotationYawPitchRollToRef(t * 1.2, markerModel ? 0 : Math.PI / 4, markerModel ? 0 : Math.PI / 4, mtx);
      mtx.setTranslationFromFloats(x, markerY[i] + (calm ? 0 : 0.15 * Math.sin(t * 2 + i)), z);
      mtx.copyToArray(markerBuf, i * 16);
    });
    if (markerAt.length) marker.thinInstanceBufferUpdated("matrix");
    ember.setEnabled(night.banhChungState() === "boiling");
  };
  scene.onBeforeRenderObservable.add(tick);

  const api = {
    save, night, host, ground, store,
    get near() { return near; },
    get game() { return game; },
    /** For tests: A13's first-person sky while it is on (its view, probe, testTurn). */
    get stargaze() { return stargaze; },
    /** For tests: the minimap (its pins, the big map). */
    minimap,
    /** Esc is the festival's here (a panel to close, a staying run to cancel): game.js's Esc → menu leaves it alone. */
    get takesEsc() { return !!panelKind || !!run; },
    get mood() { return mung1 ? "mung1" : mood; },
    interact,
    /** Play a dialog activity from someone else's booth (the fair's darts and ring toss). */
    play: (id: ActivityId) => (dialogOpen() || run || countdown ? false : play(id)),
    hint: () => hintFor(save),
    goMung1,
    /** For tests: set the clock (night minutes from 00:00 of the 30th); events jumped over are not played. */
    setClock(min: number) {
      save.night.clockMin = Math.min(NIGHT.midnight, Math.max(NIGHT.start, min));
      for (const e of EVENTS) if (e.at <= save.night.clockMin && !save.night.fired.includes(e.id)) save.night.fired.push(e.id);
    },
    dispose() {
      persist();
      game?.close();
      document.body.classList.remove("fest-sky", "fest-drumming");
      if (panelKind) closePanel();
      scene.onBeforeRenderObservable.removeCallback(tick);
      removeEventListener("keydown", onKey, true);
      removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onHide);
      for (const { l, base } of lights) l.intensity = base;
      player.setGround(null);
      river.obstacles.push(...cleared);
      minimap.dispose();
      for (const e of [hud, dock, actBtn, toasts, count, panel, fade, style]) e.remove();
      clearSkyLanterns();
      root.dispose(false, false);
      for (const m of [skyMat, skyKitMat, glowMat, fireflyMat, kitMat, kitGlowMat, carpMat, emberMat, flashMat, ringMat, ...Object.values(mats)]) m.dispose();
      for (const st of drumSticks) { st.mesh.material !== kitMat && st.mesh.material?.dispose(); st.mesh.dispose(); }
      sparks.dispose();
      disposeLanternMaterials(scene);
    },
  };
  if (import.meta.env.DEV) (window as unknown as { __festival: typeof api }).__festival = api;
  return api;
}
export type Festival = ReturnType<typeof createFestival>;
