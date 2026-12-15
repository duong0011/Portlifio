// The festival HUD's icons (ui.css .icon-btn, the player card's portrait): small hand-drawn pictures, flat warm fills
// under thick dark outlines, the lines a little uneven on purpose. 48 × 48, decorative (aria-hidden where used).
const svg = (body: string) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><g stroke="#3a1f0c" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;

export const ICON = {
  /** The player's hoa đăng: a lotus lantern on a leaf, its candle lit. */
  lotus: svg(`
    <ellipse cx="24" cy="12" rx="9" ry="9" fill="#ffd23f" stroke="none" opacity=".35"/>
    <path d="M6.5 33.5c5 6.8 29.6 7 35.2-.2-6.2 2.6-29 2.8-35.2.2z" fill="#6fae4a"/>
    <path d="M24 34.5c-9.5-1.2-14.8-9.6-13.2-18.6 6.6 2.6 11.6 9.4 13.2 18.6z" fill="#ef8aa1"/>
    <path d="M24 34.5c9.6-1.4 14.6-9.8 13.3-18.5-6.8 2.8-11.7 9.3-13.3 18.5z" fill="#ef8aa1"/>
    <path d="M24.2 34.6c-6.2-5.4-6.8-14.2-.3-21.6 6.6 7.2 6.2 16.2.3 21.6z" fill="#f9bcc8"/>
    <path d="M21.2 12.6c.4-3.2 1.6-5.6 2.9-8.1 1.4 2.4 2.6 4.8 2.8 8 .1 2-1.2 3.4-2.9 3.4-1.6 0-2.9-1.4-2.8-3.3z" fill="#ffd23f"/>
    <path d="M24.1 9.8c.6 1.2.9 2.2.9 3" stroke="#f2a33a" stroke-width="1.6"/>`),
  /** Sổ Tết: a red book, a gold title plate, a ribbon. */
  journal: svg(`
    <path d="M10 9.2c.1-1.6 1-2.4 2.6-2.4l23.9.8c1.8.1 2.8 1 2.7 2.8l-.8 28.4c-.1 1.8-1 2.6-2.8 2.5l-23.2-.6c-1.8 0-2.7-1-2.6-2.8z" fill="#c8322b"/>
    <path d="M14.6 7.2l-.5 33.2" stroke-width="2.2"/>
    <path d="M19.2 13.6l14.2.6-.3 8.4-14.1-.5z" fill="#ffd23f"/>
    <path d="M22 17.8h8.4" stroke-width="1.8"/>
    <path d="M23.6 30.8c.4-2.2 2.3-3.4 3.8-2.4 1.3-1.6 3.6-.8 3.6 1.2 0 2.6-3.6 4.6-4.4 5-1-.6-3.4-1.8-3-3.8z" fill="#ffd23f" stroke-width="2"/>
    <path d="M30.4 40.6l-.1 5.4 2.6-2.1 2.6 2.2.1-5.4" fill="#ffd23f" stroke-width="2.2"/>`),
  /** Ghép đèn: a red paper lantern with gold caps and a tassel. */
  lantern: svg(`
    <path d="M24 2.8v5" stroke-width="2.4"/>
    <path d="M16.6 7.8l14.6.2-1.2 4.4-12.2-.1z" fill="#ffd23f"/>
    <path d="M17.6 12.2c-11.8 4.2-11.4 21.6.2 25.8l12.6.1c11.4-4.4 11.6-21.6-.4-25.8z" fill="#c8322b"/>
    <path d="M17.6 12.4c-4 6.6-4 18.8.3 25.6M30.2 12.4c4.2 6.8 4.1 18.8-.2 25.6M24 12.3l.1 25.8" stroke-width="1.8" fill="none"/>
    <path d="M17.9 38.1l12.4.1-1.1 4.2-10.2-.1z" fill="#ffd23f"/>
    <path d="M24 42.4l-.2 3.6" stroke-width="2.4"/>
    <path d="M12.2 20.4c1.4-2.2 2.6-3.2 4.2-4" stroke="#ff8f7f" stroke-width="2" fill="none"/>`),
  /** Đón giao thừa: a clock at five to midnight, sparks round it. */
  clock: svg(`
    <path d="M7 9.5l3.6 3.2M41.4 9l-3.4 3.4M4.4 23.6h3.8M40.2 24h3.6M24.4 2.6l-.1 3.6" stroke="#ffd23f" stroke-width="2.6"/>
    <path d="M24.2 9.6c8.8-.2 15.4 6.6 15.2 15.2-.1 8.6-6.6 14.8-15.4 14.8-8.6.2-15.2-6.6-15.2-15.2.1-8.8 6.8-14.6 15.4-14.8z" fill="#fff3d6"/>
    <path d="M24.2 13.4v1.8M24.4 34v1.8M13.6 24.6h1.8M33.2 24.4h1.8" stroke-width="2.2"/>
    <path d="M24.2 24.6l.1-8.4M24.2 24.6l-4.2-6.2" stroke-width="2.6"/>
    <circle cx="24.2" cy="24.6" r="2.4" fill="#c8322b" stroke-width="1.8"/>
    <path d="M15 40.6l-2.4 3.6M33.6 40.4l2.4 3.6" stroke-width="2.6"/>`),
  /** Đêm mới: a gold crescent and a star. */
  moon: svg(`
    <path d="M28.6 6.6c-11 1.6-17.4 12.6-13.8 23 3.2 9.4 14.8 13.8 24.2 8.4-9.4.2-16.4-7.6-15.6-16.6.4-6.2 2.6-10.8 5.2-14.8z" fill="#ffd23f"/>
    <path d="M20.6 15.2c-1.6 2.4-2.4 5-2.4 7.8" stroke="#fff3c0" stroke-width="2" fill="none"/>
    <path d="M37.4 9.6l1.3 3.2 3.4.4-2.6 2.2.8 3.4-2.9-1.8-3 1.8.8-3.4-2.6-2.2 3.4-.4z" fill="#fff3d6" stroke-width="2"/>`),
  /** Mùng Một: a red envelope (lì xì) with a gold coin. */
  envelope: svg(`
    <path d="M12.4 5.8l23.4.6c1.8 0 2.8 1 2.8 2.8l-.6 31c0 1.8-1 2.8-2.8 2.7l-22.6-.4c-1.8 0-2.8-1-2.8-2.8l.4-31.2c0-1.8 1-2.7 2.2-2.7z" fill="#c8322b"/>
    <path d="M10.4 12.4c8 7.4 19.6 7.6 28 .2" stroke-width="2.4" fill="none"/>
    <path d="M24.6 20.4c3.6 0 6.4 2.8 6.4 6.4 0 3.6-2.8 6.4-6.6 6.4-3.6 0-6.2-2.8-6.2-6.4 0-3.6 2.8-6.4 6.4-6.4z" fill="#ffd23f"/>
    <path d="M23 25.2l3.2-.1.1 3.2-3.2.1z" fill="#c8322b" stroke-width="1.8"/>`),
} as const;
