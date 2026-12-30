// Single source of truth for everything the game and profile.html show.
// Edit text here; both pages pick it up.

export const PROFILE = {
  name: "Truong Tan Duong",
  role: "Unity Developer",
  focus: "Playable Ads",
  location: "Ho Chi Minh City, Vietnam",
  years: "Nearly 3 years",
  email: "duongtruong0011@gmail.com",
  cv: "assets/CV_Truong_Tan_Duong_Unity_Developer.pdf",
  lead:
    "I build mobile game systems, playable ads and internal tools in Unity & C#. " +
    "Nearly 3 years shipping gameplay, with a soft spot for custom shaders, " +
    "Data-Oriented Design and squeezing out frames on mid-range phones.",
  summary:
    "Unity Developer with nearly 3 years of experience building mobile game systems, internal tools " +
    "and performance-critical features in C#. Writes custom shaders, applies Data-Oriented Design and " +
    "reduces draw calls and build size so games run smoothly on mid-range devices. Uses AI-assisted " +
    "development workflows. Works closely with game designers to turn design specs into " +
    "polished, stable gameplay, and builds tools that help the whole team ship faster.",
  openTo: "Open to Unity / gameplay / playable roles.",
};

export const EXPERIENCE = [
  {
    id: "supercent",
    company: "Supercent Vietnam",
    role: "Game Development, AI Game Group · Unity Developer (Playable Ads)",
    when: "Aug 2026 – Present",
    badge: "SUPERCENT",
    color: "#ffb547",
    points: [
      ["AI Game Group: full development", "Take part in the full development of games, from game design through to the final build."],
      ["AI Game Group: design & balance", "Contribute to game design and balance gameplay."],
      ["AI Game Group: art support", "Support the art side of production alongside development work."],
      ["Playable development", "Build playable ads in Unity from game design specs, polished and engaging."],
      ["Large-scale field rendering", "Rebuilt a 2D field of thousands of rice plants with Data-Oriented Design, chunked meshes and a sway shader instead of per-plant GameObjects, which raised the frame rate on mid-range phones."],
      ["UI draw calls", "Cut UI draw calls by packing UI sprites into Sprite Atlases."],
      ["Shaders & build size", "Custom lightweight mobile shaders; build size trimmed to strict playable-network limits."],
      ["Internal tools & AI", "Unity tools that speed up the team, with AI integrated into the workflow."],
    ],
  },
  {
    id: "iit",
    company: "IIT",
    role: "Unity Developer",
    when: "Aug 2025 – Jul 2026",
    badge: "IIT",
    color: "#5ad1ff",
    points: [
      ["Core architecture", "Static data and asset management via Addressables; Zenject + Signal Bus for a decoupled codebase."],
      ["Combat & attributes", "Attribute system with Buff/Debuff, interchangeable Active/Passive skills with CC, DoT and stat effects."],
      ["AI", "Unit behaviour with State Machines; movement/targeting via the Strategy pattern."],
      ["Progression & economy", "Equipment upgrade / merge / reforge, teammate star & level-up, gacha."],
      ["Performance", "Burst Compiler, Job System and object pooling to remove frame drops in heavy combat."],
      ["UI", "Responsive UGUI layouts consistent across mobile aspect ratios."],
    ],
  },
  {
    id: "maru",
    company: "Maru Studio",
    role: "Unity Developer",
    when: "Jan 2024 – May 2025",
    badge: "MARU",
    color: "#7be08a",
    points: [
      ["Gameplay features", "Inventory systems, in-game shops and interactive tutorials."],
      ["Quality", "Code optimization and bug fixing for efficiency and scalability."],
    ],
  },
];

export const SKILLS = [
  { title: "Game development", items: ["Unity", "C#", "Addressables", "Burst", "Job System", "Zenject", "Signal Bus", "Playable Ads"] },
  { title: "Graphics & optimization", items: ["Custom shaders", "Data-Oriented Design", "Mesh chunking", "Draw call reduction", "Sprite Atlas", "Build size", "Object pooling"] },
  { title: "Tools & workflow", items: ["Unity editor tools", "AI in tools", "AI-assisted dev", "Git"] },
  { title: "Languages", items: ["C#", "C++", "English (fluent)", "Russian (fluent)"] },
];

export const EDUCATION = {
  degree: "Bachelor's in Information Security",
  school: "ITMO University",
  city: "Saint Petersburg, Russia",
  gpa: "4.3 / 5.0",
};

// `wide: true` = landscape video (wide video dialog). The first entry is the big centre cabinet in the Arcade.
// `game: true` = also played in the browser (game.js openGame): a Play button stands beside its video, whose own first
// picture is <slug>-clip.jpg (<slug>.jpg is the game's card on the plain profile).
// `screen: true` = the Arcade cabinet's screen has another shape than the video: it plays assets/videos/<slug>-screen.mp4
// (the video fitted in, a blurred copy of it filling the rest) with poster <slug>-screen.jpg.
export const PLAYABLES = [
  { slug: "abyss-harvest", title: "Abyss Harvest", short: "ABYSS HARVEST", desc: "My survivor-like mobile game in portrait: one joystick, auto-attacks, room-by-room chapters and a shop after every room.", screen: true, game: true },
  { slug: "pizza-ready-ocean-rescue", title: "Pizza Ready — Ocean Rescue", short: "OCEAN RESCUE", desc: "Playable ad for Pizza Ready: ocean rescue theme.", wide: true, screen: true },
  { slug: "pizza-ready-halloween", title: "Pizza Ready — Halloween", short: "HALLOWEEN", desc: "Playable ad for Pizza Ready: Halloween theme." },
  { slug: "amusement-park", title: "Smash Down — Amusement Park", short: "AMUSEMENT PARK", desc: "Playable ad for Smash Down: amusement park theme." },
  { slug: "water-park", title: "Smash Down — Water Park", short: "WATER PARK", desc: "Playable ad for Smash Down: water park theme." },
  { slug: "floating-water", title: "Smash Down — Floating Water", short: "FLOATING WATER", desc: "Playable ad for Smash Down: floating water theme." },
  { slug: "target-smash", title: "Target Smash", short: "TARGET SMASH", desc: "Playable ad for Target Smash." },
  { slug: "pizza-ready", title: "Pizza Ready", short: "PIZZA READY", desc: "Playable ad for Pizza Ready." },
];

export const video = (slug) => `assets/videos/${slug}.mp4`;
export const poster = (slug) => `assets/posters/${slug}.jpg`;
/** What the video player shows until the video starts: a picture of the video's own shape. */
export const clipPoster = (p) => poster(p.game ? p.slug + "-clip" : p.slug);
/** What an Arcade cabinet's screen shows (see `screen` above). */
const screenSlug = (slug) => (PLAYABLES.find((p) => p.slug === slug)?.screen ? slug + "-screen" : slug);
export const screenVideo = (slug) => video(screenSlug(slug));
export const screenPoster = (slug) => poster(screenSlug(slug));
