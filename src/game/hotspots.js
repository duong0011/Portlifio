// Names of everything clickable. In the 3D rooms a clickable thing is a glTF node named hs_<id>
// (hs_badge_iit → "badge-iit", hs_play_<slug> → "play-<slug>").
import { PLAYABLES } from "../data/content.js";

export const HOTSPOTS = {
  // studio
  duong: "Duong — About me",
  "badge-supercent": "Supercent badge — Experience",
  "badge-iit": "IIT badge — Experience",
  "badge-maru": "Maru Studio badge — Experience",
  bookshelf: "Bookshelf — Skills",
  education: "Diploma — Education",
  door: "Door — Arcade",
  window: "Window — Grass shader demo",
  printer: "Printer — CV (PDF)",
  phone: "Phone — Contact",
  coffee: "Coffee",
  // arcade
  exit: "Back to the studio",
};
PLAYABLES.forEach((p) => (HOTSPOTS["play-" + p.slug] = p.title));

/** Always-visible short names on the labels. */
export const SHORT = {
  duong: "About me", "badge-supercent": "Supercent", "badge-iit": "IIT", "badge-maru": "Maru Studio",
  bookshelf: "Skills", education: "Education", door: "Arcade · 7 games I built", window: "Grass shader demo", printer: "CV (PDF)",
  phone: "Contact", coffee: "Coffee", exit: "Studio",
};
PLAYABLES.forEach((p) => (SHORT["play-" + p.slug] = p.short.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())));
