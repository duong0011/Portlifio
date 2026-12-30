import { PROFILE, EXPERIENCE, SKILLS, EDUCATION, PLAYABLES, video, clipPoster } from "../data/content.js";
import { HOTSPOTS, SHORT } from "./hotspots.js";
import { painters } from "./painters.js";
import { sfx, setSound, wakeSound } from "./sound.js";
import { World } from "../world/world";
import { BOOTH_GROUND, createFair, SPOTS } from "../world/fair";
import { openMiniGame, closeMiniGame, loadBest } from "./minigames.js";
import { createLookLock, createLookHint } from "../world/pointerLock";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHover = matchMedia("(hover: hover)").matches;

/* ------------------------------------------------------------------ DATA */

const EXPLORABLE = ["duong", "badge-supercent", "badge-iit", "badge-maru", "bookshelf", "education", "phone",
  ...PLAYABLES.map((p) => "play-" + p.slug)];

/* ------------------------------------------------------------------ STATE */

const KEY = "ttd-game-v1";
const fresh = () => ({ seen: [], intro: false, muted: false, labels: true, greeted: [] });
let state = (() => {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return fresh(); }
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } };
const has = (arr, v) => state[arr].includes(v);

let currentPanel = null;
let selectedId = null;

/* ------------------------------------------------------------------ 3D WORLD */

const canvas = $("#world"), labelsEl = $("#labels"), layer = $("#layer"), fade = $("#fade");
const world = new World(canvas, painters);
if (import.meta.env.DEV) window.__world = world;
const worldState = () => ({ seen: state.seen });
const syncWorld = () => world.sync(worldState());
const mobileView = () => innerWidth < innerHeight;

world.knows = (id) => id in HOTSPOTS;   // GLB nodes the portfolio no longer uses stay plain props
world.onActivate = (id) => activate(id);
world.onMiss = () => dismiss();

// Small things you can pick up get the Item Inspection close-up; everything else that stays put gets a camera zoom.
const PICK = new Set(["badge-supercent", "badge-iit", "badge-maru", "phone"]);
const PORTAL = new Set(["door", "window", "exit"]);
// zoom-in directions (object → camera) where the default view fails: Duong swivels his chair round to face this one
// (world.hello), and the printer cart stands in front of the bookshelf's lower-left shelves
const VIEW = { duong: [0.42, 0.32, 1], bookshelf: [0.4, 0.35, 1] };
world.viewOf = (id) => VIEW[id] ?? null;
world.kindOf = (id) => PICK.has(id) ? "pick" : PORTAL.has(id) ? "portal" : id === "duong" ? "person" : "zoom";
// close-ups centre the object in what the panel leaves free (right column on desktop, top part on phones)
world.freeRect = () => {
  // below the top HUD and the close-up pill, above the bottom HUD
  const W = innerWidth, H = innerHeight, top = W <= 720 ? 92 : 104, bottom = 84;
  if (panel.hidden) return { left: 0, top, width: W, height: H - top - bottom };
  // the panel slides in: use its settled size (offset sizes ignore the slide-in transform)
  if (W <= 720) return { left: 0, top, width: W, height: Math.max(140, H - panel.offsetHeight - top - 8) };
  return { left: 0, top, width: Math.max(200, W - 14 - panel.offsetWidth - 12), height: H - top - bottom };
};
const inspectBar = document.createElement("div");
inspectBar.id = "inspect-bar";
inspectBar.hidden = true;
inspectBar.innerHTML = `<span class="ib-tip"></span><button class="chip ib-back"></button>`;
document.body.appendChild(inspectBar);
world.onMode = (m) => {
  if (m === "focus") sfx("glide");
  if (m === "room" && document.body.dataset.mode === "inspect") sfx("place");   // back on its spot
  document.body.dataset.mode = m;
  inspectBar.hidden = m !== "inspect" && m !== "focus";
  const coarse = matchMedia("(pointer: coarse)").matches;
  inspectBar.querySelector(".ib-tip").textContent = m === "inspect" ? (coarse ? "Drag to turn it" : "Drag to turn it · scroll to bring it closer") : "";
  inspectBar.querySelector(".ib-back").textContent = m === "inspect" ? "Put it back" : "← Step back";
};
inspectBar.querySelector(".ib-back").addEventListener("click", () => dismiss());
/** Out of a close-up: the item goes back to its spot, the camera back to the room view. */
function leaveCloseUp() { world.settle(); world.hello(false); }
/** The visitor closes what is open (✕, Esc, a click beside it). */
function dismiss() {
  if (currentPanel || world.closeup?.mode === "focus") sfx("close");
  closePanel();
  leaveCloseUp();
}
// a held thing rustles as it is turned (closeup.ts does the turning)
let turning = null;
canvas.addEventListener("pointerdown", (e) => { turning = world.closeup?.mode === "inspect" ? { x: e.clientX, y: e.clientY } : null; });
addEventListener("pointermove", (e) => {
  if (!turning || Math.hypot(e.clientX - turning.x, e.clientY - turning.y) < 70) return;
  turning = { x: e.clientX, y: e.clientY };
  sfx("turn");
});
["pointerup", "pointercancel"].forEach((ev) => addEventListener(ev, () => { turning = null; }));
world.onHover = (id) => {
  if (id && canHover) sfx("hover");
  labelEls.forEach((d, k) => d.classList.toggle("near", k === id));
  if (canHover) world.preview(id?.startsWith("play-") ? id.slice(5) : null);
};

/* ------------------------------------------------------------------ SCENES */

let sceneName = null, going = null;
/** The Tết fair's game booths on the field (world/fair.ts); null in the other rooms. */
let fair = null;
// The field is Tết Bên Sông (GDD v2, src/festival): the festival's map (festival/stage.ts) and its night, loaded as their
// own chunk when the field opens. ?blockout shows the grey block-out with its measuring panel instead of the stage (a dev
// tool); ?nofestival leaves the field as it was (the fair alone).
const QUERY = new URLSearchParams(location.search);
const BLOCKOUT = QUERY.has("blockout");
const FESTIVAL = !QUERY.has("nofestival");
// The studio's window and the menu lead to the field, Tết Bên Sông (Owen, 2026-12-26: back in the window; Abyss Harvest
// plays in the Arcade's cabinet and from the menu). ?tet starts in it.
const TET = QUERY.has("tet") || BLOCKOUT;
let blockout = null, stage = null, festival = null;
// with the festival the fishing spot gives way to the lantern pier (GDD v2: "chỗ câu cá chuyển thành bến hoa đăng"), and
// the fair's darts and ring toss booths play the festival's A03 and A04
if (FESTIVAL) { const i = SPOTS.findIndex((s) => s.id === "fishing"); if (i >= 0) SPOTS.splice(i, 1); }
const FESTIVAL_BOOTH = { darts: "A03", rings: "A04" };
/** The fair's other booths, by name on the festival's minimap. */
const FAIR_NAME = { sack: "Sack Race", pot: "Smash the Pot" };
/** Where the player stands at a fair booth (fair.ts: spread over the meadow), for the festival's markers and map. */
const boothAt = (id) => { const p = fair?.spot(id); return p ? [p.x, p.z] : null; };
/** What the fade says while a room loads. The field, Tết Bên Sông, has none: its dusk sky alone (Owen, 2026-12-29). */
const LOADING = { studio: "Loading the studio…", arcade: "Loading the arcade…", field: "" };

async function go(name) {
  // mouse look (world/pointerLock.ts): let go of it on the way out of the field; the field picked again while there
  // (the menu's Tết Bên Sông) looks around again
  if (name !== "field") look.release();
  else if (name === sceneName) look.resume();
  if (name === sceneName || going) return;
  // every room change after the first load is a trip: fly up to the way out (the studio's window to the field, its door
  // to the arcade, the arcade's exit; the field pushes into the grass), a fade in that portal's colours (dusk sky for
  // the field, the door's night purple between studio and arcade), then arrive close up at the way in and pull back.
  // Menu and "go" buttons take the same trip as clicking the door. Reduced motion: no flight, a plain cut (game.css).
  const from = sceneName, trip = !!from;
  const sky = from === "field" || name === "field";
  if (trip) sfx(sky ? "whoosh" : "door");
  closePanel();
  if (dlg.open) closePlayer();
  closeMiniGame();
  // asked for now, inside the click that goes to the field: the browser grants the lock only in a user gesture, and the
  // field takes seconds to load (refused: the next click on the canvas takes it)
  if (name === "field") look.lock();
  fair?.dispose(); fair = null;
  festival?.dispose(); festival = null;
  stage?.dispose(); stage = null;
  blockout?.dispose(); blockout = null;
  world.grass?.setClear?.([]);
  world.grass?.setPaths?.([]);
  let slow = 0;
  going = (async () => {
    if (trip) { await world.settle(); await world.leaveFor(name); }
    fade.className = !trip ? "on" : sky ? "on sky" : "on door";
    fade.textContent = trip ? "" : LOADING[name];
    if (trip) slow = setTimeout(() => { fade.textContent = LOADING[name]; }, 900);
    await new Promise((r) => setTimeout(r, reduced || !trip ? 0 : sky ? 420 : 360));
    await world.enter(name, worldState());
  })();
  try { await going; } finally { going = null; clearTimeout(slow); }
  sceneName = name;
  document.body.dataset.room = name;
  layer.innerHTML = "";
  if (name === "field") {
    buildField();
    if (world.player && world.river && world.kit) fair = createFair(world.scene, world.camera, world.player, world.river, world.kit, (id) => {
      if (festival && FESTIVAL_BOOTH[id] && festival.play(FESTIVAL_BOOTH[id])) return;   // the festival's darts and ring toss
      sfx("open"); openMiniGame(id);
    });
    if (import.meta.env.DEV) window.__fair = fair;
    if ((FESTIVAL || BLOCKOUT) && world.player && world.river) {
      const at = sceneName, here = () => sceneName === at && world.room === "field";
      const staged = BLOCKOUT
        ? import("../world/blockout").then(({ createBlockout }) => { if (here()) blockout = createBlockout(world.scene, world.camera, world.river, world.player, world.grass); })
        : import("../festival/stage").then(({ createStage }) => { if (here()) stage = createStage(world.scene, world.river, { ownBooths: false, kit: world.kit, player: world.player }); });
      staged.then(() => Promise.all([import("../festival/festival"), import("../festival/layout"), import("../festival/quests")])).then(([{ createFestival }, { GRASS_CLEAR }, { DIRT }]) => {
        if (!here()) return;
        world.grass?.setClear(GRASS_CLEAR);   // the canal and the pond: no grass or soil over the sunken water
        // no blades on the dirt paths, the trodden earth before the fair's booths, the bare earth of the exploration places (quests.ts DIRT)
        // (the grass draws 40 at most)
        world.grass?.setPaths?.([...(stage?.paths ?? []), ...BOOTH_GROUND, ...DIRT]);
        const booths = {};
        for (const [id, act] of Object.entries(FESTIVAL_BOOTH)) { const b = boothAt(id); if (b) booths[act] = b; }
        // A13's first-person sky: where the fireworks burst, the mouse look (captured while it is on)
        festival = createFestival(world.scene, world.river, world.player, { say: (t) => speak(esc(t)), booths, kit: world.kit,
          stargaze: { sky: world.sky, look },
          // the minimap: the dirt paths, and the fair's booths that play the arcade's own games (done once played)
          map: { paths: stage?.paths ?? [], fair: () => { const best = loadBest(); return SPOTS.filter((s) => !FESTIVAL_BOOTH[s.id]).map((s) => ({ id: s.id, name: FAIR_NAME[s.id] ?? s.verb, at: boothAt(s.id), done: (best[s.id] ?? 0) > 0 })).filter((s) => s.at); } } });
        world.relight();   // the stage's and the festival's own meshes take the field's light, and their lanterns give theirs
        if (import.meta.env.DEV) window.__festival = festival;
      });
    }
  }
  $("#btn-back").hidden = name === "studio";
  renderLabels();
  fade.classList.remove("on");
  if (from) world.arriveFrom(from);
  greet(name);
}

function greet(name) {
  if (name === "studio" || has("greeted", name)) return;
  if (name === "field" && mobileView()) return;
  state.greeted.push(name); save();
  setTimeout(() => speak(name === "arcade"
    ? "Seven playable ads Duong built in Unity, and his own game Abyss Harvest in the middle. Click one to watch it; his game has a Play button beside its video."
    : "Tonight is Tết Bên Sông. Walk with W A S D, make a paper lantern at the fair and set it on the river at midnight!"), 450);
}

const hint = $(".drag-hint");
if (hint && !TET) hint.textContent += matchMedia("(pointer: coarse)").matches ? " · pinch to zoom" : " · scroll to zoom";   // the studio
canvas.addEventListener("pointerdown", () => hint?.classList.add("gone"), { once: true });
setTimeout(() => hint?.classList.add("gone"), 9000);

/* ------------------------------------------------------------------ LABELS */

const BELOW = new Set(["badge-iit"]);
// no name tag on the window: it stays clickable (outline, hover) and the menu lists its game, Tết Bên Sông
const NO_LABEL = new Set(["window"]);
const labelEls = new Map();

function labelClass(id, d) {
  const seen = EXPLORABLE.includes(id) && has("seen", id);
  d.classList.toggle("seen", seen);
  d.classList.toggle("fresh", !has("seen", id) && id !== "exit");
  d.classList.toggle("selected", id === selectedId);
}
function renderLabels() {
  labelsEl.innerHTML = "";
  labelEls.clear();
  for (const id of world.hotspots.keys()) {
    if (!HOTSPOTS[id] || NO_LABEL.has(id)) continue;
    const d = document.createElement("button");
    d.className = "lbl";
    d.dataset.id = id;
    d.textContent = SHORT[id] || HOTSPOTS[id];
    d.title = HOTSPOTS[id];
    d.setAttribute("aria-label", HOTSPOTS[id]);
    d.style.visibility = "hidden";
    d.addEventListener("click", () => activate(id));
    d.addEventListener("pointerenter", () => { if (canHover) sfx("hover"); if (canHover && id.startsWith("play-")) world.preview(id.slice(5)); });
    d.addEventListener("pointerleave", () => world.preview(null));
    labelClass(id, d);
    labelsEl.appendChild(d);
    labelEls.set(id, d);
  }
}
function refreshLabels() { labelEls.forEach((d, id) => labelClass(id, d)); }

// called every frame with each hotspot's anchor on screen; labels that overlap get nudged apart
world.onLabels = (pos) => {
  const boxes = [];
  for (const [id, d] of labelEls) {
    const p = pos.get(id);
    if (!p || !p.visible) { d.style.visibility = "hidden"; continue; }
    const w = d.offsetWidth, h = d.offsetHeight;
    // try spots close to the object first (above, below, beside), then stack upward; first free spot wins
    const cx = p.x - w / 2, up = p.y - h - 8, down = p.y + 8, side = w * 0.6, far = w * 1.1;
    const spots = BELOW.has(id)
      ? [[cx, down], [cx, up], [cx - side, down], [cx + side, down], [cx, down + h + 4], [cx - far, down], [cx + far, down], [cx - side, up], [cx + side, up]]
      : [[cx, up], [cx - side, up], [cx + side, up], [cx, down], [cx, up - h - 4], [cx - side, down], [cx + side, down], [cx, up - 2 * (h + 4)],
         [cx - far, up], [cx + far, up], [cx - side, up - h - 4], [cx + side, up - h - 4]];
    const fit = ([sx, sy]) => [Math.round(Math.max(6, Math.min(innerWidth - w - 6, sx))), Math.round(Math.max(64, sy))];
    // overlap area with the labels already placed, counting a 6 px gap around each
    const clash = ([x, y]) => boxes.reduce((a, b) => a + Math.max(0, Math.min(x + w, b.x + b.w) - Math.max(x, b.x) + 6) * Math.max(0, Math.min(y + h, b.y + b.h) - Math.max(y, b.y) + 6), 0);
    // still crowded (11 labels on a phone): a wider ring of rows and columns around the object
    for (const dy of [up - h - 4, down + h + 4, up - 2 * (h + 4), down + 2 * (h + 4), up - 3 * (h + 4)])
      for (const dx of [0, -side, side, -far, far]) spots.push([cx + dx, dy]);
    const fitted = spots.map(fit);
    const [x, y] = fitted.find((s) => clash(s) === 0) ?? fitted.reduce((a, s) => (clash(s) < clash(a) ? s : a));
    boxes.push({ x, y, w, h });
    d.style.transform = `translate(${x}px, ${y}px)`;
    d.style.visibility = "visible";
  }
};

function markSeen(id) {
  if (has("seen", id)) return;
  state.seen.push(id); save();
  renderProgress();
  refreshLabels();
  syncWorld();
}

/** What each thing in the studio sounds like when clicked (sound.js); the arcade's cabinets keep their button blip. */
const OBJECT_SOUND = {
  duong: "chair", "badge-supercent": "badge", "badge-iit": "badge", "badge-maru": "badge", bookshelf: "book",
  education: "frame", phone: "phone", printer: "printer", door: "latch", window: "latch", exit: "latch",
};
function activate(id) {
  sfx(OBJECT_SOUND[id] ?? "click");
  if (!has("seen", id) && !EXPLORABLE.includes(id)) markSeen(id);

  if (id.startsWith("play-")) {
    // walk up to the cabinet, then the video
    const p = PLAYABLES.find((x) => "play-" + x.slug === id);
    world.preview(null);
    // a beat at the cabinet before the video covers it
    return world.focus(id).then(() => new Promise((r) => setTimeout(r, reduced ? 0 : 220)))
      .then(() => { if (world.closeup?.current === id) openPlayer(p); });
  }
  if (id.startsWith("badge-")) {
    openPanel("exp:" + id.slice(6));
    return world.inspect(id);
  }
  switch (id) {
    case "duong":
      // he swivels round and stands up (world.hello); once he is up, the camera reframes him standing
      openPanel("about");
      world.hello(true);
      return world.focus(id).then(() => setTimeout(() => { if (world.closeup?.current === id) world.focus(id); }, 1000));
    case "bookshelf": openPanel("skills"); return world.focus(id);
    case "education": openPanel("education"); return world.focus(id);
    case "phone": openPanel("contact"); return world.inspect(id);
    case "door": return go("arcade");
    case "window": return go("field");
    case "exit": return go("studio");
    case "printer":
      closePanel();
      window.open(PROFILE.cv, "_blank", "noopener");   // inside the click, or popup blockers stop it
      world.focus(id);
      return speak("Brrrr… printed. Duong's CV opened in a new tab.");
  }
}

/* ------------------------------------------------------------------ ARCADE PLAYER */

const dlg = $("#player"), pv = $("#player-video");
function openPlayer(p) {
  world.preview(null);
  markSeen("play-" + p.slug);
  pv.src = video(p.slug);
  pv.poster = clipPoster(p);
  dlg.classList.toggle("is-wide", !!p.wide);
  dlg.classList.toggle("has-game", !!p.game);
  $("#player-play").hidden = !p.game;
  $("#player-title").textContent = p.title;
  $("#player-desc").textContent = p.desc;
  dlg.showModal();
  sfx("open");
  pv.play().catch(() => {});
}
function stopPlayer() { pv.pause(); pv.removeAttribute("src"); pv.load(); dlg.close(); }
function closePlayer() { sfx("close"); stopPlayer(); leaveCloseUp(); }
$("#player-play").addEventListener("click", () => { stopPlayer(); openGame(); });   // still up at its cabinet: straight in
dlg.querySelector(".close").addEventListener("click", closePlayer);
dlg.addEventListener("click", (e) => { if (e.target === dlg) closePlayer(); });
pv.addEventListener("contextmenu", (e) => e.preventDefault());   // no "Save video as…"
dlg.addEventListener("cancel", (e) => { e.preventDefault(); closePlayer(); });

/* ------------------------------------------------------------------ ABYSS HARVEST (its Arcade cabinet, the menu) */

// The game's own web build, encrypted (public/games/abyss-harvest; its loader plays only inside this open dialog), in a
// dialog over the whole screen, sized like a phone on it (game.css). The frame exists only while it is open, so closing it stops the game's sound and drawing; the 3D
// room behind it pauses meanwhile. The way there and back is the walk up to its cabinet in the Arcade; from the studio's
// menu, the flight to the Arcade's door.
const gameDlg = $("#game"), CABINET = "play-abyss-harvest";
async function openGame() {
  if (going || gameDlg.open) return;
  const arcade = sceneName === "arcade";
  sfx(arcade ? "open" : "door");
  closePanel();
  going = (async () => {
    if (world.closeup?.current !== CABINET) {
      await world.settle();
      await (arcade ? world.focus(CABINET) : world.leaveFor("arcade"));
    }
    fade.textContent = "";
    fade.className = "on door";
    await new Promise((r) => setTimeout(r, reduced ? 0 : 420));
  })();
  try { await going; } finally { going = null; }
  markSeen(CABINET);
  const frame = document.createElement("iframe");
  frame.title = "Abyss Harvest";
  frame.allow = "autoplay; fullscreen; gamepad; screen-wake-lock";
  frame.src = "games/abyss-harvest/index.html";
  frame.addEventListener("load", () => frame.contentWindow?.focus());   // the keys go to the game
  $("#game-stage").replaceChildren(frame);
  clearTimeout(bubbleTimer); bubble.hidden = true;
  gameDlg.showModal();
  world.paused = true;
}
function closeGame() {
  sfx("close");
  $("#game-stage").replaceChildren();
  gameDlg.close();
  world.paused = false;
  fade.classList.remove("on");
  if (sceneName === "arcade") leaveCloseUp(); else world.arriveFrom("arcade");
}
$("#game-back").addEventListener("click", closeGame);
gameDlg.addEventListener("cancel", (e) => { e.preventDefault(); closeGame(); });

/* ------------------------------------------------------------------ FIELD */

function buildField() {
  world.onGrassStats = () => {};   // the field is the Tết Bên Sông game now: no grass-shader stats panel over it
}

/* ------------------------------------------------------------------ PROGRESS + HINTS */

function renderProgress() {
  const n = EXPLORABLE.filter((id) => has("seen", id)).length;
  $("#progress").innerHTML = `<b>Explored ${n}/${EXPLORABLE.length}</b><br>Open menu ›`;
}

const HINTS = [
  ["duong", "Click Duong at the desk to meet him."],
  ["badge-supercent", "The badges on the corkboard are Duong's jobs. Start with Supercent."],
  ["play-pizza-ready", "Go through the Arcade door: seven playable ads Duong built, and his own game."],
  ["bookshelf", "The bookshelf holds Duong's skills."],
  ["badge-iit", "Two more badges on the corkboard: IIT and Maru Studio."],
  ["badge-maru", "One badge left on the corkboard: Maru Studio."],
  ["education", "The diploma on the wall is Duong's degree."],
  ["phone", "The phone on the desk has Duong's email."],
];
function hintText() {
  if (festival) return esc(festival.hint());   // in the festival, Vịt helps with the lantern
  const next = HINTS.find(([id]) => !has("seen", id));
  if (next) return next[1];
  const play = PLAYABLES.find((p) => !has("seen", "play-" + p.slug));
  if (play) return `Still unwatched in the Arcade: ${play.title}.`;
  return "You've seen everything. Go through the window to play Tết Bên Sông, or grab the CV from the printer.";
}

/* ------------------------------------------------------------------ PANEL */

const panel = $("#panel"), panelBody = $("#panel-body");

function expHTML(x) {
  return `<dl class="meta-row"><dt>Role</dt><dd>${esc(x.role)}</dd><dt>When</dt><dd>${esc(x.when)}</dd></dl>
    <section class="comp"><h3>Highlights <i>(Script)</i></h3><ul>
      ${x.points.map(([t, d]) => `<li><b>${esc(t)}</b>${esc(d)}</li>`).join("")}
    </ul></section>`;
}

const PANELS = {
  about: () => [PROFILE.name, `
    <dl class="meta-row">
      <dt>Tag</dt><dd>${PROFILE.role}</dd><dt>Layer</dt><dd>${PROFILE.focus}</dd>
      <dt>Based in</dt><dd>${PROFILE.location}</dd><dt>Experience</dt><dd>${PROFILE.years}</dd>
      <dt>Speaks</dt><dd>English, Russian (fluent)</dd>
    </dl>
    <section class="comp"><h3>Summary <i>(Script)</i></h3><p>${esc(PROFILE.summary)}</p></section>
    <section class="comp"><h3>Proudest frame-time win</h3>
      <p>A field of thousands of rice plants rebuilt with Data-Oriented Design, chunked meshes and a sway shader, which raised the frame rate on mid-range phones.</p>
    </section>
    <div class="panel-actions"><a class="btn primary" href="${PROFILE.cv}" target="_blank" rel="noopener">Open CV (PDF)</a><a class="btn" href="mailto:${PROFILE.email}">Email</a></div>`],
  skills: () => ["Skills", SKILLS.map((s) => `<section class="comp"><h3>${esc(s.title)}</h3><p class="chips">${s.items.map((i) => `<span>${esc(i)}</span>`).join("")}</p></section>`).join("")],
  education: () => ["Education", `
    <div class="doll"><small>Degree</small>${esc(EDUCATION.degree)}</div>
    <div class="doll"><small>University</small>${esc(EDUCATION.school)}</div>
    <div class="doll"><small>City</small>${esc(EDUCATION.city)}</div>
    <div class="doll"><small>GPA</small><em style="color:var(--accent);font-style:normal;font-weight:700">${esc(EDUCATION.gpa)}</em></div>
    <section class="comp"><h3>Languages</h3><p>Fluent in English and Russian. Code in C# and C++.</p></section>`],
  contact: () => ["Contact", `
    <p style="color:#c3c9d6;margin:0 0 6px">${esc(PROFILE.openTo)}</p>
    <a class="big-mail" href="mailto:${PROFILE.email}">${PROFILE.email}</a>
    <div class="panel-actions">
      <a class="btn primary" href="mailto:${PROFILE.email}">Write an email</a>
      <button class="btn" id="copy-mail">Copy address</button>
      <a class="btn" href="${PROFILE.cv}" target="_blank" rel="noopener">CV (PDF)</a>
    </div>
    <section class="comp" style="margin-top:16px"><h3>Based in</h3><p>${PROFILE.location} · works remote-friendly.</p></section>`],
  menu: () => ["What's in this portfolio", menuHTML()],
};

function row(attrs, title, sub, seenId) {
  const done = seenId && has("seen", seenId);
  return `<button class="dir-row" ${attrs}><span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span><i>${done ? "✓" : "›"}</i></button>`;
}
const ADS = PLAYABLES.filter((p) => !p.game);
function menuHTML() {
  return `<div class="dir-quick">
      <button class="dir-q" data-go="arcade"><b>▶ Arcade</b><small>${ADS.length} videos, 1 game</small></button>
      <button class="dir-q" data-go="field"><b>🏮 Tết Bên Sông</b><small>3D game</small></button>
      <button class="dir-q" data-href="${PROFILE.cv}"><b>CV</b><small>PDF</small></button>
      <button class="dir-q" data-open="contact"><b>Contact</b><small>Email</small></button>
    </div>
    <section class="comp"><h3>Playable ads <i>(${ADS.length} videos)</i></h3>
      ${ADS.map((p) => row(`data-play="${p.slug}"`, p.title, "Watch the video", "play-" + p.slug)).join("")}
    </section>
    <section class="comp"><h3>About</h3>
      ${row('data-open="about"', "About Duong", "Summary, location, languages", "duong")}
      ${row('data-open="contact"', "Contact", PROFILE.email, "phone")}
      ${row(`data-href="${PROFILE.cv}"`, "CV (PDF)", "Opens in a new tab")}
    </section>
    <section class="comp"><h3>Experience</h3>
      ${EXPERIENCE.map((x) => row(`data-open="exp:${x.id}"`, x.company, `${x.role} · ${x.when}`, "badge-" + x.id)).join("")}
    </section>
    <section class="comp"><h3>Skills & education</h3>
      ${row('data-open="skills"', "Skills", "Unity, C#, shaders, optimization, tools", "bookshelf")}
      ${row('data-open="education"', "Education", `${EDUCATION.school} · GPA ${EDUCATION.gpa}`, "education")}
    </section>
    <section class="comp"><h3>Game</h3>
      ${row('data-go="field"', "Tết Bên Sông", "A riverside Tết village at dusk, played in your browser")}
      ${row("data-game", "Abyss Harvest", "My survivor-like game, played in your browser", CABINET)}
    </section>
    <button class="reset" id="reset">Reset explored marks</button>`;
}

function openPanel(kind) {
  let title, html;
  if (kind.startsWith("exp:")) {
    const x = EXPERIENCE.find((e) => e.id === kind.slice(4));
    [title, html] = [x.company, expHTML(x)];
    markSeen("badge-" + x.id);
  } else {
    [title, html] = PANELS[kind]();
    const seenId = { about: "duong", skills: "bookshelf", education: "education", contact: "phone" }[kind];
    if (seenId) markSeen(seenId);
  }
  if (currentPanel !== kind) sfx("panel");
  currentPanel = kind;
  clearTimeout(bubbleTimer); bubble.hidden = true;
  document.body.classList.add("panel-open");
  selectedId = { about: "duong", skills: "bookshelf", education: "education", contact: "phone" }[kind]
    || (kind.startsWith("exp:") ? "badge-" + kind.slice(4) : null);
  world.setSelected(selectedId);
  refreshLabels();
  $("#panel-title").textContent = title;
  panelBody.innerHTML = html;
  panelBody.scrollTop = 0;
  panel.hidden = false;
  panel.querySelector(".panel-close").focus({ preventScroll: true });
}
function closePanel() {
  if (!currentPanel) return;
  leaveCloseUp();
  panel.hidden = true;
  currentPanel = null;
  document.body.classList.remove("panel-open");
  selectedId = null;
  world.setSelected(null);
  refreshLabels();
}
panel.querySelector(".panel-close").addEventListener("click", () => { dismiss(); look.resume(); });

panelBody.addEventListener("click", (e) => {
  const t = e.target;
  const r = t.closest(".dir-row, .dir-q");
  if (r?.dataset.open) { leaveCloseUp(); return openPanel(r.dataset.open); }
  if (r?.hasAttribute("data-game")) return openGame();
  if (r?.dataset.go) { closePanel(); return go(r.dataset.go); }
  if (r?.dataset.href) { window.open(r.dataset.href, "_blank", "noopener"); return; }
  if (r?.dataset.play) { closePanel(); return openPlayer(PLAYABLES.find((p) => p.slug === r.dataset.play)); }
  if (t.closest("[data-go]")) { const to = t.closest("[data-go]").dataset.go; closePanel(); return go(to); }
  if (t.id === "copy-mail") {
    navigator.clipboard?.writeText(PROFILE.email).then(() => { sfx("copy"); t.textContent = "Copied ✓"; }, () => { t.textContent = PROFILE.email; });
    return;
  }
  if (t.id === "reset") {
    if (!confirm("Clear the explored marks?")) return;
    const muted = state.muted;
    state = { ...fresh(), intro: true, muted };
    save();
    closePanel();
    renderProgress(); syncWorld(); refreshLabels();
    speak("Fresh start. Everything glows amber again.");
  }
});

/* ------------------------------------------------------------------ DUCKIE */

const bubble = $("#bubble"), duck = $("#duckie");
let bubbleTimer = 0, bubbleAction = null;
function speak(html, { who = "Duckie", action = null, ms = 0, quiet = false } = {}) {
  clearTimeout(bubbleTimer);
  bubbleAction = action;
  bubble.innerHTML = `<b>${who}</b>${html}${action ? `<br><button class="bubble-btn">${esc(action.label)}</button>` : ""}`;
  bubble.hidden = false;
  if (who === "Duckie") {
    if (!quiet) sfx("quack");
    duck.classList.remove("hop"); void duck.offsetWidth; duck.classList.add("hop");
  }
  const text = bubble.textContent.length;
  bubbleTimer = setTimeout(() => { bubble.hidden = true; }, ms || Math.min(14000, 4000 + text * 45));
}
bubble.addEventListener("click", (e) => {
  if (e.target.closest(".bubble-btn") && bubbleAction) { const fn = bubbleAction.fn; bubble.hidden = true; fn(); }
});
duck.addEventListener("click", () => speak(hintText()));

let idleTimer = 0;
function poke() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (currentPanel || dlg.open || gameDlg.open || intro.open || !bubble.hidden || going) return;
    speak(hintText(), { quiet: true });   // nobody asked: no quack
  }, 15000);
}
["pointerdown", "keydown"].forEach((ev) => addEventListener(ev, poke, { passive: true }));

/* ------------------------------------------------------------------ HUD */

$("#btn-back").addEventListener("click", () => go("studio"));
$("#btn-contact").addEventListener("click", () => openPanel("contact"));
$("#btn-menu").addEventListener("click", () => openPanel("menu"));
$("#progress").addEventListener("click", () => openPanel("menu"));
document.body.classList.add("show-hs");
const soundBtn = $("#btn-sound");
function paintSound() {
  soundBtn.setAttribute("aria-pressed", String(!state.muted));
  soundBtn.textContent = state.muted ? "Sound off" : "Sound on";
}
soundBtn.addEventListener("click", () => {
  state.muted = !state.muted; save();
  setSound(!state.muted);
  paintSound();
  sfx("copy");
});
// Sound is on from the visitor's first click or key (browsers refuse it before one) and stays off once switched off.
if (state.muted) setSound(false);
["pointerdown", "pointerup", "keydown"].forEach((ev) => addEventListener(ev, () => {
  if (navigator.userActivation?.isActive !== false) wakeSound();
}, { capture: true, passive: true }));
// every button and link of the page's own interface taps, but for the ones that make a sound of their own
const TAPS = ".hud-top, .hud-bottom, #panel, #intro, #bubble";
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("button, a");
  if (b?.closest(TAPS) && !b.matches("#btn-sound, .panel-close")) sfx("tap");
}, true);

// Mouse look on the field (world/pointerLock.ts): the pointer locked to the canvas turns the camera; Esc (the browser
// lets go of the lock) goes straight back to the studio, as does Esc with nothing to close (Owen: the main screen, not
// the menu). Never while something needs the cursor. The lock also goes when the window loses focus (another tab or
// app): that stays on the field.
// Made here, before the festival's and the fair's Esc/E handlers (window, capture phase), so its Esc check runs first.
const lookHint = createLookHint();
const look = createLookLock({
  canvas, doc: document, win: window,
  enabled: !matchMedia("(pointer: coarse)").matches && "requestPointerLock" in canvas,
  active: () => sceneName === "field" && world.room === "field" && !going,
  blocked: () => !panel.hidden || !!document.querySelector("dialog[open], .fest-panel.on"),
  takesEsc: () => !!festival?.takesEsc,
  onEscape: () => setTimeout(() => { if (document.hasFocus() && !document.hidden && sceneName === "field") go("studio"); }, 60),
  onState: (s) => lookHint.set(s),
});
if (import.meta.env.DEV) window.__look = look;

addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || dlg.open || gameDlg.open) return;   // the dialogs close themselves
  dismiss();
});

/* ------------------------------------------------------------------ BOOT */

paintSound();
renderProgress();
const PLAY = QUERY.has("play");   // the plain profile's Abyss Harvest card: straight into the game
go(TET ? "field" : "studio").then(() => { if (PLAY) openGame(); });
poke();
const intro = $("#intro");
function closeIntro(then) {
  intro.close();
  state.intro = true; save();
  then?.();
}
$("#intro-start").addEventListener("click", () => closeIntro(() => setTimeout(() => speak(
  mobileView()
    ? "Quack! Tap Duong to meet him. Drag to look around; the Arcade door is on the left."
    : "Quack! I'm Duckie. Click Duong to meet him, or the Arcade door for his playable ads.", { ms: 9000 }), 300)));
$("#intro-contact").addEventListener("click", () => closeIntro(() => openPanel("contact")));
if (matchMedia("(pointer: coarse)").matches) document.querySelectorAll(".verb").forEach((e) => (e.textContent = "Tap"));
$("#intro-menu").addEventListener("click", () => closeIntro(() => openPanel("menu")));
intro.addEventListener("cancel", (e) => { e.preventDefault(); $("#intro-start").click(); });

setTimeout(() => {
  if (PLAY) return;
  if (!state.intro) intro.showModal();
  else speak("Welcome back! " + hintText());
}, 400);
