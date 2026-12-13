import { PROFILE, EXPERIENCE, SKILLS, EDUCATION, PLAYABLES, video, poster } from "../data/content.js";
import { W, H, HOTSPOTS, studioSVG, arcadeSVG, cabinetScreens } from "./scenes.js";
import { createField } from "./field.js";
import { sfx, setSound } from "./sound.js";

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
    name: "Sway Shader",
    error: "FieldRenderer: 30 FPS (target 60)",
    where: "Out the window, in the rice field. Fix its renderer.",
    fixed: "One chunked mesh and a sway shader instead of thousands of GameObjects: 30 → 60 FPS on mid-range phones.",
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
const fresh = () => ({ seen: [], items: [], fixed: [], unlocked: false, watched: false, shipped: false, coffee: 0, intro: false, sound: false, greeted: [] });
let state = (() => {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return fresh(); }
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } };
const has = (arr, v) => state[arr].includes(v);

let sceneName = "studio";
let field = null;
let carrying = null;
let currentPanel = null;
let lastHotspot = null;
let duongTalked = false;
let labelsOn = false;

/* ------------------------------------------------------------------ STAGE */

const viewport = $("#viewport"), stage = $("#stage"), sceneEl = $("#scene"), layer = $("#layer");
const labelsEl = $("#labels"), tooltip = $("#tooltip");

function fit() {
  const vw = innerWidth, vh = innerHeight;
  let w, h, scroll = false;
  if (vw / vh >= 1.15) {
    if (vw / vh > W / H) { h = vh; w = (h * W) / H; } else { w = vw; h = (w * H) / W; }
  } else { h = vh; w = (h * W) / H; scroll = true; }
  stage.style.width = w + "px";
  stage.style.height = h + "px";
  viewport.classList.toggle("scroll", scroll);
  return scroll;
}
function centerOn(xScene) {
  if (!viewport.classList.contains("scroll")) return;
  viewport.scrollLeft = (xScene / W) * stage.offsetWidth - innerWidth / 2;
}
addEventListener("resize", fit);

/* ------------------------------------------------------------------ SCENES */

const FOCUS_X = { studio: 900, arcade: 960, field: 0 };

function go(name) {
  if (name === sceneName && sceneEl.firstChild) return;
  sfx("door");
  closePanel();
  if (reduced) return render(name);
  sceneEl.classList.add("out");
  setTimeout(() => { render(name); requestAnimationFrame(() => sceneEl.classList.remove("out")); }, 260);
}

function render(name) {
  sceneName = name;
  if (field) { field.stop(); field = null; }
  layer.innerHTML = "";
  hideTooltip();
  sceneEl.innerHTML = name === "studio" ? studioSVG(state) : name === "arcade" ? arcadeSVG(state) : "";
  if (name === "field") buildField();
  sceneEl.querySelectorAll(".hs").forEach((g) => {
    const id = g.dataset.hs;
    if (!has("seen", id) && id !== "exit") g.classList.add("pulse");
  });
  $("#btn-back").hidden = name === "studio";
  updateMonitor();
  renderLabels();
  centerOn(FOCUS_X[name]);
  greet(name);
}

function greet(name) {
  if (name === "studio" || has("greeted", name)) return;
  state.greeted.push(name); save();
  setTimeout(() => speak(name === "arcade"
    ? "Seven cabinets, seven playable ads Duong built in Unity. Hover to preview, click to play."
    : "Thousands of rice plants. Flip the renderer and watch the FPS counter."), 450);
}

/* ------------------------------------------------------------------ HOTSPOT INPUT */

sceneEl.addEventListener("click", (e) => {
  const g = e.target.closest(".hs");
  if (g) return activate(g.dataset.hs, g);
  if (currentPanel) closePanel();
});
sceneEl.addEventListener("keydown", (e) => {
  const g = e.target.closest(".hs");
  if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); activate(g.dataset.hs, g); }
});
sceneEl.addEventListener("pointerover", (e) => {
  const g = e.target.closest(".hs");
  if (!g || g.contains(e.relatedTarget)) return;
  showTooltip(g);
  if (canHover && g.dataset.hs.startsWith("play-")) startPreview(g.dataset.hs.slice(5));
});
sceneEl.addEventListener("pointerout", (e) => {
  const g = e.target.closest(".hs");
  if (!g || g.contains(e.relatedTarget)) return;
  hideTooltip();
  stopPreview();
});
sceneEl.addEventListener("focusin", (e) => { const g = e.target.closest(".hs"); if (g) showTooltip(g); });
sceneEl.addEventListener("focusout", hideTooltip);

function bboxPct(g) {
  const b = g.getBBox();
  return { x: ((b.x + b.width / 2) / W) * 100, y: (b.y / H) * 100 };
}
function showTooltip(g) {
  if (labelsOn) return;
  const id = g.dataset.hs, p = bboxPct(g);
  tooltip.textContent = HOTSPOTS[id];
  tooltip.classList.toggle("seen", EXPLORABLE.includes(id) && has("seen", id));
  tooltip.style.left = p.x + "%";
  tooltip.style.top = Math.max(p.y, 7) + "%";
  tooltip.classList.add("show");
}
function hideTooltip() { tooltip.classList.remove("show"); }

function renderLabels() {
  labelsEl.innerHTML = "";
  if (!labelsOn) return;
  sceneEl.querySelectorAll(".hs").forEach((g) => {
    const id = g.dataset.hs, p = bboxPct(g), d = document.createElement("div");
    d.className = "lbl" + (EXPLORABLE.includes(id) && has("seen", id) ? " seen" : "");
    d.textContent = HOTSPOTS[id];
    d.style.left = p.x + "%";
    d.style.top = Math.max(p.y, 7) + "%";
    labelsEl.appendChild(d);
  });
}

function markSeen(id) {
  if (has("seen", id)) return;
  state.seen.push(id); save();
  sceneEl.querySelector(`.hs[data-hs="${id}"]`)?.classList.remove("pulse");
  renderProgress();
  renderLabels();
}

function activate(id, g) {
  lastHotspot = g;
  hideTooltip();
  sfx("click");
  if (!has("seen", id) && !EXPLORABLE.includes(id)) markSeen(id);
  if (carrying && id === "monitor") return applyItem(carrying);

  if (id.startsWith("play-")) return openPlayer(PLAYABLES.find((p) => "play-" + p.slug === id));
  if (id.startsWith("badge-")) {
    openPanel("exp:" + id.slice(6));
    if (id === "badge-supercent" && !state.unlocked) {
      state.unlocked = true; save();
      sceneEl.querySelector("svg")?.classList.add("unlocked");
      setTimeout(() => speak("A key card was clipped to the Supercent badge. The desk drawer is open now."), 500);
    }
    return;
  }
  switch (id) {
    case "duong":
      if (!duongTalked) {
        duongTalked = true;
        return speak("Hi, I'm Duong. I make phones run games they probably shouldn't.", {
          who: "Duong", action: { label: "About me →", fn: () => openPanel("about") },
        });
      }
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

/* ------------------------------------------------------------------ ARCADE PREVIEW + PLAYER */

let previewEl = null;
function startPreview(slug) {
  stopPreview();
  const s = cabinetScreens().find((c) => c.slug === slug);
  const v = document.createElement("video");
  Object.assign(v, { muted: true, loop: true, playsInline: true, src: video(slug), poster: poster(slug) });
  v.className = "preview";
  Object.assign(v.style, { left: (s.x / W) * 100 + "%", top: (s.y / H) * 100 + "%", width: (s.w / W) * 100 + "%", height: (s.h / H) * 100 + "%" });
  layer.appendChild(v);
  v.play().catch(() => {});
  previewEl = v;
}
function stopPreview() { if (previewEl) { previewEl.pause(); previewEl.remove(); previewEl = null; } }

const dlg = $("#player"), pv = $("#player-video");
let playStart = 0;
function openPlayer(p) {
  stopPreview();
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

function buildField() {
  layer.innerHTML = `
    <div class="field-ui">
      <h2>Rice field: 30 → 60 FPS</h2>
      <p class="sub">Thousands of rice plants. Flip the renderer and watch the counter.</p>
      <div class="fps" id="fps-box"><b id="fps">--</b><span>FPS</span></div>
      <div class="seg" role="group" aria-label="Renderer">
        <button data-mode="naive" aria-pressed="true">Per-plant objects</button>
        <button data-mode="dod" aria-pressed="false">DOD + chunked mesh + sway shader</button>
      </div>
      <label>Plants <input id="plants" type="range" min="2000" max="40000" step="2000" value="20000"><output id="plants-out">20,000</output></label>
      <dl class="stats"><dt>Draw calls / frame</dt><dd id="draws">–</dd></dl>
      <p class="note">Browser re-creation of the technique, not the shipped Unity build. FPS is measured live on your device.</p>
    </div>`;
  const ui = layer.querySelector(".field-ui");
  field = createField(layer, {
    onMode: (m) => ui.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m))),
    onStats: ({ fps, draws }) => {
      $("#fps").textContent = fps;
      $("#fps-box").className = "fps " + (fps < 35 ? "low" : fps < 52 ? "mid" : "high");
      $("#draws").textContent = draws.toLocaleString("en-US");
    },
  });
  ui.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (!b) return;
    sfx("click");
    field.setMode(b.dataset.mode);
    if (b.dataset.mode === "dod" && !has("items", "shader")) {
      setTimeout(() => { if (sceneName === "field") giveItem("shader"); }, 1800);
    }
  });
  const range = ui.querySelector("#plants");
  range.addEventListener("input", () => { ui.querySelector("#plants-out").textContent = Number(range.value).toLocaleString("en-US"); });
  range.addEventListener("change", () => field.setCount(Number(range.value)));
  field.start();
}

/* ------------------------------------------------------------------ ITEMS + QUEST */

const inv = $("#inventory");
function renderInventory(fresh) {
  inv.innerHTML = ITEM_ORDER.map((k) => {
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
  const svg = sceneEl.querySelector("svg");
  if (svg && k === "atlas") svg.classList.add("took-atlas");
  if (svg && k === "burst") svg.classList.add("took-burst");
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

function updateMonitor() {
  const l1 = $("#mon-line1"), l2 = $("#mon-line2");
  if (!l1) return;
  const left = 3 - state.fixed.length;
  if (state.shipped) { l1.textContent = "Shipped ✓ 60 FPS"; l1.setAttribute("fill", "#7be08a"); }
  else if (!left) { l1.textContent = "Ready to build"; l1.setAttribute("fill", "#ffb547"); }
  else { l1.textContent = `Build failed — ${left} error${left > 1 ? "s" : ""}`; l1.setAttribute("fill", "#ff5a6a"); }
  l2.firstChild.textContent = "> click to open console";
}

function renderProgress() {
  const n = EXPLORABLE.filter((id) => has("seen", id)).length;
  $("#progress").innerHTML = `<b>Errors fixed ${state.fixed.length}/3</b><br>Explored ${n}/${EXPLORABLE.length}`;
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
  if (!has("items", "shader")) return "Look out the window. The rice field has a performance problem.";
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
    ? `<div class="panel-actions"><button class="btn" data-go="field">See the rice field demo →</button></div>` : "";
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
      <div class="panel-actions"><button class="btn" data-go="field">Try it in the rice field →</button></div>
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
};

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
  $("#panel-title").textContent = title;
  panelBody.innerHTML = html;
  panelBody.scrollTop = 0;
  panel.hidden = false;
  panel.querySelector(".panel-close").focus({ preventScroll: true });
  hideTooltip();
}
function closePanel() {
  if (!currentPanel) return;
  panel.hidden = true;
  currentPanel = null;
  if (lastHotspot && document.contains(lastHotspot)) lastHotspot.focus({ preventScroll: true });
}
panel.querySelector(".panel-close").addEventListener("click", closePanel);

panelBody.addEventListener("click", (e) => {
  const t = e.target;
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
    renderInventory(); renderProgress(); render("studio");
    speak("Fresh start. The build is broken again. Sorry, Duong.");
  }
});

function runBuild(btn) {
  btn.disabled = true;
  const log = $("#buildlog"), bar = $("#buildbar");
  const steps = ["Compiling scripts…", "Packing Sprite Atlas…", "Burst-compiling jobs…", "Baking rice chunks + sway shader…", "Stripping build size…"];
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
    if (currentPanel || dlg.open || ending.open || !bubble.hidden) return;
    speak(hintText());
  }, 15000);
}
["pointerdown", "keydown"].forEach((ev) => addEventListener(ev, poke, { passive: true }));

/* ------------------------------------------------------------------ HUD */

$("#btn-back").addEventListener("click", () => go("studio"));
$("#btn-contact").addEventListener("click", () => openPanel("contact"));
$("#btn-labels").addEventListener("click", (e) => {
  labelsOn = !labelsOn;
  e.currentTarget.setAttribute("aria-pressed", String(labelsOn));
  hideTooltip();
  renderLabels();
});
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
fit();
renderInventory();
renderProgress();
render("studio");
poke();
setTimeout(() => {
  if (!state.intro) {
    state.intro = true; save();
    speak("Quack! I'm Duckie. Duong's build is failing with 3 errors. Click around the studio to help, and get to know him on the way. The monitor is a good start.", { ms: 12000 });
  } else {
    speak("Welcome back! " + hintText());
  }
}, 700);
