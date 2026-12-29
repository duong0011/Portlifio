// The festival HUD's icons (ui.css .icon-btn, the player card's portrait): the painted pictures of
// public/assets/ui/dusk/icons, decorative (alt empty: the label beside each says what it is).
const picture = (name: string) => `<img src="assets/ui/dusk/icons/${name}.webp" alt="" width="48" height="48" draggable="false">`;

export const ICON = {
  /** The player's hoa đăng. */
  lotus: picture("lotus"),
  /** Sổ Tết. */
  journal: picture("journal"),
  /** Ghép đèn. */
  lantern: picture("lantern"),
  /** Đón giao thừa. */
  clock: picture("clock"),
  /** Đêm mới. */
  moon: picture("moon"),
  /** Khám phá. */
  compass: picture("compass"),
  /** Mùng Một: a lì xì envelope. */
  envelope: picture("envelope"),
} as const;
