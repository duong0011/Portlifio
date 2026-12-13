// Edit this list to rename projects, change descriptions or reorder.
// `wide: true` = landscape video shown as the featured banner.
const PROJECTS = [
  {
    slug: "pizza-ready-ocean-rescue",
    title: "Pizza Ready — Ocean Rescue",
    desc: "Playable ad for Pizza Ready: an ocean-rescue themed level built in Unity.",
    tags: ["Playable Ad", "Unity", "16:9"],
    wide: true,
  },
  {
    slug: "pizza-ready-halloween",
    title: "Pizza Ready — Halloween",
    desc: "Halloween-themed playable for Pizza Ready.",
    tags: ["Playable Ad", "Unity"],
  },
  {
    slug: "amusement-park",
    title: "Smash Down — Amusement Park",
    desc: "Playable ad for Smash Down: amusement park theme.",
    tags: ["Playable Ad", "Unity"],
  },
  {
    slug: "water-park",
    title: "Smash Down — Water Park",
    desc: "Playable ad for Smash Down: water park theme.",
    tags: ["Playable Ad", "Unity"],
  },
  {
    slug: "floating-water",
    title: "Smash Down — Floating Water",
    desc: "Playable ad for Smash Down: floating water theme.",
    tags: ["Playable Ad", "Unity"],
  },
  {
    slug: "target-smash",
    title: "Target Smash",
    desc: "Arcade smash-the-target playable.",
    tags: ["Playable Ad", "Unity"],
  },
  {
    slug: "pizza-ready",
    title: "Pizza Ready",
    desc: "Playable ad for Pizza Ready.",
    tags: ["Playable Ad", "Unity"],
  },
];

const v = (s) => `assets/videos/${s}.mp4`;
const p = (s) => `assets/posters/${s}.jpg`;

function card(proj) {
  const el = document.createElement("button");
  el.className = "card" + (proj.wide ? " wide" : "");
  el.type = "button";
  el.innerHTML = `
    <div class="thumb">
      <video muted loop playsinline preload="none" poster="${p(proj.slug)}" src="${v(proj.slug)}"></video>
      <span class="play" aria-hidden="true">▶</span>
    </div>
    <div class="meta">
      <h3>${proj.title}</h3>
      <p>${proj.desc}</p>
      <div class="tags">${proj.tags.map((t) => `<span>${t}</span>`).join("")}</div>
    </div>`;
  const vid = el.querySelector("video");
  // Hover preview on desktop only (no download until the user points at it).
  el.addEventListener("mouseenter", () => { if (matchMedia("(hover:hover)").matches) vid.play().catch(() => {}); });
  el.addEventListener("mouseleave", () => { vid.pause(); });
  el.addEventListener("click", () => openPlayer(proj));
  return el;
}

const featured = document.getElementById("featured");
const grid = document.getElementById("grid");
PROJECTS.forEach((proj) => (proj.wide ? featured : grid).appendChild(card(proj)));

// Modal player
const dlg = document.getElementById("player");
const pv = document.getElementById("player-video");
function openPlayer(proj) {
  pv.src = v(proj.slug);
  pv.poster = p(proj.slug);
  dlg.classList.toggle("is-wide", !!proj.wide);
  document.getElementById("player-title").textContent = proj.title;
  document.getElementById("player-desc").textContent = proj.desc;
  dlg.showModal();
  pv.play().catch(() => {});
}
function closePlayer() { pv.pause(); pv.removeAttribute("src"); pv.load(); dlg.close(); }
dlg.querySelector(".close").addEventListener("click", closePlayer);
dlg.addEventListener("click", (e) => { if (e.target === dlg) closePlayer(); });
dlg.addEventListener("cancel", (e) => { e.preventDefault(); closePlayer(); });

document.getElementById("year").textContent = new Date().getFullYear();
