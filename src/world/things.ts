// Which thing each vertex of the merged scenery belongs to (its aThing: 0 none), so that one house or one stall can fade
// by itself though it is drawn with all the others (seeThrough.ts). A model's parts share their matrix, so they are one
// thing by themselves (thingOf); what is built of many pieces (a market stall) is drawn between startThing and endThing.
/** The side of the square texture that holds how far each thing has faded: so many ids there are. */
export const THINGS = 128;

let last = 0, group = 0, own = 0, placed: object | null = null, at: number[] = [];   // the last model's matrix, and what it held
const next = () => { if (++last >= THINGS * THINGS) throw new Error("things.ts: more things than the fade texture holds"); return last; };

/** When the field is built anew. */
export const resetThings = () => { last = group = own = 0; placed = null; at = []; };
export const startThing = () => (group = next());
export const endThing = () => { group = 0; };
/** The thing being drawn, or 0. */
export const thingNow = () => group;
/** The thing a model placed with matrix m belongs to: the same as the last part's if that was placed with this very
 *  matrix, unchanged. (A matrix may be used again for the next model; and two models may stand at one place, as the pole
 *  on its plaza.) */
export const thingOf = (matrix: { m: ArrayLike<number> }) => {
  if (group) return group;
  if (matrix !== placed || at.some((v, k) => v !== matrix.m[k])) { placed = matrix; at = Array.from(matrix.m); own = next(); }
  return own;
};
