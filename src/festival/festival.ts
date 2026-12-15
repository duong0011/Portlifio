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
import { ACTIVITIES, ACTIVITY, DEFAULT_PART, NIGHT, PART, PARTS, PHASES, EVENTS, type ActivityId, type Slot } from "./data.ts";
import { createStore, TOTAL, WISH_MAX, type LanternState, type SaveV2 } from "./save.ts";
import { createNight, formatClock } from "./night.ts";
import { createActivityHost } from "./activity.ts";
import { journalView } from "./journal.ts";
import { describe, equip, openTable, pips, release } from "./lantern.ts";
import { restKit } from "./kits.ts";
import { createGround } from "./ground.ts";
import { ANCHOR, AXIS, CANAL, HILL, HUB, PIER, POND, atPier, zoneAt, type XZ } from "./layout.ts";
import { DISHES, MOOD_LIGHT, MOOD_TEXT, hangWish, hintFor, moodAt, taste, type Mood } from "./slice.ts";
import { buildLantern, disposeLanternMaterials } from "./lanternModel.ts";
import { openDarts } from "./darts.ts";
import { openDrum, openFlowers, openLoto, openPostcard, openRings, openStars, openWord, openWrap, type GameHooks, type GameResult } from "./games.ts";
import { LIXI_COSMETIC, SECRETS, fireflyCount, lionAt, nextConstellation, secretCarpOk } from "./rules.ts";

/** The hub's lantern table (block-out position) and its top's height. */
const TABLE: XZ = [-6, -23];
const TABLE_TOP = 0.9;
/** Staying activities: how long, how near the anchor, what the prompt says. */
const STAY: Partial<Record<ActivityId, { stay: number; reach: number; verb: string }>> = {
  A01: { stay: 2, reach: 3.5, verb: "Đứng dưới cổng" },
  A12: { stay: 5, reach: 3, verb: "Ngồi ngắm sông" },
  A02: { stay: 6, reach: 5.4, verb: "Ngồi xem đom đóm" },
};
/** Activities played in a dialog (games.ts, darts.ts) and how near their anchor the player must be. */
type GameAct = "A03" | "A04" | "A06" | "A09" | "A11" | "A13" | "A15";
const GAME_REACH: Record<GameAct, number> = { A03: 3.5, A04: 3.5, A06: 5, A09: 2.8, A11: 4.2, A13: 2.6, A15: 3.2 };
const GAME_VERB: Record<GameAct, string> = { A03: "Ném phi tiêu", A04: "Ném vòng", A06: "Chơi lô tô", A09: "Xin chữ ông đồ", A11: "Đánh trống múa lân", A13: "Ngắm sao", A15: "Chọn cành hoa" };
/** The footbridge's top (the secret's spot). */
const BRIDGE_TOP = { x: (CANAL.x0 + CANAL.x1) / 2, z: CANAL.bridgeZ };
const ZONE_NAME = { garden: "Vườn Xuân", market: "Chợ Bến", hub: "Sân Đình", games: "Sân Hội", river: "Bờ Sông" } as const;
const SLOT_NAME: Record<Slot, string> = { frame: "Khung", offering: "Lễ vật", word: "Lời gửi (chữ)", wish: "Lời gửi (ước)", light: "Ánh sáng" };

const css = `
.fest-hud{position:fixed;left:50%;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 4px);transform:translateX(-50%);z-index:8;display:flex;align-items:center;gap:10px;padding:7px 12px;border-radius:14px;background:rgba(11,13,18,.84);border:1px solid rgba(232,182,74,.45);color:#f4ead2;font:600 12px Inter,sans-serif;white-space:nowrap}
.fest-hud b.clock{font:700 17px var(--mono,monospace);color:#ffd86b}
.fest-hud .phase{color:#cbbf9f;font-weight:500}
.fest-hud .pips{display:flex;gap:4px}
.fest-hud .pips i{width:11px;height:11px;border-radius:50%;border:1px solid #e8b64a;display:block}
.fest-hud .pips i.on{background:#ffd86b;box-shadow:0 0 6px #ffd86b}
.fest-hud button{font:600 11.5px Inter,sans-serif;color:#ffd86b;background:#6e1c18;border:1px solid #e8b64a;border-radius:99px;padding:4px 10px;cursor:pointer}
.fest-hud button[hidden]{display:none}
.fest-act{position:fixed;left:50%;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px);transform:translateX(-50%);z-index:8;display:none;align-items:center;gap:8px;padding:6px 12px;border-radius:99px;border:1px solid #ffd86b;background:rgba(11,13,18,.86);color:#ffd86b;font:600 12.5px Inter,sans-serif;cursor:pointer}
.fest-act.on{display:inline-flex}
.fest-act kbd{display:inline-grid;place-items:center;min-width:18px;height:18px;border-radius:4px;background:#ffd86b;color:#14161c;font:700 11px var(--mono,monospace)}
.fest-act .bar{width:70px;height:5px;border-radius:3px;background:#3a2f22;overflow:hidden}.fest-act .bar i{display:block;height:100%;background:#ffd86b;width:0}
.fest-toast{position:fixed;left:50%;top:84px;transform:translateX(-50%);z-index:9;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none}
.fest-toast div{padding:7px 14px;border-radius:12px;background:#fbf6e8;color:#1c1d22;font:600 13px Inter,sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.35);animation:festIn .25s ease-out;max-width:86vw;white-space:normal;text-align:center}
@keyframes festIn{from{opacity:0;transform:translateY(-6px)}}
.fest-count{position:fixed;inset:0;z-index:9;display:none;place-items:center;pointer-events:none;font:800 min(30vw,180px) "Space Grotesk",Inter,sans-serif;color:#ffd86b;text-shadow:0 0 30px rgba(255,200,80,.6)}
.fest-count.on{display:grid}
@media (max-width:900px){.fest-hud{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 62px);flex-wrap:wrap;justify-content:center;max-width:94vw;row-gap:6px}.fest-act{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 140px)}.fest-panel{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 140px)}}
.fest-panel{position:fixed;right:14px;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 60px);z-index:9;width:min(330px,92vw);max-height:70vh;overflow:auto;padding:12px 14px;border-radius:14px;background:#15131c;border:1px solid rgba(232,182,74,.5);color:#f4ead2;font:13px Inter,sans-serif;display:none}
.fest-panel.on{display:block}
.fest-panel h4{margin:0 0 8px;color:#ffd86b;font:700 15px "Space Grotesk",Inter,sans-serif}
.fest-panel .slot{margin:8px 0}.fest-panel .slot span{display:block;color:#cbbf9f;font-size:11.5px;margin-bottom:3px}
.fest-panel .opts{display:flex;flex-wrap:wrap;gap:4px}
.fest-panel .opts button{font:12px Inter,sans-serif;padding:3px 8px;border-radius:99px;border:1px solid #6b5a3a;background:#221d16;color:#f4ead2;cursor:pointer}
.fest-panel .opts button.on{background:#e8b64a;color:#1c1d22;border-color:#e8b64a}
.fest-panel .opts button:disabled{opacity:.35;cursor:default}
.fest-panel .row{display:flex;gap:6px;justify-content:flex-end;margin-top:10px}
.fest-panel .row button{font:600 12px Inter,sans-serif;padding:5px 12px;border-radius:99px;border:1px solid #e8b64a;background:#6e1c18;color:#ffd86b;cursor:pointer}
.fest-panel .row button:disabled{opacity:.4;cursor:default}
.fest-panel .preview{margin-top:8px;color:#ffd86b;font-size:12px}
.fest-panel textarea{width:100%;box-sizing:border-box;min-height:70px;resize:vertical;border-radius:8px;border:1px solid #6b5a3a;background:#221d16;color:#f4ead2;font:13px Inter,sans-serif;padding:7px}
.fest-panel .count{color:#cbbf9f;font-size:11px;text-align:right}
.fest-panel ol{margin:0;padding-left:0;list-style:none;display:grid;gap:3px}
.fest-panel li{display:flex;gap:8px;align-items:center}.fest-panel li .st{width:16px;text-align:center}
.fest-panel li.planned{opacity:.5}
.fest-panel .set{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0;font-size:12px}
.fest-panel .set label{display:flex;gap:5px;align-items:center;cursor:pointer}
.fest-panel h5{margin:12px 0 4px;color:#ffd86b;font:700 12.5px Inter,sans-serif}
.fest-fade{position:fixed;inset:0;z-index:9;background:#fff3d6;opacity:0;pointer-events:none;transition:opacity .9s}
.fest-fade.on{opacity:.85}
`;

type Near = ActivityId | "table" | `dish:${string}` | null;

export interface FestivalOpts {
  say?: (text: string) => void;
  /** Activities whose booth is someone else's (the fair's darts and ring toss in the main game): their anchors here, and
   *  the booth's own prompt calls play(id), so the festival does not offer them itself. */
  booths?: Partial<Record<ActivityId, XZ>>;
  /** The field's kit models (world/kit.ts): the lion and the markers use them when they are there, boxes otherwise. */
  kit?: Kit;
}

export function createFestival(scene: Scene, river: Riverside, player: Player, opts: FestivalOpts = {}) {
  const anchor = (id: ActivityId): XZ => opts.booths?.[id] ?? ANCHOR[id];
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
      if (!quietResult) toast(o.newlyDiscovered ? `Sổ Tết: ${def.name} ✓ (${save.completedActivityIds.length}/${TOTAL})` : `${def.name}: đã có dấu`);
      else if (o.newlyDiscovered) toast(`Sổ Tết: ${def.name} ✓ (${save.completedActivityIds.length}/${TOTAL})`);
      quietResult = false;
      for (const p of o.newParts) autoEquip(p);
      for (const p of o.newGold) toast(`Viền vàng: ${PART.get(p)?.name ?? p}`);
      for (const c of o.newCosmetics) toast(`Quà: ${c.replace("cosmetic.", "")}`);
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
    if (next) { save.lantern = next; toast(`Mảnh mới: ${p.name}, đã gắn lên hoa đăng`); }
    else toast(`Mảnh mới: ${p.name} (gắn ở bàn ghép)`);
  }
  const ground = createGround(river.bankZ);
  player.setGround(ground);
  // the pier's root: the bench, its kumquat and bin, and the fishing spot stand where the axis meets the pier; their
  // circles go so the deck can be reached (their meshes stay until the art pass)
  const bank0 = river.bankZ(AXIS.x);
  const cleared = river.obstacles.filter((o) => Math.abs(o.x - AXIS.x) <= PIER.half + 0.3 && o.z < bank0 + 6);   // the bench line is at lateral 5.45
  for (const o of cleared) river.obstacles.splice(river.obstacles.indexOf(o), 1);

  let warnedNoSave = false;
  const persist = () => { if (!store.write(save) && !warnedNoSave) { warnedNoSave = true; toast("Không lưu được tiến trình (trình duyệt chặn bộ nhớ). Vẫn chơi được."); } };
  const say = (text: string) => opts.say?.(text);

  // ------------------------------------------------------------ DOM
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement = document.body) => { const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e; };
  const button = (parent: HTMLElement, text: string, fn: () => void, cls = "") => { const b = el("button", cls, parent); b.type = "button"; b.textContent = text; b.onclick = fn; return b; };
  const hud = el("div", "fest-hud");
  const clock = el("b", "clock", hud);
  const phaseEl = el("span", "phase", hud);
  const pipsEl = el("span", "pips", hud);
  const pipEls = ["Khung", "Lễ vật", "Lời gửi", "Ánh sáng"].map((t) => { const i = el("i", "", pipsEl); i.title = t; return i; });
  const journalBtn = button(hud, "", () => (panelKind === "journal" ? closePanel() : showJournal()));
  const tableBtn = button(hud, "Ghép đèn", () => (panelKind === "table" ? closePanel() : showTable()));
  const skipBtn = button(hud, "Đón giao thừa ngay", () => { if (night.skip()) { toast("Đã tới 23:55. Ra bến để đón giao thừa."); say(hintFor(save)); persist(); } });
  const nextBtn = button(hud, "Đêm mới", () => { night.nextNight(); mung1 = false; drawReleased(); clearSkyLanterns(); persist(); toast(`Đêm ${save.night.index} bắt đầu: 21:00`); });
  const mungBtn = button(hud, "Mùng Một", () => goMung1());
  const actBtn = el("button", "fest-act"); actBtn.type = "button";
  const toasts = el("div", "fest-toast");
  const count = el("div", "fest-count");
  const panel = el("div", "fest-panel");
  const fade = el("div", "fest-fade");

  function toast(text: string) {
    const d = el("div", "", toasts); d.textContent = text;   // text only: wishes are the player's own words
    setTimeout(() => d.remove(), 3400);
    while (toasts.children.length > 4) toasts.firstElementChild!.remove();
  }
  if (loaded.notice === "migrated") toast("Đã chuyển tiến trình cũ sang bản mới.");
  if (loaded.notice === "corrupt") toast("Tiến trình cũ bị lỗi, bắt đầu lại (đã giữ bản sao).");
  if (loaded.notice === "newer") toast("Tiến trình từ bản mới hơn; bắt đầu lại ở đây (đã giữ bản sao).");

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
    panelKind = "journal"; panel.replaceChildren();
    el("h4", "", panel).textContent = `Sổ Tết · ${save.completedActivityIds.length}/${TOTAL}`;
    const ol = el("ol", "", panel);
    for (const a of journalView(save)) {
      const li = el("li", a.status === "planned" ? "planned" : "", ol);
      el("span", "st", li).textContent = a.done ? "✓" : "·";
      el("span", "", li).textContent = `${a.id} ${a.name}${a.status === "planned" ? " (sắp ra mắt)" : ""}${a.best !== null ? ` · ${a.best}` : ""}`;
    }
    if (save.foodTasted.length) el("div", "preview", panel).textContent = `Đã nếm: ${DISHES.filter((d) => save.foodTasted.includes(d.id)).map((d) => d.name).join(", ")}`;
    if (save.constellations.length) el("div", "preview", panel).textContent = `Chòm sao đã nối: ${save.constellations.length}/3`;
    el("div", "preview", panel).textContent = `Bí mật: ${save.secrets.length}/${SECRETS.length}${save.secrets.length ? ` · ${SECRETS.filter((x) => save.secrets.includes(x.id)).map((x) => x.name).join(", ")}` : ""}`;
    if (save.released.length) el("div", "preview", panel).textContent = `Hoa đăng đã thả: ${save.released.length} chiếc (sông giữ 7 chiếc gần nhất)`;
    // settings (GDD v2: assist, the clock's three speeds, reduced motion)
    el("h5", "", panel).textContent = "Cài đặt";
    const set = el("div", "set", panel);
    const check = (label: string, get: () => boolean, put: (v: boolean) => void) => {
      const l = el("label", "", set), c = el("input", "", l); c.type = "checkbox"; c.checked = get();
      c.onchange = () => { put(c.checked); persist(); };
      el("span", "", l).textContent = label;
    };
    check("Hỗ trợ (nới thời gian, ngắm dễ hơn)", () => save.settings.assist, (v) => (save.settings.assist = v));
    check("Giảm chuyển động", () => save.settings.reducedMotion, (v) => (save.settings.reducedMotion = v));
    const speeds = el("div", "opts", el("div", "set", panel));
    el("span", "", speeds).textContent = "Đồng hồ:";
    for (const [k, name] of [["normal", "Thường"], ["slow", "Chậm ×0,5"], ["stop", "Dừng"]] as const)
      button(speeds, name, () => { save.settings.clockSpeed = k; persist(); showJournal(); }, save.settings.clockSpeed === k ? "on" : "");
    const row = el("div", "row", panel);
    if (save.unlockedCosmetics.includes("cosmetic.postcard")) button(row, "Bưu thiếp", () => { closePanel(); showPostcard(); });
    button(row, "Đóng", closePanel);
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
    el("h4", "", panel).textContent = "Bàn ghép hoa đăng";
    for (const slot of ["frame", "offering", "word", "wish", "light"] as Slot[]) {
      const box = el("div", "slot", panel);
      el("span", "", box).textContent = SLOT_NAME[slot];
      const opts = el("div", "opts", box);
      if (slot !== "frame" && slot !== "light") button(opts, "Trống", () => { t.clear(slot); showTable(); }, t.draft[slot] === null ? "on" : "");
      for (const p of PARTS.filter((q) => q.slot === slot)) {
        const b = button(opts, p.name + (save.goldParts.includes(p.id) ? " ✦" : ""), () => { t.equip(p.id); showTable(); }, t.draft[slot] === p.id ? "on" : "");
        b.disabled = !save.unlockedParts.includes(p.id) || (slot === "wish" && !save.wish);
        if (b.disabled) b.title = slot === "wish" && save.unlockedParts.includes(p.id) ? "Viết lời ước ở Cây ước trước" : "Chưa có mảnh này";
      }
    }
    el("div", "preview", panel).textContent = describe(t.draft, save.wish);
    const row = el("div", "row", panel);
    button(row, "Hoàn tác", () => { t.undo(); showTable(); });
    button(row, "Huỷ", closePanel);
    button(row, "Xong", () => { t.commit(); table = null; panelKind = null; panel.classList.remove("on"); refreshTableModel(); persist(); toast(`Hoa đăng: ${describe(save.lantern, save.wish)}`); });
    panel.classList.add("on");
    refreshTableModel(t.draft);
  }
  /** A10: write a wish (plain text, at most 120 characters), hang it on the tree; the wish tag goes on the lantern. */
  function showWish() {
    if (panelKind) closePanel();
    const runId = host.begin("A10"); if (!runId) return;
    host.play(runId); wishRun = runId;
    panelKind = "wish"; panel.replaceChildren();
    el("h4", "", panel).textContent = "Cây ước";
    el("div", "count", panel).textContent = "Viết một lời ước. Nó sẽ theo hoa đăng ra sông lúc giao thừa.";
    const ta = el("textarea", "", panel); ta.maxLength = WISH_MAX; ta.value = save.wish ?? ""; ta.placeholder = "Cả nhà khoẻ mạnh, năm mới bình an…";
    const counter = el("div", "count", panel);
    const row = el("div", "row", panel);
    button(row, "Huỷ", closePanel);
    const hang = button(row, "Treo thẻ", () => {
      const w = hangWish(save, ta.value); if (!w || !wishRun) return;
      const id = wishRun; wishRun = null;
      host.finish(id, { outcome: "complete", completed: true });
      host.exit(id);
      if (save.unlockedParts.includes("wish.tag") && save.lantern.wish === null) { save.lantern = { ...save.lantern, wish: "wish.tag" }; }
      panelKind = null; panel.classList.remove("on"); refreshTableModel(); persist();
      toast(`Đã treo: “${w}”`);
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
  function drawReleased(fresh = false) {
    for (const f of floating) f.node.dispose(false, false);
    floating = save.released.map((r, i, all) => {
      const node = buildLantern(scene, r, { gold: save.goldParts, kit: opts.kit }); node.parent = root; node.scaling.setAll(1.8);   // readable from the camera
      const age = all.length - 1 - i;
      return { node, x0: AXIS.x + (age % 2 ? -1 : 1) * age * 1.4, z: bank0 - PIER.length - 2 - age * 1.6, phase: i * 1.7, born: fresh && age === 0 ? performance.now() / 1000 : -1e9 };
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
      toast("Sáng Mùng Một. Chúc mừng năm mới!");
      if (!save.unlockedCosmetics.includes(LIXI_COSMETIC)) { save.unlockedCosmetics.push(LIXI_COSMETIC); toast("Vịt lì xì cho bạn một phong bao đỏ"); }
      say("Mùng Một rồi! Vịt chúc bạn năm mới an khang. Bấm “Đêm mới” khi muốn làm thêm một chiếc đèn.");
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
  // fireflies over the pond: one sphere, thin instances
  const fly = CreateSphere("fest_firefly", { diameter: 0.07, segments: 2 }, scene); fly.material = fireflyMat; fly.parent = root; fly.isPickable = false; fly.alwaysSelectAsActiveMesh = true;   // thin instances: not culled by the base sphere's bounds
  const FLY_MAX = 60, flyBuf = new Float32Array(FLY_MAX * 16), flySeed = Array.from({ length: FLY_MAX }, (_, i) => ({ a: i * 2.4, r: 1 + (i * 0.37) % 3.2, h: 0.4 + (i * 0.53) % 1.6, s: 0.4 + (i * 0.13) % 0.5 }));
  fly.thinInstanceSetBuffer("matrix", flyBuf, 16, false);
  // markers over the activities not yet in the journal: a slowly turning gold diamond
  // (the kit's quest marker, one glowing mesh scaled to about 0.7 m: at 0.41 m it reads as one more lantern among the
  // rest; else a gold box turned on its corner)
  const markerModel = opts.kit?.get("env_quest_marker");
  const marker = markerModel ? (() => { const g = new Geo(); for (const q of markerModel.parts) g.add(q, Matrix.Scaling(1.7, 1.7, 1.7)); return g.mesh("fest_marker", scene, kitGlowMat); })()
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
      onClose: (finished) => { if (runId) host.exit(runId); if (!finished) toast(`Đã huỷ: ${ACTIVITY.get(id)!.name}`); runId = null; game = null; persist(); },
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
      case "A11": return startGame(id, (h) => openDrum(h, { ...common(), best: save.bestScores.A11 ?? null }));
      case "A13": {
        const c = nextConstellation(save.constellations, save.night.index);
        return startGame(id, (h) => openStars(h, { ...common(), constellation: c.id }), () => { if (!save.constellations.includes(c.id)) save.constellations.push(c.id); toast(`Đã nối ${c.name}`); });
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
          toast(st === "ready" ? "Muộn rồi, bà Tư đổi cho bạn một chiếc bánh đã chín!" : `Bánh đã vào nồi. Chín lúc ${formatClock(night.banhChungReadyAt!)}.`);
          persist();
        },
        onClose: (finished) => { if (!finished) toast("Đã huỷ: gói bánh"); game = null; },
      }, common());
      return;
    }
    if (state === "boiling") { toast(`Nồi bánh đang sôi, chín lúc ${formatClock(night.banhChungReadyAt!)}.`); return; }
    const runId = host.begin("A08"); if (!runId) return;
    host.play(runId); night.takeBanhChung();
    host.finish(runId, { outcome: "complete", completed: true }); host.exit(runId);
    toast("Vớt bánh chưng ra, thơm lừng!");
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
    if (e.code === "Escape" && run) { host.exit(run.runId); run = null; toast("Đã huỷ"); return; }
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
    return s === "boiling" ? `Nồi bánh chưng · chín lúc ${formatClock(night.banhChungReadyAt!)}` : s === "ready" ? "Lấy bánh chưng" : s === "taken" ? "Gói thêm một chiếc bánh" : "Gói bánh chưng";
  };
  const label = (n: Near) => {
    if (n === "table") return "Ghép hoa đăng";
    if (n === "A14") return "Thả hoa đăng";
    if (n === "A10") return save.wish ? "Sửa lời ước" : "Viết lời ước";
    if (n === "A08") return potLabel();
    if (n === "A11") { const m = lionAt(save.night.clockMin).mode; return m === "perform" ? "Đánh trống cùng đoàn lân" : m === "rest" ? "Gọi lân ra diễn" : GAME_VERB.A11; }
    if (n?.startsWith("dish:")) { const d = DISHES.find((q) => q.id === n.slice(5))!; return `Nếm ${d.name}${save.foodTasted.includes(d.id) ? " (lại)" : ""}`; }
    if (n && n in GAME_REACH) return GAME_VERB[n as GameAct];
    return n ? `${STAY[n as ActivityId]!.verb} · ${ACTIVITY.get(n as ActivityId)!.name}` : "";
  };
  const mtx = new Matrix();
  const tick = () => {
    const dt = Math.min(0.1, engine.getDeltaTime() / 1000), t = performance.now() / 1000;
    const st = player.state, pier = atPier(st.x, st.z, river.bankZ), calm = save.settings.reducedMotion;
    const out = night.tick({ dt, atPier: pier, paused: !!panelKind || !!game });
    for (const id of out.events) toast(`${night.label} · ${EVENTS.find((e) => e.id === id)?.name ?? id}`);
    if (out.events.includes("lion-parade")) say("Đoàn lân bắt đầu diễu hành từ Chợ Bến về Sân Hội!");
    if (out.phaseChanged && out.phase !== lastPhase) { lastPhase = out.phase; persist(); }
    if (out.holding && t - holdHint > 20) { holdHint = t; toast("23:45 · Ra bến (cuối trục) để đón giao thừa"); }
    if (out.midnight) toast(pier ? "Giao thừa! Thả hoa đăng (E)" : "Giao thừa!");

    // mood: the lights ease toward the mood's level (Mùng Một is brighter still)
    const m = moodAt(save.night.clockMin, save.night.midnightDone);
    if (m !== mood) { mood = m; toast(MOOD_TEXT[m]); if (m === "quiet") say(hintFor(save)); }
    moodK += ((mung1 ? 1.5 : MOOD_LIGHT[mood]) - moodK) * Math.min(1, dt * 0.8);
    for (const { l, base } of lights) l.intensity = base * moodK;

    // a staying run: stay put; walking off cancels (nothing recorded)
    if (run) {
      if (Math.hypot(st.x - run.x, st.z - run.z) > 1.5) { host.exit(run.runId); run = null; toast("Đã huỷ"); }
      else if (run.kit.update(dt)) {
        const r = run; run = null;
        if (r.dish) {
          const d = DISHES.find((q) => q.id === r.dish)!, tasted = taste(save, d.id);
          toast(`${d.name}: ngon! (đã nếm ${tasted.count}/${DISHES.length})`);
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
          toast(r.firstEver ? "Chiếc hoa đăng đầu tiên đã trôi ra sông" : "Hoa đăng đã trôi ra sông");
          if (save.lantern.wish && save.wish) toast(`Lời ước theo đèn: “${save.wish}”`);
          if (r.cosmetic) toast("Quà: khung ảnh Giao thừa");
          say("Chúc mừng năm mới! Đèn của bạn đang trôi trên sông kìa.");
          persist();
        }
        host.exit(countdown.runId);
        countdown = null; count.classList.remove("on");
      }
    }

    // the secret: still on the footbridge's top in the quiet hour, a golden carp leaps
    if (!save.secrets.includes(SECRETS[0].id) && !game && secretCarpOk(save.night.clockMin, st.x, st.z, BRIDGE_TOP) && player.gait.speed < 0.2) {
      secretStay += dt;
      if (secretStay >= SECRETS[0].stay) { save.secrets.push(SECRETS[0].id); carpT = 0; toast(`Bí mật: ${SECRETS[0].name}!`); persist(); }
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
      if (run) { el("span", "", actBtn).textContent = run.dish ? `Đang nếm ${DISHES.find((d) => d.id === run!.dish)!.name}` : STAY[run.id]!.verb; bar = el("i", "", el("span", "bar", actBtn)); }
      else if (near) { el("kbd", "", actBtn).textContent = "E"; el("span", "", actBtn).textContent = label(near); }
    }
    if (run && bar) bar.style.width = `${Math.round(run.kit.progress * 100)}%`;

    // HUD
    clock.textContent = night.label;
    phaseEl.textContent = `${mung1 ? "Mùng Một" : PHASES.find((p) => p.id === night.phase)?.name ?? "Năm mới"} · ${ZONE_NAME[zoneAt(st.x, st.z, river.bankZ)]}`;
    const p = pips(save.lantern);
    [p.frame, p.offering, p.message, p.light].forEach((on, i) => pipEls[i].classList.toggle("on", on));
    journalBtn.textContent = `Sổ Tết ${save.completedActivityIds.length}/${TOTAL}`;
    skipBtn.hidden = !night.canSkip;
    nextBtn.hidden = !save.night.midnightDone;
    mungBtn.hidden = !save.night.midnightDone || mung1;
    tableBtn.hidden = Math.hypot(st.x - HUB.c[0], st.z - HUB.c[1]) > HUB.r + 2 && panelKind !== "table";

    // the lantern on the table turns slowly; the ones on the water bob and drift; the sky lanterns rise
    if (tableModel) tableModel.rotation.y = t * (calm ? 0.15 : 0.4);
    for (const f of floating) {
      const age = t - f.born, out01 = Math.min(1, Math.max(0, age / 6));
      const x = f.x0 + Math.sin(t * 0.07 + f.phase) * 2 + 0.15 * Math.sin(t * 0.5 + f.phase);
      const z = f.born > 0 && out01 < 1 ? bank0 - PIER.length + (f.z - bank0 + PIER.length) * out01 : f.z;
      f.node.position.set(x, 0.02 + 0.04 * Math.sin(t * 1.3 + f.phase), z);
      f.node.rotation.y = 0.2 * Math.sin(t * 0.4 + f.phase);
    }
    for (const s of sky) {
      const a = Math.max(0, t - s.t0);
      s.m.position.set(s.x + Math.sin(a * 0.3 + s.x) * 1.5, 1 + Math.min(60, a * s.v), s.z - a * 0.2);
      s.m.isVisible = t > s.t0;
    }
    // the lion: walks its route by the clock, dances in the yard, lies down to rest
    const L = lionAt(save.night.clockMin), amp = calm ? 0.3 : 1;
    const hop = L.mode === "perform" ? Math.abs(Math.sin(t * 5.4)) * 0.35 * amp : L.mode === "parade" ? Math.abs(Math.sin(t * 7)) * 0.08 * amp : 0;
    lion.position.set(L.x, hop + (L.mode === "rest" ? -0.25 : 0), L.z);
    lion.rotation.y = L.heading + (L.mode === "perform" ? Math.sin(t * 1.3) * 0.6 * amp : 0);
    lionHead.rotation.set(L.mode === "rest" ? 0.25 : Math.sin(t * (L.mode === "perform" ? 6 : 2)) * 0.18 * amp, Math.sin(t * 1.7) * 0.3 * amp, 0);
    if (tail) tail.rotation.y = Math.sin(t * 4) * 0.5 * amp;
    legs.forEach((l, i) => { l.rotation.x = L.mode === "parade" || L.mode === "perform" ? Math.sin(t * 9 + (i % 2) * Math.PI) * 0.5 * amp : 0; l.setEnabled(L.mode !== "rest"); });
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
      if (panelKind) closePanel();
      scene.onBeforeRenderObservable.removeCallback(tick);
      removeEventListener("keydown", onKey, true);
      removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onHide);
      for (const { l, base } of lights) l.intensity = base;
      player.setGround(null);
      river.obstacles.push(...cleared);
      for (const e of [hud, actBtn, toasts, count, panel, fade, style]) e.remove();
      clearSkyLanterns();
      root.dispose(false, false);
      for (const m of [skyMat, skyKitMat, glowMat, fireflyMat, kitMat, kitGlowMat, carpMat, emberMat, ...Object.values(mats)]) m.dispose();
      disposeLanternMaterials(scene);
    },
  };
  if (import.meta.env.DEV) (window as unknown as { __festival: typeof api }).__festival = api;
  return api;
}
export type Festival = ReturnType<typeof createFestival>;
