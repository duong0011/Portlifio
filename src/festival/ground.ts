// Walkable ground with height (GDD v2 phase 1, from phase 0's finding: the field was flat and only "not past the bank"
// plus circles). Regions: the pier's deck out over the river, the star hill (a mound you walk up), the canal (water you
// cannot walk into) with the promenade bridge over its mouth and the arched footbridge across. Pure: the player asks it
// where it may stand and at what height; the block-out and the tests use the same numbers.
import { AXIS, CANAL, HILL, PIER } from "./layout.ts";

const smooth = (v: number) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
/** Player radius used against region edges (as player.ts uses 0.28 against circles). */
export const R = 0.28;
/** How far from the bank the player may go anywhere off the pier (as player.ts). */
export const BANK_GAP = 0.7;
/** The promenade's width from the bank (riverside.ts PROM.to): the bridge over the canal's mouth spans it. */
export const PROMENADE = 5.8;
export const FOOTBRIDGE_RISE = 0.7;

export interface Ground {
  /** Move (x, z) to the nearest place the player may stand. */
  constrain(x: number, z: number): [number, number];
  /** The floor's height at (x, z) (0 = the field; the promenade's own 0.035 is added by the river). */
  y(x: number, z: number): number;
  onPier(x: number, z: number): boolean;
  inCanal(x: number, z: number): boolean;
}

export function createGround(bankZ: (x: number) => number): Ground {
  const pierBank = bankZ(AXIS.x);
  const pierEnd = pierBank - PIER.length;
  const onDeck = (x: number, z: number) => Math.abs(x - AXIS.x) <= PIER.half - R && z < bankZ(x) + BANK_GAP;
  // the canal's water: between its walls, from the promenade's inner edge to its south end; its mouth under the
  // promenade bridge and the footbridge across are walkable
  const canalSouthEdge = (x: number) => bankZ(x) + PROMENADE;   // the promenade bridge's inland side
  const inCanal = (x: number, z: number) =>
    x > CANAL.x0 && x < CANAL.x1 && z > canalSouthEdge(x) && z < CANAL.south && Math.abs(z - CANAL.bridgeZ) > CANAL.bridgeHalf;

  return {
    onPier: (x, z) => onDeck(x, z),
    inCanal,
    constrain(x, z) {
      // the river: past the bank only onto the pier's deck, and not off its end or its sides
      const minZ = bankZ(x) + BANK_GAP;
      if (z < minZ) {
        if (Math.abs(x - AXIS.x) <= PIER.half - R) z = Math.max(z, pierEnd + R);
        else if (Math.abs(x - AXIS.x) <= PIER.half + R && z < pierBank) {
          // beside the deck over the water: back onto the deck or the bank, whichever is nearer
          const toDeck = Math.abs(x - AXIS.x) - (PIER.half - R), toBank = minZ - z;
          if (toDeck < toBank) x = AXIS.x + Math.sign(x - AXIS.x || 1) * (PIER.half - R);
          else z = minZ;
        } else z = minZ;
      }
      // the canal: out of the water to the nearest wall or the footbridge
      if (x > CANAL.x0 - R && x < CANAL.x1 + R && z > canalSouthEdge(x) && z < CANAL.south + R && Math.abs(z - CANAL.bridgeZ) > CANAL.bridgeHalf - R) {
        const options: [number, number, number][] = [
          [x - (CANAL.x0 - R), CANAL.x0 - R, z],
          [CANAL.x1 + R - x, CANAL.x1 + R, z],
          [CANAL.south + R - z, x, CANAL.south + R],
        ];
        const side = z < CANAL.bridgeZ ? CANAL.bridgeZ - CANAL.bridgeHalf + R : CANAL.bridgeZ + CANAL.bridgeHalf - R;
        options.push([Math.abs(z - side), x, side]);
        options.push([z - canalSouthEdge(x), x, canalSouthEdge(x)]);   // back onto the promenade bridge
        options.sort((a, b) => a[0] - b[0]);
        [, x, z] = options[0];
      }
      return [x, z];
    },
    y(x, z) {
      let y = 0;
      // the pier: a ramp of 1.2 m up from the promenade, then the deck
      if (Math.abs(x - AXIS.x) <= PIER.half + R && z < pierBank + 1.2) y = Math.max(y, PIER.top * smooth((pierBank + 1.2 - z) / 1.2));
      // the hill: a smooth mound
      const d = Math.hypot(x - HILL.c[0], z - HILL.c[1]);
      if (d < HILL.r) y = Math.max(y, HILL.top * (0.5 + 0.5 * Math.cos(Math.PI * (d / HILL.r))));
      // the footbridge: an arch across the canal
      if (x > CANAL.x0 - 1 && x < CANAL.x1 + 1 && Math.abs(z - CANAL.bridgeZ) <= CANAL.bridgeHalf) {
        y = Math.max(y, FOOTBRIDGE_RISE * Math.sin(Math.PI * smooth((x - CANAL.x0 + 1) / (CANAL.x1 - CANAL.x0 + 2))));
      }
      return y;
    },
  };
}
