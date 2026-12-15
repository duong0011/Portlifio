import { PROFILE, EXPERIENCE, SKILLS, EDUCATION, PLAYABLES, video, poster } from "../data/content.js";
import { HOTSPOTS, SHORT } from "./hotspots.js";
import { painters } from "./painters.js";
import { sfx, setSound } from "./sound.js";
import { World } from "../world/world";
import { createFair, SPOTS } from "../world/fair";
import { openMiniGame, closeMiniGame, loadBest } from "./minigames.js";
import { createLookLock, createLookHint } from "../world/pointerLock";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHover = matchMedia("(hover: hover)").matches;

/* ------------------------------------------------------------------ DATA */

const EXPLORABLE = ["duong", "badge-supercent", "badge-iit", "badge-maru", "bookshelf", "education", "phone",
  ...PLAYABLES.map((p) => "play-" + p.slug)];

const COFFEE = [
  "Coffee #1. Totally normal.",
  "Coffee #2. Still fine.",
  "Coffee #3. The build will compile out of pure caffeine.",
  "Coffee #4. Duong can now hear the shaders.",
  "That's enough coffee. I'm cutting you off.",
];

/* ------------------------------------------------------------------ STATE */

const KEY = "ttd-game-v1";
const fresh = () => ({ seen: [], coffee: 0, intro: false, sound: false, labels: true, greeted: [] });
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
world.onMiss = () => { closePanel(); leaveCloseUp(); };

// Small things you can pick up get the Item Inspection close-up; everything else that stays put gets a camera zoom.
const PICK = new Set(["badge-supercent", "badge-iit", "badge-maru", "phone", "coffee"]);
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
  document.body.dataset.mode = m;
  inspectBar.hidden = m !== "inspect" && m !== "focus";
  const coarse = matchMedia("(pointer: coarse)").matches;
  inspectBar.querySelector(".ib-tip").textContent = m === "inspect" ? (coarse ? "Drag to turn it" : "Drag to turn it · scroll to bring it closer") : "";
  inspectBar.querySelector(".ib-back").textContent = m === "inspect" ? "Put it back" : "← Step back";
};
inspectBar.querySelector(".ib-back").addEventListener("click", () => { closePanel(); leaveCloseUp(); });
/** Out of a close-up: the item goes back to its spot, the camera back to the room view. */
function leaveCloseUp() { world.settle(); world.hello(false); }
world.onHover = (id) => {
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
let blockout = null, stage = null, festival = null;
// with the festival the fishing spot gives way to the lantern pier (GDD v2: "chỗ câu cá chuyển thành bến hoa đăng"), and
// the fair's darts and ring toss booths play the festival's A03 and A04
if (FESTIVAL) { const i = SPOTS.findIndex((s) => s.id === "fishing"); if (i >= 0) SPOTS.splice(i, 1); }
const FESTIVAL_BOOTH = { darts: "A03", rings: "A04" };
/** The fair's other booths, by name on the festival's minimap. */
const FAIR_NAME = { sack: "Nhảy bao bố", pot: "Đập niêu" };
/** Where the player stands at a fair booth (fair.ts's frame on the quay, near enough for the festival's markers). */
const boothAt = (id) => { const s = SPOTS.find((q) => q.id === id); return s && world.river ? [s.x + s.px, world.river.bankZ(s.x) + s.lateral + s.pz] : null; };
const ROOM_NAME = { studio: "the studio", arcade: "the arcade", field: "the grass field" };

async function go(name) {
  // mouse look (world/pointerLock.ts): let go of it on the way out of the field; the field picked again while there
  // (the menu's Grass shader) looks around again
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
    fade.textContent = trip ? "" : `Loading ${ROOM_NAME[name]}…`;
    if (trip) slow = setTimeout(() => { fade.textContent = `Loading ${ROOM_NAME[name]}…`; }, 900);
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
      staged.then(() => Promise.all([import("../festival/festival"), import("../festival/layout")])).then(([{ createFestival }, { GRASS_CLEAR }]) => {
        if (!here()) return;
        world.grass?.setClear(GRASS_CLEAR);   // the canal and the pond: no grass or soil over the sunken water
        world.grass?.setPaths?.(stage?.paths ?? []);   // and no blades on the dirt paths
        const booths = {};
        for (const [id, act] of Object.entries(FESTIVAL_BOOTH)) { const b = boothAt(id); if (b) booths[act] = b; }
        // A13's first-person sky: where the fireworks burst, the mouse look (captured while it is on)
        festival = createFestival(world.scene, world.river, world.player, { say: (t) => speak(esc(t)), booths, kit: world.kit,
          stargaze: { sky: world.sky, look },
          // the minimap: the dirt paths, and the fair's booths that play the arcade's own games (done once played)
          map: { paths: stage?.paths ?? [], fair: () => { const best = loadBest(); return SPOTS.filter((s) => !FESTIVAL_BOOTH[s.id]).map((s) => ({ id: s.id, name: FAIR_NAME[s.id] ?? s.verb, at: boothAt(s.id), done: (best[s.id] ?? 0) > 0 })).filter((s) => s.at); } } });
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
    ? "Seven cabinets, seven playable ads Duong built in Unity. Hover to preview, click to watch."
    : "Hundreds of thousands of grass blades in a few dozen draw calls, thickest around you. Walk through it with W A S D. Tonight is Tết Bên Sông: make a paper lantern at the fair and set it on the river at midnight!"), 450);
}

const hint = $(".drag-hint");
canvas.addEventListener("pointerdown", () => hint?.classList.add("gone"), { once: true });
setTimeout(() => hint?.classList.add("gone"), 9000);

/* ------------------------------------------------------------------ LABELS */

const BELOW = new Set(["badge-iit"]);
// no name tag on the window: it stays clickable (outline, hover) and the menu still lists the grass shader demo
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
    d.addEventListener("pointerenter", () => { if (canHover && id.startsWith("play-")) world.preview(id.slice(5)); });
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

function activate(id) {
  sfx("click");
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
    case "coffee":
      closePanel();
      state.coffee++; save();
      world.inspect(id);
      return speak(COFFEE[Math.min(state.coffee, COFFEE.length) - 1]);
  }
}

/* ------------------------------------------------------------------ ARCADE PLAYER */

const dlg = $("#player"), pv = $("#player-video");
function openPlayer(p) {
  world.preview(null);
  markSeen("play-" + p.slug);
  pv.src = video(p.slug);
  pv.poster = poster(p.slug);
  dlg.classList.toggle("is-wide", !!p.wide);
  $("#player-title").textContent = p.title;
  $("#player-desc").textContent = p.desc;
  dlg.showModal();
  sfx("open");
  pv.play().catch(() => {});
}
function closePlayer() { pv.pause(); pv.removeAttribute("src"); pv.load(); dlg.close(); leaveCloseUp(); }
dlg.querySelector(".close").addEventListener("click", closePlayer);
dlg.addEventListener("click", (e) => { if (e.target === dlg) closePlayer(); });
dlg.addEventListener("cancel", (e) => { e.preventDefault(); closePlayer(); });

/* ------------------------------------------------------------------ FIELD */

function buildField() {
  const grass = world.grass;
  layer.innerHTML = `
    <div class="field-ui">
      <div class="fu-head">
        <h2>Grass shader</h2>
        <button class="fu-more" aria-expanded="false" aria-controls="fu-details">Details</button>
      </div>
      <div class="metrics">
        <div class="fps" id="fps-box"><b id="ms">--</b><span>ms / frame</span></div>
        <div class="fps"><b id="draws">--</b><span>draw calls</span></div>
      </div>
      <div class="fu-details" id="fu-details" hidden>
        <p class="sub">Duong's grass system for playable ads, rebuilt in Babylon.js. Wind and player bend run in the vertex shader; the fast renderer keeps one tile of grass around the player in 5 m chunks that wrap ahead as you walk, skips chunks outside the view and thins the blades out away from you. <b>Walk with W A S D and watch the footprints; drag to turn the camera.</b></p>
        <label>Blades <input id="plants" type="range" min="20000" max="320000" step="5000" value="${grass.count}"><output id="plants-out">${grass.count.toLocaleString("en-US")}</output></label>
        <dl class="stats"><dt>Frame rate</dt><dd id="fps">–</dd><dt>Chunks drawn</dt><dd id="chunks">–</dd><dt>Blades drawn</dt><dd id="drawn">–</dd></dl>
        <p class="note">Browser re-creation of the technique, not the shipped Unity build. Numbers are measured live on your device.</p>
      </div>
    </div>`;
  const ui = layer.querySelector(".field-ui");
  const more = ui.querySelector(".fu-more"), details = ui.querySelector(".fu-details");
  more.addEventListener("click", () => {
    details.hidden = !details.hidden;
    more.setAttribute("aria-expanded", String(!details.hidden));
    more.textContent = details.hidden ? "Details" : "Hide";
  });
  world.onGrassStats = ({ fps, ms, draws, mode, chunks, chunksTotal, drawn, count }) => {
    $("#chunks").textContent = mode === "chunked" ? `${chunks} / ${chunksTotal}` : "no chunks";
    $("#drawn").textContent = `${drawn.toLocaleString("en-US")} / ${count.toLocaleString("en-US")}`;
    $("#fps").textContent = fps + " FPS";
    $("#ms").textContent = ms < 10 ? ms.toFixed(1) : Math.round(ms);
    $("#fps-box").className = "fps " + (ms > 16 ? "low" : ms > 8 ? "mid" : "high");
    $("#draws").textContent = draws.toLocaleString("en-US");
  };
  const range = ui.querySelector("#plants");
  range.addEventListener("input", () => { ui.querySelector("#plants-out").textContent = Number(range.value).toLocaleString("en-US"); });
  range.addEventListener("change", () => grass.setCount(Number(range.value)));
}

/* ------------------------------------------------------------------ PROGRESS + HINTS */

function renderProgress() {
  const n = EXPLORABLE.filter((id) => has("seen", id)).length;
  $("#progress").innerHTML = `<b>Explored ${n}/${EXPLORABLE.length}</b><br>Open menu ›`;
}

const HINTS = [
  ["duong", "Click Duong at the desk to meet him."],
  ["badge-supercent", "The badges on the corkboard are Duong's jobs. Start with Supercent."],
  ["play-pizza-ready", "Go through the Arcade door: seven cabinets, seven playable ads Duong built."],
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
  return "You've seen everything. Look out the window for the grass shader demo, or grab the CV from the printer.";
}

/* ------------------------------------------------------------------ PANEL */

const panel = $("#panel"), panelBody = $("#panel-body");

function expHTML(x) {
  const extra = x.id === "supercent"
    ? `<div class="panel-actions"><button class="btn" data-go="field">See the grass shader demo →</button></div>` : "";
  return `<dl class="meta-row"><dt>Role</dt><dd>${esc(x.role)}</dd><dt>When</dt><dd>${esc(x.when)}</dd></dl>
    <section class="comp"><h3>Highlights <i>(Script)</i></h3><ul>
      ${x.points.map(([t, d]) => `<li><b>${esc(t)}</b>${esc(d).replace("30 → 60 FPS on mid-range phones", "<em>30 → 60 FPS on mid-range phones</em>")}</li>`).join("")}
    </ul>${extra}</section>`;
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
      <p>Doubled FPS from <em>30 → 60</em> on mid-range phones: a field of thousands of rice plants rebuilt with Data-Oriented Design, chunked meshes and a sway shader.</p>
      <div class="panel-actions"><button class="btn" data-go="field">See the same idea live: grass shader demo →</button></div>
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
function menuHTML() {
  return `<div class="dir-quick">
      <button class="dir-q" data-go="arcade"><b>▶ Arcade</b><small>7 playable ad videos</small></button>
      <button class="dir-q" data-go="field"><b>⚡ Grass shader</b><small>Live 3D demo</small></button>
      <button class="dir-q" data-href="${PROFILE.cv}"><b>CV</b><small>PDF</small></button>
      <button class="dir-q" data-open="contact"><b>Contact</b><small>Email</small></button>
    </div>
    <section class="comp"><h3>Playable ads <i>(7 videos)</i></h3>
      ${PLAYABLES.map((p) => row(`data-play="${p.slug}"`, p.title, "Watch the video", "play-" + p.slug)).join("")}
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
    <section class="comp"><h3>Demo</h3>
      ${row('data-go="field"', "Grass shader demo", "Wind and player bend on the GPU, live in your browser")}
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
  if (currentPanel !== kind) sfx("open");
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
panel.querySelector(".panel-close").addEventListener("click", () => { closePanel(); look.resume(); });

panelBody.addEventListener("click", (e) => {
  const t = e.target;
  const r = t.closest(".dir-row, .dir-q");
  if (r?.dataset.open) { leaveCloseUp(); return openPanel(r.dataset.open); }
  if (r?.dataset.go) { closePanel(); return go(r.dataset.go); }
  if (r?.dataset.href) { window.open(r.dataset.href, "_blank", "noopener"); return; }
  if (r?.dataset.play) { closePanel(); return openPlayer(PLAYABLES.find((p) => p.slug === r.dataset.play)); }
  if (t.closest("[data-go]")) { const to = t.closest("[data-go]").dataset.go; closePanel(); return go(to); }
  if (t.id === "copy-mail") {
    navigator.clipboard?.writeText(PROFILE.email).then(() => { t.textContent = "Copied ✓"; }, () => { t.textContent = PROFILE.email; });
    return;
  }
  if (t.id === "reset") {
    if (!confirm("Clear the explored marks?")) return;
    const sound = state.sound;
    state = { ...fresh(), intro: true, sound };
    save();
    closePanel();
    renderProgress(); syncWorld(); refreshLabels();
    speak("Fresh start. Everything glows amber again.");
  }
});

/* ------------------------------------------------------------------ DUCKIE */

const bubble = $("#bubble"), duck = $("#duckie");
let bubbleTimer = 0, bubbleAction = null;
function speak(html, { who = "Duckie", action = null, ms = 0 } = {}) {
  clearTimeout(bubbleTimer);
  bubbleAction = action;
  bubble.innerHTML = `<b>${who}</b>${html}${action ? `<br><button class="bubble-btn">${esc(action.label)}</button>` : ""}`;
  bubble.hidden = false;
  if (who === "Duckie") {
    sfx("quack");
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
    if (currentPanel || dlg.open || intro.open || !bubble.hidden || going) return;
    speak(hintText());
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
  soundBtn.setAttribute("aria-pressed", String(state.sound));
  soundBtn.textContent = state.sound ? "Sound on" : "Sound off";
}
soundBtn.addEventListener("click", () => {
  state.sound = setSound(!state.sound); save();
  paintSound();
  sfx("pickup");
});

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
  if (e.key !== "Escape" || dlg.open) return;
  closePanel();
  leaveCloseUp();
});

/* ------------------------------------------------------------------ BOOT */

state.sound = false; // browsers need a click before audio; the player turns it on each visit
paintSound();
renderProgress();
go(BLOCKOUT ? "field" : "studio");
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
  if (!state.intro) intro.showModal();
  else speak("Welcome back! " + hintText());
}, 400);
