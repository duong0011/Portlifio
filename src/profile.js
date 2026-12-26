// Plain reading version of the portfolio, built from the same data as the game.
import { PROFILE, EXPERIENCE, SKILLS, EDUCATION, PLAYABLES, video, poster } from "./data/content.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

$("#eyebrow").textContent = `${PROFILE.role} · ${PROFILE.focus} · ${PROFILE.location}`;
$("#name").textContent = PROFILE.name;
$("#lead").textContent = PROFILE.lead;
$("#cv").href = PROFILE.cv;
$("#open-to").textContent = PROFILE.openTo;
$("#mail").href = "mailto:" + PROFILE.email;
$("#mail").textContent = PROFILE.email;
$("#year").textContent = new Date().getFullYear();

$("#timeline").innerHTML = EXPERIENCE.map((x) => `
  <li>
    <div class="when">${esc(x.when)}</div>
    <div class="what">
      <h3>${esc(x.role)} <span>@ ${esc(x.company)}</span></h3>
      <ul>${x.points.map(([t, d]) => `<li><b>${esc(t)}</b> — ${esc(d).replace("30 → 60 FPS on mid-range phones", "<em>30 → 60 FPS on mid-range phones</em>")}</li>`).join("")}</ul>
    </div>
  </li>`).join("");

$("#skill-cards").innerHTML = SKILLS.map((s) => `
  <div class="skill-card"><h3>${esc(s.title)}</h3><p class="chips">${s.items.map((i) => `<span>${esc(i)}</span>`).join("")}</p></div>`).join("");

$("#edu").innerHTML = `<b>${esc(EDUCATION.degree)}</b> — ${esc(EDUCATION.school)}, ${esc(EDUCATION.city)} · GPA ${esc(EDUCATION.gpa)}`;

function card(p) {
  const el = document.createElement("button");
  el.className = "card" + (p.wide ? " wide" : "");
  el.type = "button";
  el.innerHTML = `
    <div class="thumb">
      ${p.game ? `<img src="${poster(p.slug)}" alt="">` : `<video muted loop playsinline preload="none" poster="${poster(p.slug)}" src="${video(p.slug)}"></video>`}
      <span class="play" aria-hidden="true">▶</span>
    </div>
    <div class="meta">
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.desc)}</p>
      <div class="tags"><span>${p.game ? "Play in the browser" : "Playable Ad"}</span><span>Unity</span></div>
    </div>`;
  if (p.game) { el.addEventListener("click", () => { location.href = "./?play"; }); return el; }
  const vid = el.querySelector("video");
  el.addEventListener("mouseenter", () => { if (matchMedia("(hover:hover)").matches) vid.play().catch(() => {}); });
  el.addEventListener("mouseleave", () => vid.pause());
  el.addEventListener("click", () => openPlayer(p));
  return el;
}
PLAYABLES.forEach((p) => (p.wide ? $("#featured") : $("#grid")).appendChild(card(p)));

const dlg = $("#player"), pv = $("#player-video");
function openPlayer(p) {
  pv.src = video(p.slug);
  pv.poster = poster(p.slug);
  dlg.classList.toggle("is-wide", !!p.wide);
  $("#player-title").textContent = p.title;
  $("#player-desc").textContent = p.desc;
  dlg.showModal();
  pv.play().catch(() => {});
}
function closePlayer() { pv.pause(); pv.removeAttribute("src"); pv.load(); dlg.close(); }
dlg.querySelector(".close").addEventListener("click", closePlayer);
dlg.addEventListener("click", (e) => { if (e.target === dlg) closePlayer(); });
dlg.addEventListener("cancel", (e) => { e.preventDefault(); closePlayer(); });
