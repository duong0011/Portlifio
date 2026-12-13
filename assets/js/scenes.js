// Scene art, drawn as SVG in a 1920×1080 space.
// Every clickable thing is a <g class="hs" data-hs="id">; its label comes from HOTSPOTS.
import { EXPERIENCE, PLAYABLES, poster } from "../data/content.js";

export const W = 1920, H = 1080;

export const HOTSPOTS = {
  // studio
  duong: "Duong — About me",
  monitor: "Monitor — Build console",
  "badge-supercent": "Supercent badge — Experience",
  "badge-iit": "IIT badge — Experience",
  "badge-maru": "Maru Studio badge — Experience",
  bookshelf: "Bookshelf — Skills",
  education: "Diploma — Education",
  door: "Door — Arcade",
  window: "Window — Rice field",
  drawer: "Desk drawer",
  printer: "Printer — CV (PDF)",
  phone: "Phone — Contact",
  coffee: "Coffee",
  // arcade
  prize: "Prize counter",
  exit: "Back to the studio",
};
PLAYABLES.forEach((p) => (HOTSPOTS["play-" + p.slug] = p.title));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const hs = (id, inner) =>
  `<g class="hs" data-hs="${id}" tabindex="0" role="button" aria-label="${esc(HOTSPOTS[id])}">${inner}</g>`;

// deterministic pseudo-random so the art never changes between loads
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

/* ------------------------------------------------------------------ STUDIO */

function books() {
  const r = rng(7);
  const colors = ["#c8433a", "#3a6fb0", "#e0a63a", "#4a8f5a", "#8a5ab0", "#d7d1c2", "#2f9aa6", "#b05a3a"];
  const shelves = [[186, 322], [346, 482], [506, 642], [666, 822]];
  let out = "";
  shelves.forEach(([y0, y1], si) => {
    let x = 1640;
    const end = si === 3 ? 1780 : 1852;
    while (x < end) {
      const w = 14 + Math.floor(r() * 16);
      if (x + w > end) break;
      const h = (y1 - y0) * (0.62 + r() * 0.3);
      const c = colors[Math.floor(r() * colors.length)];
      const lean = r() < 0.08 && x > 1660;
      out += lean
        ? `<rect x="${x}" y="${y1 - h}" width="${w}" height="${h}" rx="2" fill="${c}" transform="rotate(-12 ${x + w} ${y1})"/>`
        : `<rect x="${x}" y="${y1 - h}" width="${w}" height="${h}" rx="2" fill="${c}"/><rect x="${x + 3}" y="${y1 - h + 10}" width="${w - 6}" height="3" fill="#000" opacity=".18"/>`;
      x += w + (lean ? 10 : 2);
    }
  });
  return out;
}

function badge(exp, cx) {
  const id = "badge-" + exp.id;
  return hs(id, `
    <path d="M${cx - 26} 214 L${cx} 262 L${cx + 26} 214" fill="none" stroke="${exp.color}" stroke-width="6" stroke-linejoin="round"/>
    <circle cx="${cx - 26}" cy="214" r="7" fill="#c8433a"/><circle cx="${cx + 26}" cy="214" r="7" fill="#c8433a"/>
    <rect x="${cx - 6}" y="256" width="12" height="12" rx="2" fill="#9aa3b8"/>
    <rect x="${cx - 42}" y="266" width="84" height="112" rx="9" fill="#eef0f5"/>
    <rect x="${cx - 42}" y="266" width="84" height="26" rx="9" fill="${exp.color}"/>
    <rect x="${cx - 42}" y="282" width="84" height="10" fill="${exp.color}"/>
    <circle cx="${cx}" cy="318" r="17" fill="#c9cfdc"/>
    <circle cx="${cx}" cy="313" r="8" fill="#8d95a8"/><path d="M${cx - 13} 332 q13 -14 26 0" fill="#8d95a8"/>
    <text x="${cx}" y="358" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="${exp.badge.length > 6 ? 11 : 14}" fill="#1c2030">${exp.badge}</text>
    <rect x="${cx - 26}" y="364" width="52" height="5" rx="2" fill="#c9cfdc"/>`);
}

export function studioSVG(state) {
  const cls = [state.unlocked && "unlocked", state.items.includes("atlas") && "took-atlas"].filter(Boolean).join(" ");
  let r = rng(31);
  const stars = Array.from({ length: 26 }, () => {
    return `<circle class="twinkle" cx="${1178 + r() * 364}" cy="${140 + r() * 170}" r="${1 + r() * 1.8}" fill="#fff"/>`;
  }).join("");
  r = rng(90);
  const cityLights = Array.from({ length: 22 }, (_, i) => {
    return `<rect x="${1180 + i * 17}" y="${372 - r() * 26}" width="6" height="${4 + r() * 22}" fill="${r() > .5 ? "#ffcf7a" : "#5ad1ff"}" opacity=".75"/>`;
  }).join("");
  r = rng(140);
  const reflections = Array.from({ length: 12 }, () => {
    return `<rect x="${1190 + r() * 340}" y="${420 + r() * 70}" width="${16 + r() * 30}" height="2.5" rx="1" fill="#ffcf7a" opacity="${.25 + r() * .4}"/>`;
  }).join("");
  const rice = Array.from({ length: 70 }, (_, i) => {
    const x = 1176 + i * 5.4, h = 10 + ((i * 37) % 13);
    return `<path d="M${x} 506 q${(i % 3) - 1} -${h / 2} ${((i % 5) - 2) * 1.5} -${h}" stroke="#2e6a42" stroke-width="2" fill="none"/>`;
  }).join("");

  return `<svg viewBox="0 0 ${W} ${H}" class="${cls}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121726"/><stop offset="1" stop-color="#1b2133"/></linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241c15"/><stop offset="1" stop-color="#120e0a"/></linearGradient>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070c1f"/><stop offset=".7" stop-color="#1a2a55"/><stop offset="1" stop-color="#28396b"/></linearGradient>
    <radialGradient id="lampLight" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient>
    <radialGradient id="screenGlow"><stop offset="0" stop-color="#5ad1ff" stop-opacity=".28"/><stop offset="1" stop-color="#5ad1ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="vignette" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <clipPath id="winClip"><rect x="1174" y="134" width="372" height="372"/></clipPath>
  </defs>

  <rect width="${W}" height="840" fill="url(#wall)"/>
  <rect y="822" width="${W}" height="20" fill="#0c0f17"/>
  <rect y="840" width="${W}" height="240" fill="url(#floor)"/>
  <g stroke="#000" opacity=".22">${[880, 930, 990, 1055].map((y) => `<line x1="0" x2="${W}" y1="${y}" y2="${y}"/>`).join("")}</g>
  <ellipse cx="1010" cy="965" rx="560" ry="72" fill="#2a1f33"/>
  <ellipse cx="1010" cy="965" rx="500" ry="56" fill="none" stroke="#3b2c48" stroke-width="6"/>

  <!-- door to the arcade -->
  ${hs("door", `
    <polygon points="140,826 380,826 470,935 60,935" fill="#ff6ad5" opacity=".07"/>
    <rect x="130" y="250" width="260" height="576" rx="6" fill="#141a29" stroke="#262e45" stroke-width="12"/>
    <rect x="166" y="290" width="188" height="200" rx="6" fill="#181f31" stroke="#232b40" stroke-width="4"/>
    <rect x="166" y="520" width="188" height="270" rx="6" fill="#181f31" stroke="#232b40" stroke-width="4"/>
    <rect x="376" y="262" width="8" height="560" fill="#ff6ad5" opacity=".55"/>
    <circle cx="350" cy="560" r="11" fill="#ffb547"/>
    <g class="neon" filter="url(#glow)">
      <rect x="138" y="140" width="244" height="76" rx="14" fill="#0a0d16" stroke="#5ad1ff" stroke-width="4"/>
      <text x="260" y="193" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="44" letter-spacing="4" fill="#ff8ae0">ARCADE</text>
    </g>`)}

  <!-- career corkboard -->
  <rect x="468" y="186" width="336" height="236" rx="10" fill="#4a3524" stroke="#2c1f15" stroke-width="9"/>
  <g opacity=".25" fill="#2c1f15">${((r) => Array.from({ length: 30 }, () => `<circle cx="${480 + r() * 312}" cy="${198 + r() * 212}" r="${1.5 + r() * 2}"/>`).join(""))(rng(5))}</g>
  <text x="636" y="408" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="15" letter-spacing="3" fill="#d9c7a5" opacity=".8">CAREER · 2024 → NOW</text>
  ${badge(EXPERIENCE[2], 530)}${badge(EXPERIENCE[1], 636)}${badge(EXPERIENCE[0], 742)}

  <!-- diploma + matryoshka -->
  ${hs("education", `
    <rect x="842" y="186" width="176" height="134" rx="4" fill="#efe5cb" stroke="#6b5536" stroke-width="9"/>
    <text x="930" y="226" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="17" fill="#3a2d1d">ITMO</text>
    <rect x="874" y="238" width="112" height="4" fill="#9b8a69"/><rect x="884" y="250" width="92" height="4" fill="#9b8a69"/><rect x="874" y="262" width="112" height="4" fill="#9b8a69"/>
    <circle cx="990" cy="294" r="13" fill="#c8433a"/><path d="M984 304 l-4 14 l10 -6 l10 6 l-4 -14" fill="#c8433a"/>
    <rect x="852" y="388" width="160" height="10" rx="3" fill="#4a3a28"/>
    <g><ellipse cx="884" cy="366" rx="16" ry="22" fill="#c8433a"/><circle cx="884" cy="340" r="12" fill="#c8433a"/><circle cx="884" cy="342" r="8" fill="#f3dcc2"/><ellipse cx="884" cy="370" rx="9" ry="10" fill="#ffd23f" opacity=".85"/></g>
    <g><ellipse cx="926" cy="372" rx="12" ry="16" fill="#3a6fb0"/><circle cx="926" cy="353" r="9" fill="#3a6fb0"/><circle cx="926" cy="354" r="6" fill="#f3dcc2"/><ellipse cx="926" cy="375" rx="6" ry="7" fill="#ffd23f" opacity=".85"/></g>
    <g><ellipse cx="960" cy="377" rx="9" ry="11" fill="#4a8f5a"/><circle cx="960" cy="364" r="7" fill="#4a8f5a"/><circle cx="960" cy="365" r="4.5" fill="#f3dcc2"/></g>
    <g><ellipse cx="986" cy="381" rx="6" ry="7" fill="#e0a63a"/><circle cx="986" cy="372" r="5" fill="#e0a63a"/></g>`)}

  <!-- window to the rice field -->
  ${hs("window", `
    <rect x="1160" y="120" width="400" height="400" rx="8" fill="#0d1222" stroke="#2b3350" stroke-width="14"/>
    <g clip-path="url(#winClip)">
      <rect x="1174" y="134" width="372" height="372" fill="url(#sky)"/>
      ${stars}
      <circle cx="1480" cy="196" r="28" fill="#f4e7c3"/><circle cx="1468" cy="188" r="6" fill="#e2d4ae"/>
      <path d="M1174 380 L1546 380 L1546 506 L1174 506 Z" fill="#0c1a35"/>
      ${cityLights}
      <path d="M1290 238 L1300 238 L1312 384 L1278 384 Z" fill="#3a4568"/>
      <g stroke="#5c6a95" stroke-width="1.6">${[1180, 1210, 1240, 1270].map((x) => `<line x1="1295" y1="246" x2="${x}" y2="384"/>`).join("")}${[1320, 1350, 1380, 1410].map((x) => `<line x1="1295" y1="246" x2="${x}" y2="384"/>`).join("")}</g>
      <rect x="1174" y="382" width="372" height="7" fill="#3a4568"/>
      ${reflections}
      <rect x="1174" y="488" width="372" height="20" fill="#16301f"/>
      ${rice}
    </g>
    <line x1="1360" y1="128" x2="1360" y2="512" stroke="#2b3350" stroke-width="10"/>
    <line x1="1168" y1="322" x2="1552" y2="322" stroke="#2b3350" stroke-width="10"/>
    <rect x="1148" y="514" width="424" height="16" rx="3" fill="#232a40"/>`)}

  <!-- bookshelf = skills -->
  ${hs("bookshelf", `
    <rect x="1622" y="170" width="250" height="670" rx="6" fill="#2b2119" stroke="#1d1611" stroke-width="10"/>
    ${[328, 488, 648].map((y) => `<rect x="1628" y="${y - 6}" width="238" height="12" fill="#1d1611"/>`).join("")}
    ${books()}
    <g transform="translate(1786 760)"><rect x="0" y="22" width="56" height="44" rx="6" fill="#c8733a"/><path d="M28 24 C10 -10 -6 10 4 22 M28 24 C46 -14 66 8 52 22 M28 24 C28 -20 30 -20 28 24" stroke="#4a8f5a" stroke-width="7" fill="none" stroke-linecap="round"/></g>
    <g font-family="Space Grotesk" font-weight="700" font-size="12" fill="#d9c7a5" letter-spacing="1.5" opacity=".75">
      <text x="1747" y="342" text-anchor="middle">GAME DEV</text><text x="1747" y="502" text-anchor="middle">GFX · OPTIMIZATION</text>
      <text x="1747" y="662" text-anchor="middle">TOOLS · WORKFLOW</text><text x="1712" y="836" text-anchor="middle">LANGUAGES</text>
    </g>
    <g transform="translate(1660 112)"><rect x="0" y="40" width="60" height="18" rx="4" fill="#3a6fb0"/><path d="M8 40 q22 -50 44 0" fill="#4a8f5a"/></g>`)}

  <!-- lamp -->
  <polygon points="722,490 640,640 980,640 750,452" fill="url(#lampLight)"/>
  <ellipse cx="612" cy="638" rx="40" ry="8" fill="#2a2f40"/>
  <path d="M612 634 L630 470 L716 448" stroke="#3a4158" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M690 430 L750 452 L722 490 Z" fill="#ffb547"/>
  <circle cx="736" cy="474" r="9" fill="#fff4d6"/>

  <!-- desk -->
  <ellipse cx="1040" cy="520" rx="260" ry="160" fill="url(#screenGlow)"/>
  <rect x="560" y="640" width="984" height="24" rx="4" fill="#4a3829"/>
  <rect x="582" y="664" width="40" height="176" fill="#2e241b"/>
  <rect x="1298" y="664" width="224" height="176" fill="#2e241b"/>
  ${hs("drawer", `
    <rect x="1314" y="680" width="192" height="68" rx="6" fill="#3a2d22" stroke="#241b14" stroke-width="4"/>
    <rect x="1384" y="708" width="52" height="10" rx="5" fill="#ffb547"/>
    <g class="lock" transform="translate(1474 696)"><rect x="-12" y="8" width="24" height="20" rx="4" fill="#8d95a8"/><path d="M-7 8 v-6 a7 7 0 0 1 14 0 v6" stroke="#8d95a8" stroke-width="4" fill="none"/></g>
    <g class="atlas-peek" transform="translate(1334 648)"><rect width="44" height="34" rx="3" fill="#1e2a40" stroke="#5ad1ff" stroke-width="2.5"/><rect x="5" y="5" width="15" height="11" fill="#ffb547"/><rect x="24" y="5" width="15" height="11" fill="#ff6ad5"/><rect x="5" y="19" width="15" height="10" fill="#7be08a"/><rect x="24" y="19" width="15" height="10" fill="#5ad1ff"/></g>`)}
  <rect x="1314" y="758" width="192" height="68" rx="6" fill="#3a2d22" stroke="#241b14" stroke-width="4"/>
  <rect x="1384" y="786" width="52" height="10" rx="5" fill="#6b5536"/>

  <!-- monitor -->
  ${hs("monitor", `
    <rect x="1022" y="600" width="38" height="42" fill="#232a40"/>
    <ellipse cx="1041" cy="642" rx="62" ry="8" fill="#232a40"/>
    <rect x="886" y="404" width="310" height="202" rx="12" fill="#0b0d12" stroke="#2b3350" stroke-width="6"/>
    <rect x="898" y="416" width="286" height="178" rx="4" fill="#0d1726"/>
    <g opacity=".9">
      <rect x="912" y="430" width="60" height="7" rx="3" fill="#ff6ad5"/><rect x="978" y="430" width="90" height="7" rx="3" fill="#5ad1ff"/>
      <rect x="926" y="446" width="120" height="7" rx="3" fill="#8d95a8"/><rect x="1052" y="446" width="40" height="7" rx="3" fill="#ffb547"/>
      <rect x="926" y="462" width="70" height="7" rx="3" fill="#7be08a"/><rect x="1002" y="462" width="110" height="7" rx="3" fill="#8d95a8"/>
      <rect x="912" y="478" width="40" height="7" rx="3" fill="#ff6ad5"/>
      <rect x="926" y="494" width="150" height="7" rx="3" fill="#8d95a8"/>
    </g>
    <rect x="906" y="514" width="270" height="70" rx="4" fill="#090f19"/>
    <text id="mon-line1" x="916" y="540" font-family="JetBrains Mono, monospace" font-size="17" font-weight="600" fill="#ff5a6a">Build failed — 3 errors</text>
    <text id="mon-line2" x="916" y="566" font-family="JetBrains Mono, monospace" font-size="15" fill="#b9c8dc">&gt; click to open console<tspan class="blink">_</tspan></text>
    <g transform="translate(1148 380)"><ellipse cx="14" cy="22" rx="16" ry="11" fill="#ffd23f"/><circle cx="22" cy="10" r="9" fill="#ffd23f"/><path d="M30 10 l8 2 l-8 3z" fill="#ff8a3d"/><circle cx="24" cy="8" r="1.6" fill="#15161c"/></g>`)}
  <rect x="930" y="614" width="200" height="24" rx="5" fill="#1d2232"/>
  <g fill="#2c3348">${Array.from({ length: 12 }, (_, i) => `<rect x="${938 + i * 16}" y="619" width="12" height="6" rx="1.5"/><rect x="${938 + i * 16}" y="628" width="12" height="6" rx="1.5"/>`).join("")}</g>

  <!-- duong (drawn after the desk props so his arm sits on the keyboard) -->
  ${hs("duong", `
    <rect x="738" y="506" width="36" height="184" rx="14" fill="#d9534f"/>
    <rect x="746" y="520" width="8" height="150" rx="4" fill="#f08a7e"/>
    <rect x="740" y="672" width="152" height="24" rx="10" fill="#d9534f"/>
    <rect x="748" y="674" width="136" height="6" rx="3" fill="#f08a7e"/>
    <rect x="805" y="696" width="14" height="110" rx="3" fill="#a3acbf"/>
    <path d="M756 820 L868 820 M812 804 L812 820" stroke="#a3acbf" stroke-width="10" stroke-linecap="round"/>
    <circle cx="756" cy="826" r="8" fill="#3a4258"/><circle cx="868" cy="826" r="8" fill="#3a4258"/><circle cx="812" cy="826" r="8" fill="#3a4258"/>
    <rect x="884" y="662" width="24" height="148" rx="11" fill="#363e54"/>
    <ellipse cx="890" cy="816" rx="22" ry="9" fill="#5c6478"/>
    <rect x="822" y="650" width="118" height="30" rx="14" fill="#4b5673"/>
    <rect x="910" y="658" width="28" height="152" rx="12" fill="#4b5673"/>
    <path d="M908 806 h48 a10 10 0 0 1 0 18 h-48 z" fill="#e8ebf2"/><rect x="908" y="820" width="56" height="5" rx="2" fill="#8d95a8"/>
    <path d="M776 676 L772 548 Q776 500 830 496 Q882 496 888 546 L884 676 Z" fill="#3a4f8a"/>
    <path d="M782 516 Q798 486 830 492" stroke="#2c3e70" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M800 560 L806 668" stroke="#2c3e70" stroke-width="4" fill="none"/>
    <path d="M856 532 Q878 588 884 616 L936 626" stroke="#3a4f8a" stroke-width="26" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="922" y="614" width="16" height="22" rx="6" fill="#2c3e70"/>
    <ellipse cx="948" cy="626" rx="13" ry="9" fill="#e2b48a"/>
    <rect x="818" y="476" width="26" height="28" fill="#d7a77c"/>
    <circle cx="834" cy="452" r="40" fill="#e2b48a"/>
    <path d="M794 458 Q790 408 836 406 Q880 408 876 440 Q858 426 836 438 Q816 446 810 478 Z" fill="#15161c"/>
    <circle cx="818" cy="460" r="8" fill="#d7a77c"/>
    <circle cx="862" cy="452" r="4" fill="#15161c"/>
    <path d="M866 474 q-6 4 -12 2" stroke="#8a5a3a" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M810 444 Q822 400 862 424" stroke="#5ad1ff" stroke-width="8" fill="none" stroke-linecap="round"/>
    <rect x="800" y="440" width="20" height="34" rx="8" fill="#5ad1ff"/>`)}

  <!-- coffee -->
  ${hs("coffee", `
    <g class="steam" stroke="#c9cfdc" stroke-width="3" fill="none" opacity=".6"><path d="M1206 586 q-8 -12 0 -24 q8 -12 0 -24"/><path d="M1222 586 q-8 -12 0 -24 q8 -12 0 -24"/></g>
    <rect x="1194" y="594" width="42" height="46" rx="7" fill="#e8ebf2"/>
    <path d="M1236 604 q18 0 18 14 q0 14 -18 14" stroke="#e8ebf2" stroke-width="6" fill="none"/>
    <rect x="1200" y="606" width="30" height="5" fill="#c8433a"/>`)}

  <!-- phone -->
  ${hs("phone", `
    <path d="M1280 640 L1294 610 L1308 640 Z" fill="#2a2f40"/>
    <rect x="1276" y="560" width="46" height="78" rx="8" fill="#0b0d12" stroke="#3a4158" stroke-width="3"/>
    <rect x="1281" y="566" width="36" height="64" rx="4" fill="#12203a"/>
    <rect x="1288" y="584" width="22" height="16" rx="2" fill="none" stroke="#5ad1ff" stroke-width="2.5"/><path d="M1288 586 l11 8 l11 -8" stroke="#5ad1ff" stroke-width="2.5" fill="none"/>
    <circle cx="1316" cy="566" r="7" fill="#ffb547"/>`)}

  <!-- printer -->
  ${hs("printer", `
    <rect x="1400" y="556" width="96" height="40" fill="#fff"/>
    <text x="1448" y="580" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="14" fill="#1c2030">CV</text>
    <rect x="1380" y="586" width="140" height="54" rx="8" fill="#cfd5e2"/>
    <rect x="1394" y="600" width="112" height="8" rx="4" fill="#8d95a8"/>
    <circle cx="1500" cy="624" r="5" fill="#7be08a"/>`)}

  <rect width="${W}" height="${H}" fill="url(#vignette)" pointer-events="none"/>
</svg>`;
}

/* ------------------------------------------------------------------ ARCADE */

// screen rect of each cabinet, in scene units (also used to place hover previews)
const SMALL = { w: 200, sw: 140, sh: 249 };
const BIG = { w: 440, sw: 384, sh: 216 };
const SLOTS = [960, 150, 380, 610, 1310, 1540, 1770];
const COLORS = ["#ffb547", "#5ad1ff", "#ff6ad5", "#7be08a"];

export function cabinetScreens() {
  return PLAYABLES.map((p, i) => {
    const big = i === 0, c = big ? BIG : SMALL, cx = SLOTS[i];
    return { slug: p.slug, x: cx - c.sw / 2, y: big ? 336 : 312, w: c.sw, h: c.sh };
  });
}

function cabinet(p, i, screen) {
  const big = i === 0, c = big ? BIG : SMALL, cx = SLOTS[i], col = COLORS[i % COLORS.length];
  const x0 = cx - c.w / 2;
  const panelY = screen.y + screen.h + 26;
  return hs("play-" + p.slug, `
    <rect x="${x0 - 6}" y="812" width="${c.w + 12}" height="16" rx="4" fill="#000" opacity=".45"/>
    <rect x="${x0}" y="236" width="${c.w}" height="584" rx="10" fill="#1a1530" stroke="${col}" stroke-width="3"/>
    <rect x="${x0 + 8}" y="244" width="${c.w - 16}" height="50" rx="6" fill="${col}"/>
    <text x="${cx}" y="277" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="${big ? 26 : p.short.length > 11 ? 16 : 19}" letter-spacing="1" fill="#120e22">${esc(p.short)}</text>
    <rect x="${screen.x - 10}" y="${screen.y - 10}" width="${screen.w + 20}" height="${screen.h + 20}" rx="8" fill="#07060d"/>
    <image href="${poster(p.slug)}" x="${screen.x}" y="${screen.y}" width="${screen.w}" height="${screen.h}" preserveAspectRatio="xMidYMid slice"/>
    <rect x="${screen.x}" y="${screen.y}" width="${screen.w}" height="${screen.h}" fill="none" stroke="#fff" stroke-opacity=".08"/>
    <polygon points="${x0 + 8},${panelY} ${x0 + c.w - 8},${panelY} ${x0 + c.w + 4},${panelY + 56} ${x0 - 4},${panelY + 56}" fill="#241d42" stroke="${col}" stroke-width="2"/>
    <circle cx="${cx - (big ? 90 : 40)}" cy="${panelY + 26}" r="${big ? 11 : 8}" fill="#ff5a6a"/><rect x="${cx - (big ? 92 : 42)}" y="${panelY + 8}" width="4" height="18" fill="#c9cfdc"/>
    <circle cx="${cx + (big ? 30 : 10)}" cy="${panelY + 30}" r="${big ? 10 : 8}" fill="${col}"/><circle cx="${cx + (big ? 62 : 34)}" cy="${panelY + 30}" r="${big ? 10 : 8}" fill="#5ad1ff"/>
    <rect x="${cx - 26}" y="${panelY + 92}" width="52" height="70" rx="6" fill="#120e22" stroke="${col}" stroke-opacity=".6"/>
    <rect x="${cx - 4}" y="${panelY + 104}" width="8" height="22" rx="3" fill="${col}" class="neon"/>
    <text x="${cx}" y="${panelY + 150}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="17" font-weight="600" fill="${col}">▶ WATCH</text>`);
}

export function arcadeSVG(state) {
  const screens = cabinetScreens();
  const grid = [];
  for (let k = -12; k <= 12; k++) grid.push(`<line x1="${960 + k * 40}" y1="822" x2="${960 + k * 260}" y2="1080"/>`);
  [850, 885, 930, 990, 1060].forEach((y) => grid.push(`<line x1="0" x2="${W}" y1="${y}" y2="${y}"/>`));
  const cls = state.items.includes("burst") ? "took-burst" : "";
  return `<svg viewBox="0 0 ${W} ${H}" class="${cls}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="awall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0a1a"/><stop offset="1" stop-color="#1d1535"/></linearGradient>
    <linearGradient id="afloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a1230"/><stop offset="1" stop-color="#07050d"/></linearGradient>
    <filter id="aglow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <radialGradient id="avig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>
  </defs>
  <rect width="${W}" height="822" fill="url(#awall)"/>
  <rect y="822" width="${W}" height="258" fill="url(#afloor)"/>
  <g stroke="#ff6ad5" stroke-opacity=".22" stroke-width="2">${grid.join("")}</g>
  <g filter="url(#aglow)" class="neon">
    <text x="960" y="128" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="72" letter-spacing="10" fill="none" stroke="#5ad1ff" stroke-width="3">PLAYABLE ARCADE</text>
  </g>
  <text x="960" y="178" text-anchor="middle" font-family="Inter" font-weight="600" font-size="24" fill="#c9b8ff">7 playable ads Duong built in Unity · hover to preview, click to watch</text>
  ${PLAYABLES.map((p, i) => cabinet(p, i, screens[i])).join("")}

  ${hs("prize", `<g transform="translate(0 -18)">
    <text x="1700" y="868" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="30" letter-spacing="5" fill="#ffb547" filter="url(#aglow)">PRIZES</text>
    <rect x="1520" y="884" width="360" height="176" rx="12" fill="#241b3d" stroke="#ffb547" stroke-width="3"/>
    <rect x="1520" y="884" width="360" height="22" rx="10" fill="#ffb547"/>
    <g class="burst-peek" transform="translate(1552 936)">
      <rect width="80" height="80" rx="10" fill="#1b2a3a" stroke="#7be08a" stroke-width="3"/>
      ${[14, 32, 50, 66].map((d) => `<rect x="${d - 3}" y="-10" width="6" height="10" fill="#7be08a"/><rect x="${d - 3}" y="80" width="6" height="10" fill="#7be08a"/>`).join("")}
      <path d="M46 14 L26 44 L40 44 L32 68 L56 34 L42 34 Z" fill="#ffd23f"/>
    </g>
    <text x="1766" y="966" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="21" fill="#fff4d6">Watch any demo</text><text x="1766" y="996" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="21" fill="#fff4d6">for 5 seconds</text><text x="1766" y="1030" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="21" fill="#ffb547">= 1 prize</text></g>`)}

  ${hs("exit", `
    <rect x="40" y="904" width="280" height="96" rx="14" fill="#0b0d12" stroke="#5ad1ff" stroke-width="3"/>
    <text x="180" y="965" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="34" fill="#5ad1ff">← STUDIO</text>`)}
  <rect width="${W}" height="${H}" fill="url(#avig)" pointer-events="none"/>
</svg>`;
}
