// Names of everything clickable. In the 3D rooms a clickable thing is a glTF node named hs_<id>
// (hs_badge_iit → "badge-iit", hs_play_<slug> → "play-<slug>").
import { PLAYABLES } from "../data/content.js";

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
  window: "Window — Grass shader demo",
  drawer: "Desk drawer",
  printer: "Printer — CV (PDF)",
  phone: "Phone — Contact",
  coffee: "Coffee",
  // arcade
  prize: "Prize counter",
  exit: "Back to the studio",
};
PLAYABLES.forEach((p) => (HOTSPOTS["play-" + p.slug] = p.title));

/** Always-visible short names on the labels. */
export const SHORT = {
  duong: "About me", monitor: "Build console", "badge-supercent": "Supercent", "badge-iit": "IIT", "badge-maru": "Maru Studio",
  bookshelf: "Skills", education: "Education", door: "Arcade · 7 ads", window: "Grass shader demo", drawer: "Drawer", printer: "CV (PDF)",
  phone: "Contact", coffee: "Coffee", prize: "Prizes", exit: "Studio",
};
PLAYABLES.forEach((p) => (SHORT["play-" + p.slug] = p.short.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())));
