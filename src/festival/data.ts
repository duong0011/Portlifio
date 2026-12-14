// Tết Bên Sông v2 (GDD v2.0): the festival's data. Activity IDs are stable and never reused (A05 Ô ăn quan was retired
// on 2026-12-14 and replaced by A15 Chợ hoa); the denominator of the memory journal is these 14.
// Pure data, no engine: the logic modules and the node tests import it.

export type ActivityId = "A01" | "A02" | "A03" | "A04" | "A06" | "A07" | "A08" | "A09" | "A10" | "A11" | "A12" | "A13" | "A14" | "A15";
export type Kit = "throw" | "cue" | "drag" | "rest";
export type ZoneId = "garden" | "market" | "hub" | "games" | "river";
export type Priority = "P0" | "P1" | "P2";
/** Where an activity is in the build: stub (playable placeholder), planned (shown as "Sắp ra mắt"), live. */
export type Status = "stub" | "planned" | "live";
export type Slot = "frame" | "offering" | "word" | "wish" | "light";

export interface ActivityDef {
  id: ActivityId;
  name: string;
  zone: ZoneId;
  kit: Kit;
  priority: Priority;
  status: Status;
  /** Lantern parts this activity can give; a result names the one chosen when there is a choice (pick: 1). */
  parts: string[];
  pick?: 1;
  /** A score at or above this also gives the part's gold trim (never needed to complete). */
  goldAt?: number;
  /** Best time of night (informational, HH:MM), e.g. the lion parade. */
  best?: string;
}

export const ACTIVITIES: ActivityDef[] = [
  { id: "A01", name: "Cổng Xuân", zone: "garden", kit: "rest", priority: "P0", status: "live", parts: ["frame.lotus", "light.candle"] },
  { id: "A02", name: "Đồi đom đóm", zone: "garden", kit: "rest", priority: "P1", status: "live", parts: ["light.firefly"], best: "23:00" },
  { id: "A03", name: "Ném phi tiêu", zone: "games", kit: "throw", priority: "P0", status: "live", parts: ["frame.star"], goldAt: 180 },
  { id: "A04", name: "Ném vòng", zone: "games", kit: "throw", priority: "P1", status: "live", parts: ["frame.carp"], goldAt: 90 },
  { id: "A06", name: "Lô tô", zone: "games", kit: "cue", priority: "P2", status: "live", parts: ["frame.boat"], best: "21:30" },
  { id: "A07", name: "Ẩm thực chợ nổi", zone: "market", kit: "rest", priority: "P0", status: "live", parts: ["offering.sweets"] },
  { id: "A08", name: "Gói bánh chưng", zone: "market", kit: "drag", priority: "P1", status: "live", parts: ["offering.banhchung"] },
  { id: "A09", name: "Xin chữ ông đồ", zone: "hub", kit: "drag", priority: "P1", status: "live",
    parts: ["word.phuc", "word.loc", "word.an", "word.tam", "word.tho", "word.duyen"], pick: 1 },
  { id: "A10", name: "Cây ước", zone: "hub", kit: "rest", priority: "P0", status: "live", parts: ["wish.tag"] },
  { id: "A11", name: "Trống múa lân", zone: "games", kit: "cue", priority: "P1", status: "live", parts: ["frame.lion"], best: "22:10" },
  { id: "A12", name: "Ghế đá ven sông", zone: "river", kit: "rest", priority: "P0", status: "live", parts: [] },
  { id: "A13", name: "Ngắm sao", zone: "garden", kit: "drag", priority: "P1", status: "live", parts: ["light.star"], best: "23:00" },
  { id: "A14", name: "Giao thừa: thả hoa đăng", zone: "river", kit: "rest", priority: "P0", status: "live", parts: [] },
  { id: "A15", name: "Chợ hoa", zone: "market", kit: "drag", priority: "P2", status: "live", parts: ["offering.mai", "offering.dao"], pick: 1 },
];
export const ACTIVITY = new Map(ACTIVITIES.map((a) => [a.id, a]));
export const isActivityId = (v: unknown): v is ActivityId => typeof v === "string" && ACTIVITY.has(v as ActivityId);
/** IDs of the v1 GDD that are no longer counted (kept in a save's legacy list). */
export const RETIRED = ["A05"];

export interface PartDef { id: string; slot: Slot; name: string; default?: true }
export const PARTS: PartDef[] = [
  { id: "frame.lotus", slot: "frame", name: "Hoa sen giấy", default: true },
  { id: "frame.star", slot: "frame", name: "Ngôi sao" },
  { id: "frame.carp", slot: "frame", name: "Cá chép" },
  { id: "frame.boat", slot: "frame", name: "Con thuyền" },
  { id: "frame.lion", slot: "frame", name: "Đầu lân" },
  { id: "offering.sweets", slot: "offering", name: "Mứt và kẹo" },
  { id: "offering.banhchung", slot: "offering", name: "Bánh chưng mini" },
  { id: "offering.mai", slot: "offering", name: "Cành mai" },
  { id: "offering.dao", slot: "offering", name: "Cành đào" },
  { id: "word.phuc", slot: "word", name: "Phúc" }, { id: "word.loc", slot: "word", name: "Lộc" },
  { id: "word.an", slot: "word", name: "An" }, { id: "word.tam", slot: "word", name: "Tâm" },
  { id: "word.tho", slot: "word", name: "Thọ" }, { id: "word.duyen", slot: "word", name: "Duyên" },
  { id: "wish.tag", slot: "wish", name: "Thẻ lời ước" },
  { id: "light.candle", slot: "light", name: "Nến vàng", default: true },
  { id: "light.firefly", slot: "light", name: "Ánh đom đóm" },
  { id: "light.star", slot: "light", name: "Ánh sao bạc" },
];
export const PART = new Map(PARTS.map((p) => [p.id, p]));
export const DEFAULT_PART: Record<"frame" | "light", string> = { frame: "frame.lotus", light: "light.candle" };

/** Journal milestones (count of the 14 stamps → cosmetic), from GDD v1 §07, kept in v2. */
export const MILESTONES: [number, string][] = [
  [1, "cosmetic.album"], [3, "cosmetic.duck-hat"], [5, "cosmetic.aodai"], [7, "cosmetic.mai"], [10, "cosmetic.hand-lantern"], [14, "cosmetic.postcard"],
];
export const FIRST_RELEASE_COSMETIC = "cosmetic.frame-giaothua";
export const ALL_FRAMES_COSMETIC = "cosmetic.duck-lantern-hat";

// ------------------------------------------------------------ the night (GDD v2 "Đêm giao thừa")
/** Minutes from 00:00 of the 30th. One real minute is five of the night's (36 real minutes from 21:00 to midnight). */
export const NIGHT = {
  start: 21 * 60,
  midnight: 24 * 60,
  hold: 23 * 60 + 45,        // the clock waits here until the player is at the pier
  skipFrom: 22 * 60,         // "Đón giao thừa ngay" offered from here
  skipTo: 23 * 60 + 55,
  rate: 5 / 60,              // night minutes per real second, at normal speed
  countdown: 5,              // real seconds of countdown at the pier
  banhChungCook: 30,         // night minutes in the pot
  banhChungSwapAfter: 23 * 60 + 30,   // wrapped after this, grandma swaps in one already cooked
  speeds: { normal: 1, slow: 0.5, stop: 0 },
};
export type ClockSpeed = keyof typeof NIGHT.speeds;

export type PhaseId = "market" | "parade" | "loto" | "quiet" | "gather" | "wait" | "midnight" | "newyear";
export const PHASES: { id: PhaseId; at: number; name: string }[] = [
  { id: "market", at: 21 * 60, name: "Mở hội" },
  { id: "parade", at: 22 * 60, name: "Đoàn lân diễu hành" },
  { id: "loto", at: 22 * 60 + 30, name: "Suất lô tô lớn" },
  { id: "quiet", at: 23 * 60, name: "Giờ lặng" },
  { id: "gather", at: 23 * 60 + 30, name: "Ra bến" },
  { id: "wait", at: 23 * 60 + 45, name: "Chờ giao thừa" },
  { id: "midnight", at: 24 * 60, name: "Giao thừa" },
];
/** Timed world events: fired once a night when the clock passes them; ones skipped over are not played late. */
export const EVENTS: { id: string; at: number; name: string }[] = [
  { id: "boats-dock", at: 21 * 60, name: "Thuyền chợ nổi cập kênh" },
  { id: "loto-1", at: 21 * 60 + 30, name: "Lô tô suất đầu" },
  { id: "lion-parade", at: 22 * 60, name: "Đoàn lân diễu hành" },
  { id: "lion-at-games", at: 22 * 60 + 10, name: "Lân dừng ở Sân Hội" },
  { id: "loto-2", at: 22 * 60 + 30, name: "Lô tô suất lớn" },
  { id: "lion-rest", at: 22 * 60 + 30, name: "Lân nghỉ ở sân (gọi diễn được)" },
  { id: "quiet", at: 23 * 60, name: "Giờ lặng: sao và đom đóm rõ nhất" },
  { id: "gather", at: 23 * 60 + 30, name: "Mọi người ra bến" },
];
