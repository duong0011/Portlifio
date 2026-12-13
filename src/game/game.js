import { PROFILE, EXPERIENCE, SKILLS, EDUCATION, PLAYABLES, video, poster } from "../data/content.js";
import { HOTSPOTS, SHORT } from "./hotspots.js";
import { painters } from "./painters.js";
import { sfx, setSound } from "./sound.js";
import { World } from "../world/world";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHover = matchMedia("(hover: hover)").matches;

/* ------------------------------------------------------------------ DATA */

const EXPLORABLE = ["duong", "badge-supercent", "badge-iit", "badge-maru", "bookshelf", "education", "phone",
  ...PLAYABLES.map((p) => "play-" + p.slug)];

const ITEMS = {
  atlas: {
    name: "Sprite Atlas",
    error: "UI_DrawCalls: 47 (limit 10)",
    where: "Locked in the desk drawer. The key is on one of the career badges.",
    fixed: "Sprite Atlas packs the UI sprites into one texture, so the UI draws in a handful of calls instead of dozens. Duong does this at Supercent.",
    icon: `<svg viewBox="0 0 44 44"><rect x="2" y="5" width="40" height="34" rx="4" fill="#1e2a40" stroke="#5ad1ff" stroke-width="2.5"/><rect x="7" y="10" width="14" height="11" fill="#ffb547"/><rect x="24" y="10" width="13" height="11" fill="#ff6ad5"/><rect x="7" y="24" width="14" height="10" fill="#7be08a"/><rect x="24" y="24" width="13" height="10" fill="#5ad1ff"/></svg>`,
  },
  burst: {
    name: "Burst Chip",
    error: "FrameDrop: combat spike 112 ms",
    where: "The Arcade prize counter. Play any cabinet for 5 seconds first.",
    fixed: "Burst Compiler + Job System + object pooling: that's how Duong removed the frame drops in heavy combat at IIT.",
    icon: `<svg viewBox="0 0 44 44"><rect x="6" y="6" width="32" height="32" rx="5" fill="#1b2a3a" stroke="#7be08a" stroke-width="2.5"/><g fill="#7be08a"><rect x="11" y="1" width="3" height="5"/><rect x="20" y="1" width="3" height="5"/><rect x="29" y="1" width="3" height="5"/><rect x="11" y="38" width="3" height="5"/><rect x="20" y="38" width="3" height="5"/><rect x="29" y="38" width="3" height="5"/></g><path d="M25 11 L15 24 L21 24 L18 34 L29 20 L23 20 Z" fill="#ffd23f"/></svg>`,
  },
  shader: {
    name: "Wind Shader",
    error: "FieldRenderer: 30 FPS (target 60)",
    where: "Out the window, in the grass field. Try the slow renderer, then switch back to the fast one.",
    fixed: "Chunked instancing, culling and a wind shader instead of thousands of objects: the same idea took Duong's field from 30 to 60 FPS on mid-range phones.",
    icon: `<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" fill="#10222c" stroke="#5ad1ff" stroke-width="2.5"/><path d="M8 24 q7 -8 14 0 t14 0" stroke="#7be08a" stroke-width="3" fill="none"/><path d="M10 17 q6 -6 12 0 t12 0" stroke="#ffb547" stroke-width="2.5" fill="none"/><path d="M11 31 q6 -6 11 0 t11 0" stroke="#5ad1ff" stroke-width="2.5" fill="none"/></svg>`,
  },
};
const ITEM_ORDER = ["atlas", "burst", "shader"];

const COFFEE = [
  "Coffee #1. Totally normal.",
  "Coffee #2. Still fine.",
  "Coffee #3. The build will compile out of pure caffeine.",
  "Coffee #4. Duong can now hear the shaders.",
  "That's enough coffee. I'm cutting you off.",
];

/* ------------------------------------------------------------------ STATE */

const KEY = "ttd-game-v1";
const fresh = () => ({ seen: [], items: [], fixed: [], unlocked: false, watched: false, shipped: false, coffee: 0, intro: false, sound: false, labels: true, greeted: [] });
let state = (() => {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return fresh(); }
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } };
const has = (arr, v) => state[arr].includes(v);

let carrying = null;
let currentPanel = null;
let selectedId = null;

/* ------------------------------------------------------------------ 3D WORLD */

const canvas = $("#world"), labelsEl = $("#labels"), layer = $("#layer"), fade = $("#fade");
const world = new World(canvas, painters);
if (import.meta.env.DEV) window.__world = world;
const worldState = () => ({ seen: state.seen, items: state.items, fixed: state.fixed, unlocked: state.unlocked, shipped: state.shipped });
const syncWorld = () => world.sync(worldState());
const mobileView = () => innerWidth < innerHeight;

world.onActivate = (id) => activate(id);
world.onMiss = () => { if (currentPanel) closePanel(); };
world.onHover = (id) => {
  labelEls.forEach((d, k) => d.classList.toggle("near", k === id));
  if (canHover) world.preview(id?.startsWith("play-") ? id.slice(5) : null);
};

/* ------------------------------------------------------------------ SCENES */

let sceneName = null, going = null;
const ROOM_NAME = { studio: "the studio", arcade: "the arcade", field: "the grass field" };

async function go(name) {
  if (name === sceneName || going) return;
  if (sceneName) sfx("door");
  closePanel();
  fade.textContent = `Loading ${ROOM_NAME[name]}…`;
  fade.classList.add("on");
  await new Promise((r) => setTimeout(r, reduced || !sceneName ? 0 : 300));
  going = world.enter(name, worldState());
  try { await going; } finally { going = null; }
  sceneName = name;
  layer.innerHTML = "";
  if (name === "field") buildField();
  $("#btn-back").hidden = name === "studio";
  renderLabels();
  fade.classList.remove("on");
  greet(name);
}

function greet(name) {
  if (name === "studio" || has("greeted", name)) return;
  if (name === "field" && mobileView()) return;
  state.greeted.push(name); save();
  setTimeout(() => speak(name === "arcade"
    ? "Seven cabinets, seven playable ads Duong built in Unity. Hover to preview, click to watch."
    : "Thousands of grass clumps in a few dozen draw calls. Move the pointer through the grass, then try the slow renderer."), 450);
}

const hint = $(".drag-hint");
canvas.addEventListener("pointerdown", () => hint?.classList.add("gone"), { once: true });
setTimeout(() => hint?.classList.add("gone"), 9000);

/* ------------------------------------------------------------------ LABELS */

const BELOW = new Set(["badge-iit"]);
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
    if (!HOTSPOTS[id]) continue;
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
    let x = Math.round(p.x - w / 2), y = Math.round(BELOW.has(id) ? p.y + 8 : p.y - h - 8);
    x = Math.max(6, Math.min(innerWidth - w - 6, x));
    y = Math.max(64, y);
    for (let tries = 0; tries < 6; tries++) {
      const hit = boxes.find((b) => x < b.x + b.w + 4 && x + w + 4 > b.x && y < b.y + b.h + 3 && y + h + 3 > b.y);
      if (!hit) break;
      y = hit.y - h - 4;
    }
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
  if (carrying && id === "monitor") return applyItem(carrying);

  if (id.startsWith("play-")) return openPlayer(PLAYABLES.find((p) => "play-" + p.slug === id));
  if (id.startsWith("badge-")) {
    openPanel("exp:" + id.slice(6));
    if (id === "badge-supercent" && !state.unlocked) {
      state.unlocked = true; save();
      syncWorld();
      setTimeout(() => speak("A key card was clipped to the Supercent badge. The desk drawer is open now."), 500);
    }
    return;
  }
  switch (id) {
    case "duong":
      return openPanel("about");
    case "monitor": return openPanel("console");
    case "bookshelf": return openPanel("skills");
    case "education": return openPanel("education");
    case "phone": return openPanel("contact");
    case "door": return go("arcade");
    case "window": return go("field");
    case "exit": return go("studio");
    case "printer":
      window.open(PROFILE.cv, "_blank", "noopener");
      return speak("Brrrr… printed. Duong's CV opened in a new tab.");
    case "coffee":
      state.coffee++; save();
      return speak(COFFEE[Math.min(state.coffee, COFFEE.length) - 1]);
    case "drawer":
      if (!state.unlocked) { sfx("deny"); return speak("Locked. Duong clips the key card to one of his career badges, on the corkboard."); }
      if (!has("items", "atlas")) return giveItem("atlas");
      return speak("Just cables and a spare USB stick in here now.");
    case "prize":
      if (has("items", "burst")) return speak("You already have the Burst Chip. Greedy duck.");
      if (state.watched) return giveItem("burst");
      sfx("deny");
      return speak("1 play = 1 prize. Play any cabinet for 5 seconds, then come back.");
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
pv.addEventListener("timeupdate", () => {
  if (state.watched || pv.currentTime < 5) return;
  state.watched = true; save();
  if (!has("items", "burst")) speak("That counts as a play! The prize counter owes you something.");
});
function closePlayer() { pv.pause(); pv.removeAttribute("src"); pv.load(); dlg.close(); }
dlg.querySelector(".close").addEventListener("click", closePlayer);
dlg.addEventListener("click", (e) => { if (e.target === dlg) closePlayer(); });
dlg.addEventListener("cancel", (e) => { e.preventDefault(); closePlayer(); });

/* ------------------------------------------------------------------ FIELD */

let triedNaive = false;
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
      <div class="seg" role="group" aria-label="Renderer">
        <button data-mode="naive" aria-pressed="false"><span class="l">1 object per clump</span><span class="s">Per clump</span></button>
        <button data-mode="chunked" aria-pressed="true"><span class="l">Chunked + culled</span><span class="s">Chunked</span></button>
      </div>
      <div class="fu-details" id="fu-details" hidden>
        <p class="sub">Duong's grass system for playable ads, rebuilt in Babylon.js. Wind and player bend run in the vertex shader; the fast renderer splits the field into 5 m chunks, skips chunks outside the view and draws fewer clumps far away. <b>Move the pointer through the grass, drag to turn the camera.</b></p>
        <label>Clumps <input id="plants" type="range" min="2000" max="40000" step="500" value="${grass.count}"><output id="plants-out">${grass.count.toLocaleString("en-US")}</output></label>
        <dl class="stats"><dt>Frame rate</dt><dd id="fps">–</dd><dt>Chunks drawn</dt><dd id="chunks">–</dd><dt>Clumps drawn</dt><dd id="drawn">–</dd></dl>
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
  const paintMode = () => ui.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === grass.mode)));
  paintMode();
  world.onGrassStats = ({ fps, ms, draws, mode, chunks, chunksTotal, drawn, count }) => {
    $("#chunks").textContent = mode === "chunked" ? `${chunks} / ${chunksTotal}` : "no chunks";
    $("#drawn").textContent = `${drawn.toLocaleString("en-US")} / ${count.toLocaleString("en-US")}`;
    $("#fps").textContent = fps + " FPS";
    $("#ms").textContent = ms < 10 ? ms.toFixed(1) : Math.round(ms);
    $("#fps-box").className = "fps " + (ms > 16 ? "low" : ms > 8 ? "mid" : "high");
    $("#draws").textContent = draws.toLocaleString("en-US");
  };
  ui.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (!b) return;
    sfx("click");
    grass.setMode(b.dataset.mode);
    paintMode();
    // quest: compare the two renderers (try the slow one, then switch back) to earn the Wind Shader
    if (b.dataset.mode === "naive" && !has("items", "shader")) {
      triedNaive = true;
      speak("That's one object per grass clump. Watch the draw calls, then switch back to Chunked.");
    }
    if (b.dataset.mode === "chunked" && triedNaive && !has("items", "shader")) {
      setTimeout(() => { if (sceneName === "field") giveItem("shader"); }, 1200);
    }
  });
  const range = ui.querySelector("#plants");
  range.addEventListener("input", () => { ui.querySelector("#plants-out").textContent = Number(range.value).toLocaleString("en-US"); });
  range.addEventListener("change", () => grass.setCount(Number(range.value)));
}

/* ------------------------------------------------------------------ ITEMS + QUEST */

const inv = $("#inventory");
function renderInventory(fresh) {
  inv.innerHTML = `<span class="inv-cap" title="Optional quest: find 3 items to fix the build">Build fixes<br><b>${state.fixed.length}/3</b></span>` + ITEM_ORDER.map((k) => {
    const held = has("items", k), used = has("fixed", k);
    const cls = ["slot", held && !used && "held", used && "used", carrying === k && "selected", fresh === k && "new"].filter(Boolean).join(" ");
    const label = held ? `${ITEMS[k].name}${used ? " (used)" : " — click, then click the monitor"}` : "Empty slot: an item is hidden somewhere";
    return `<button class="${cls}" data-item="${k}" aria-label="${esc(label)}" title="${esc(label)}" ${held && !used ? "" : "aria-disabled=\"true\""}>${held ? ITEMS[k].icon : '<span class="q">?</span>'}</button>`;
  }).join("");
}
inv.addEventListener("click", (e) => {
  const b = e.target.closest("[data-item]");
  if (!b) return;
  const k = b.dataset.item;
  if (!has("items", k) || has("fixed", k)) {
    sfx("deny");
    return speak(has("fixed", k) ? `${ITEMS[k].name} is already in the build.` : `Missing: ${ITEMS[k].name}. ${ITEMS[k].where}`);
  }
  if (currentPanel === "console") return applyItem(k);
  carrying = carrying === k ? null : k;
  document.body.classList.toggle("carrying", !!carrying);
  sfx("click");
  renderInventory();
  if (carrying) speak(sceneName === "studio" ? `Holding the ${ITEMS[k].name}. Now click the monitor.` : `Holding the ${ITEMS[k].name}. Take it to the monitor in the studio.`);
});

function giveItem(k) {
  if (has("items", k)) return;
  state.items.push(k); save();
  sfx("pickup");
  renderInventory(k);
  world.burst("pickup", "item_" + k);
  syncWorld();
  speak(`Got the <strong>${ITEMS[k].name}</strong>! Click it in your inventory, then click the monitor in the studio.`);
}

function applyItem(k) {
  if (!has("items", k) || has("fixed", k)) return;
  state.fixed.push(k); save();
  carrying = null;
  document.body.classList.remove("carrying");
  sfx("fix");
  renderInventory();
  renderProgress();
  updateMonitor();
  if (currentPanel === "console") openPanel("console");
  const left = 3 - state.fixed.length;
  speak(`${ITEMS[k].fixed} ${left ? `${left} error${left > 1 ? "s" : ""} to go.` : "0 errors. Hit Build on the monitor!"}`, { ms: 11000 });
}

function updateMonitor() { syncWorld(); }

function renderProgress() {
  const n = EXPLORABLE.filter((id) => has("seen", id)).length;
  $("#progress").innerHTML = `<b>Explored ${n}/${EXPLORABLE.length}</b><br>Open menu ›`;
  const cap = inv.querySelector(".inv-cap");
  if (cap) cap.innerHTML = `Build fixes<br><b>${state.fixed.length}/3</b>`;
}

function hintText() {
  if (state.shipped) return "Shipped! If you liked the tour, the phone on the desk has Duong's email.";
  const held = state.items.filter((k) => !has("fixed", k));
  if (held.length) return `You're holding the ${ITEMS[held[0]].name}. Click it in your inventory, then click the monitor.`;
  if (state.fixed.length === 3) return "0 errors! Open the monitor and hit Build.";
  if (!has("items", "atlas")) return state.unlocked
    ? "The desk drawer is open now. Grab what's inside."
    : "The desk drawer is locked. Duong keeps the key card on one of his career badges, on the corkboard.";
  if (!has("items", "burst")) return state.watched
    ? "You played a cabinet. Collect your prize at the Arcade prize counter."
    : "Go through the ARCADE door and play any cabinet for 5 seconds. The prize counter pays in Burst Chips.";
  if (!has("items", "shader")) return "Look out the window. In the grass field, try the slow renderer, then switch back to the fast one.";
  return "Explore anything you haven't clicked yet: the glowing things are new.";
}

/* ------------------------------------------------------------------ BUILD CONSOLE + PANEL */

const panel = $("#panel"), panelBody = $("#panel-body");

function consoleHTML() {
  const errs = ITEM_ORDER.map((k) => {
    const fixed = has("fixed", k), held = has("items", k);
    return `<div class="err ${fixed ? "fixed" : ""}">
      <span class="msg">${fixed ? "✔" : "✖"} ${ITEMS[k].error}</span>
      <span class="need">${fixed ? `Fixed with ${ITEMS[k].name}.` : held ? `You have the ${ITEMS[k].name}.` : `Needs: ${ITEMS[k].name}. ${ITEMS[k].where}`}</span>
      ${!fixed && held ? `<button class="btn apply" data-apply="${k}">Apply ${ITEMS[k].name}</button>` : ""}
    </div>`;
  }).join("");
  const ready = state.fixed.length === 3;
  return `<div class="console">
      <span class="ln">&gt; unity -batchmode -buildTarget WebGL Playable_v42</span>
      ${errs}
      <div class="buildbar"><i id="buildbar"></i></div>
      <div id="buildlog"></div>
    </div>
    <div class="panel-actions">
      <button class="btn primary" id="build-btn" ${ready ? "" : "disabled"}>${state.shipped ? "Build again" : "Build"}</button>
    </div>
    <p class="comp" style="border:0;padding:8px 0 0;color:#8d95a8;font-size:13px">Each error matches something Duong actually fixed on the job. Find the item, apply it here.</p>
    <button class="reset" id="reset">Reset game progress</button>`;
}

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
  console: () => ["Build Console", consoleHTML()],
  menu: () => ["What's in this portfolio", menuHTML()],
};

function row(attrs, title, sub, seenId) {
  const done = seenId && has("seen", seenId);
  return `<button class="dir-row" ${attrs}><span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span><i>${done ? "✓" : "›"}</i></button>`;
}
function menuHTML() {
  const left = 3 - state.fixed.length;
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
    <section class="comp"><h3>Demo & quest</h3>
      ${row('data-go="field"', "Grass shader demo", "Wind and player bend on the GPU, live in your browser")}
      ${row('data-open="console"', state.shipped ? "Build shipped ✓" : `Fix the build: ${left} error${left === 1 ? "" : "s"} left`, "Optional quest: find 3 items around the rooms")}
    </section>`;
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
  selectedId = { about: "duong", skills: "bookshelf", education: "education", contact: "phone", console: "monitor" }[kind]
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
  panel.hidden = true;
  currentPanel = null;
  document.body.classList.remove("panel-open");
  selectedId = null;
  world.setSelected(null);
  refreshLabels();
}
panel.querySelector(".panel-close").addEventListener("click", closePanel);

panelBody.addEventListener("click", (e) => {
  const t = e.target;
  const r = t.closest(".dir-row, .dir-q");
  if (r?.dataset.open) return openPanel(r.dataset.open);
  if (r?.dataset.go) { closePanel(); return go(r.dataset.go); }
  if (r?.dataset.href) { window.open(r.dataset.href, "_blank", "noopener"); return; }
  if (r?.dataset.play) { closePanel(); return openPlayer(PLAYABLES.find((p) => p.slug === r.dataset.play)); }
  if (t.closest("[data-apply]")) return applyItem(t.closest("[data-apply]").dataset.apply);
  if (t.closest("[data-go]")) { const to = t.closest("[data-go]").dataset.go; closePanel(); return go(to); }
  if (t.id === "build-btn") return runBuild(t);
  if (t.id === "copy-mail") {
    navigator.clipboard?.writeText(PROFILE.email).then(() => { t.textContent = "Copied ✓"; }, () => { t.textContent = PROFILE.email; });
    return;
  }
  if (t.id === "reset") {
    if (!confirm("Reset your game progress? Items, fixes and explored marks will be cleared.")) return;
    const sound = state.sound;
    state = { ...fresh(), intro: true, sound };
    save();
    closePanel(); carrying = null; document.body.classList.remove("carrying");
    renderInventory(); renderProgress(); syncWorld(); refreshLabels(); if (sceneName !== "studio") go("studio");
    speak("Fresh start. The build is broken again. Sorry, Duong.");
  }
});

function runBuild(btn) {
  btn.disabled = true;
  const log = $("#buildlog"), bar = $("#buildbar");
  const steps = ["Compiling scripts…", "Packing Sprite Atlas…", "Burst-compiling jobs…", "Chunking grass + culling + wind shader…", "Stripping build size…"];
  log.innerHTML = "";
  steps.forEach((s, i) => setTimeout(() => {
    log.insertAdjacentHTML("beforeend", `<span class="ln">${s}</span>`);
    bar.style.width = ((i + 1) / (steps.length + 1)) * 100 + "%";
    sfx("click");
  }, i * (reduced ? 60 : 380)));
  setTimeout(() => {
    bar.style.width = "100%";
    log.insertAdjacentHTML("beforeend", `<span class="ln" style="color:#7be08a">Build succeeded — 60 FPS, 0 errors</span>`);
    state.shipped = true; save();
    updateMonitor();
    sfx("success");
    setTimeout(openEnding, reduced ? 100 : 600);
  }, steps.length * (reduced ? 60 : 380) + 200);
}

/* ------------------------------------------------------------------ ENDING */

const ending = $("#ending");
$("#end-mail").href = "mailto:" + PROFILE.email;
function openEnding() {
  closePanel();
  ending.showModal();
  if (!reduced) confetti();
}
function closeEnding() { ending.close(); speak(hintText()); }
$("#end-keep").addEventListener("click", closeEnding);
ending.addEventListener("cancel", (e) => { e.preventDefault(); closeEnding(); });

function confetti() {
  const c = $("#confetti"), g = c.getContext("2d");
  c.width = innerWidth; c.height = innerHeight;
  const cols = ["#ffb547", "#5ad1ff", "#ff6ad5", "#7be08a", "#ffd23f"];
  const bits = Array.from({ length: 160 }, () => ({
    x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.5,
    vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, r: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.3, s: 5 + Math.random() * 6, c: cols[Math.floor(Math.random() * cols.length)],
  }));
  const t0 = performance.now();
  (function tick(now) {
    g.clearRect(0, 0, c.width, c.height);
    bits.forEach((b) => {
      b.x += b.vx; b.y += b.vy; b.r += b.vr; b.vy += 0.03;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore();
    });
    if (now - t0 < 4500 && ending.open) requestAnimationFrame(tick);
    else g.clearRect(0, 0, c.width, c.height);
  })(t0);
}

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
    if (currentPanel || dlg.open || ending.open || intro.open || !bubble.hidden || going) return;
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

addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || dlg.open || ending.open) return;
  if (carrying) { carrying = null; document.body.classList.remove("carrying"); renderInventory(); return; }
  closePanel();
});

/* ------------------------------------------------------------------ BOOT */

state.sound = false; // browsers need a click before audio; the player turns it on each visit
paintSound();
renderInventory();
renderProgress();
go("studio");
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
