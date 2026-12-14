// Vertical slice P0 (GDD v2 phase 2): the pure rules behind A03 darts, A07 tasting, A10 the wish tree, the three night
// phases the slice shows, and Vịt's hints. No engine: festival.ts and the darts dialog use these, the tests check them.
import { ACTIVITIES, DEFAULT_PART, NIGHT, PART } from "./data.ts";
import { cleanWish, type SaveV2 } from "./save.ts";
import { pips } from "./lantern.ts";
import type { XZ } from "./layout.ts";

// ------------------------------------------------------------ A03 darts
export const DARTS = { count: 5, period: 1.2 };
/** Board rings as a fraction of the board's radius, and their points (5 darts: at most 250; gold from 180). */
export const DART_RINGS: [number, number][] = [[0.12, 50], [0.32, 30], [0.6, 20], [1, 10]];
/**
 * Where a dart lands, in board units (radius 1 = the board's edge): the aim, minus a drop for a weak throw (power 1 is
 * flat, power 0 falls 0.6 below), plus the hand's sway at release. Assist halves both.
 */
export function dartLanding(aim: { x: number; y: number }, power: number, sway: { x: number; y: number }, assist = false): { x: number; y: number } {
  const k = assist ? 0.5 : 1, drop = (1 - Math.min(1, Math.max(0, power))) * 0.6 * k;
  return { x: aim.x + sway.x * k, y: aim.y + sway.y * k + drop };   // +y is down on the board
}
export const dartScore = (p: { x: number; y: number }) => { const r = Math.hypot(p.x, p.y); for (const [rad, pts] of DART_RINGS) if (r <= rad) return pts; return 0; };
/** The hand's sway (board units) at time t: a slow figure of eight; smaller with the assist. */
export const dartSway = (t: number, assist = false) => { const a = assist ? 0.05 : 0.11; return { x: a * Math.sin(t * 1.7), y: a * Math.sin(t * 3.1) * 0.8 }; };

// ------------------------------------------------------------ A07 the floating market: three boats, a dish each
export const DISHES: { id: string; name: string; at: XZ }[] = [
  { id: "che-troi-nuoc", name: "Chè trôi nước", at: [55.3, -46] },
  { id: "banh-xeo", name: "Bánh xèo", at: [55.3, -41] },
  { id: "hu-tieu", name: "Hủ tiếu", at: [55.3, -30] },
];
/** Taste a dish: true when it is new. The first dish tasted completes A07 (its offering part). */
export function taste(save: SaveV2, dishId: string): { isNew: boolean; count: number } {
  if (!DISHES.some((d) => d.id === dishId)) return { isNew: false, count: save.foodTasted.length };
  const isNew = !save.foodTasted.includes(dishId);
  if (isNew) save.foodTasted.push(dishId);
  return { isNew, count: DISHES.filter((d) => save.foodTasted.includes(d.id)).length };
}

// ------------------------------------------------------------ A10 the wish tree
/** Hang a wish: plain text, cleaned and capped; empty is refused. Returns the stored wish or null. */
export function hangWish(save: SaveV2, text: string): string | null {
  const w = cleanWish(text);
  if (!w) return null;
  save.wish = w;
  return w;
}

// ------------------------------------------------------------ the slice's three night phases (of the director's seven)
export type Mood = "festive" | "quiet" | "newyear";
/** Lights and crowd mood: lively until 23:00, quiet (dimmer, stars clearer) until midnight, then the new year. */
export const moodAt = (clockMin: number, midnightDone: boolean): Mood =>
  midnightDone || clockMin >= NIGHT.midnight ? "newyear" : clockMin >= 23 * 60 ? "quiet" : "festive";
export const MOOD_LIGHT: Record<Mood, number> = { festive: 1, quiet: 0.72, newyear: 1.15 };
export const MOOD_TEXT: Record<Mood, string> = {
  festive: "Mở hội: chợ, quầy và cây ước đều đang mở.",
  quiet: "Giờ lặng: đèn dịu đi, sao rõ hơn. Chuẩn bị ra bến.",
  newyear: "Chúc mừng năm mới!",
};

// ------------------------------------------------------------ Vịt: the next useful thing to do
const ZONE_WORD: Record<string, string> = { garden: "Vườn Xuân", market: "Chợ Bến", hub: "Sân Đình", games: "Sân Hội", river: "Bờ Sông" };
export function hintFor(save: SaveV2): string {
  const n = save.night, l = save.lantern, p = pips(l), has = (id: string) => save.unlockedParts.includes(id), done = (id: string) => save.completedActivityIds.includes(id as never);
  if (n.midnightDone) return "Đèn của bạn đã trôi ra sông. Bấm “Mùng Một” để đón sáng năm mới, hoặc “Đêm mới” để làm thêm một chiếc.";
  if (n.clockMin >= NIGHT.hold) return "Ra bến cuối trục, đứng trên bến để đón giao thừa.";
  const b = save.banhChung;
  if (b.state === "ready" || (b.state === "boiling" && b.startClockMin !== null && n.clockMin >= Math.min(b.startClockMin + NIGHT.banhChungCook, NIGHT.hold)))
    return "Bánh chưng chín rồi! Ra nồi bánh ở Chợ Bến lấy nhé.";
  // a part unlocked but not on the lantern yet
  // (a slot still empty, or still holding its default, while a part for it is unlocked)
  const unequipped = save.unlockedParts.filter((id) => {
    const part = PART.get(id);
    if (!part || id === DEFAULT_PART.frame || id === DEFAULT_PART.light || (part.slot === "wish" && !save.wish)) return false;
    const now = l[part.slot];
    return now === null || now === DEFAULT_PART[part.slot as "frame" | "light"];
  });
  if (unequipped.length) return `Bạn có ${PART.get(unequipped[0])!.name} chưa gắn. Ra bàn ghép ở Sân Đình nhé.`;
  if (n.clockMin >= 22 * 60 && n.clockMin < 22 * 60 + 10 && !done("A11")) return "Đoàn lân đang diễu hành về Sân Hội. Ra sân đánh trống cùng lân nhé!";
  if (!p.frame && !has("frame.star")) return "Quầy phi tiêu ven sông, bên trái cổng: ném xong là được khung Ngôi sao.";
  if (!p.offering && !has("offering.sweets")) return "Thuyền chợ nổi ở Chợ Bến bên phải: nếm một món để có Lễ vật.";
  if (!p.message && !save.wish) return "Cây ước ở Sân Đình: viết một lời ước để treo lên đèn.";
  if (l.light === DEFAULT_PART.light && !done("A02") && !done("A13")) return "Muốn đổi ánh sáng cho đèn? Ngồi xem đom đóm ở hõm nước bên trái cổng, hoặc lên đồi sao bên phải.";
  const left = ACTIVITIES.filter((a) => a.id !== "A14" && !done(a.id));
  if (left.length) {
    const a = left[0];
    return `Sổ Tết còn ${left.length} hoạt động. Thử: ${a.name} ở ${ZONE_WORD[a.zone]}.`;
  }
  if (n.clockMin < NIGHT.skipFrom) return "Đèn đã có đủ. Dạo hội tới 22:00 thì có thể bấm “Đón giao thừa ngay”.";
  return "Đèn đã có đủ. Bấm “Đón giao thừa ngay” hoặc dạo tới 23:45 rồi ra bến.";
}
