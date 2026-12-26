// The stylised model kits (characters, riverside props) made in Blender: each GLB is loaded once and taken apart into
// plain geometry with its flat material colours baked into vertex colours, so the riverside's own shaders can draw them
// merged (props) or instanced (people). Nothing from the GLB stays in the scene.
//
// Kit conventions (the briefs): one root object per model, named char_<id> or env_<id>; a character's parts are its
// children char_<id>_body / _legL / _legR / _armL / _armR with their origins at the hip and shoulder pivots; the model
// faces Blender's -Y (Babylon +z after the glTF import) and stands on Z = 0; glowing materials end in "_glow".
import type { Scene } from "@babylonjs/core/scene";
import type { Node } from "@babylonjs/core/node";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/loaders/glTF/2.0";

/** One part of a model: its triangles in the model's frame (origin on the floor, facing +z), its pivot in that frame. */
export interface Part {
  role: string;          // "" for a whole prop; body / legL / legR / armL / armR for a character
  glow: boolean;         // made of "_glow" materials: drawn unlit, in the glow layer
  pivot: Vector3;
  p: number[]; n: number[]; c: number[]; i: number[];
  tris: number;
}
export type Model = { name: string; parts: Part[]; min: Vector3; max: Vector3 };
export type Kit = Map<string, Model>;

const ROOT = /^(char|env)_[a-z0-9_]+$/i;
// how bright a glowing material shows: lanterns and windows full, bulbs less, painted sign boards least (they burn white)
const glowBoost = (name: string) => /sign|menu|letter/i.test(name) ? 0.85 : /festoon|bulb|string|paper_lantern|silk/i.test(name) ? 1.3 : 1.05;

export async function loadKit(url: string, scene: Scene): Promise<Kit> {
  const box = await LoadAssetContainerAsync(url, scene);
  const kit: Kit = new Map();
  const isRoot = (n: Node) => ROOT.test(n.name) && !(n.parent && ROOT.test(n.parent.name));
  const world = (n: Node): Matrix => {
    const chain: Node[] = [];
    for (let k: Node | null = n; k; k = k.parent) chain.unshift(k);
    for (const k of chain) (k as AbstractMesh).computeWorldMatrix?.(true);
    return (n as AbstractMesh).getWorldMatrix();
  };
  const tmp = new Vector3(), nn = new Vector3();
  for (const mesh of box.meshes) {
    const P = mesh.getVerticesData(VertexBuffer.PositionKind), N = mesh.getVerticesData(VertexBuffer.NormalKind), I = mesh.getIndices();
    if (!P || !N || !I) continue;
    let root: Node | null = mesh;
    while (root && !isRoot(root)) root = root.parent;
    if (!root) continue;
    // the node right under the root on the way up: the part (a multi-material mesh is a node with _primitive children)
    let partNode: Node = mesh;
    while (partNode !== root && partNode.parent !== root) partNode = partNode.parent!;
    const partName = partNode.name.replace(/_primitive\d+$/, "");
    const role = partName === root.name ? "" : partName.slice(root.name.length + 1);
    const origin = world(root).getTranslation();
    const L = world(mesh).multiply(Matrix.Translation(-origin.x, -origin.y, -origin.z));
    const pivot = partNode === root ? Vector3.Zero() : world(partNode).getTranslation().subtract(origin);
    const mat = mesh.material as PBRMaterial | null;
    // see-through glass (display cases): left out, so what is behind it shows; its opaque glints stay
    if (mat && mat.alpha < 0.6) continue;
    const glow = !!mat && /_glow$/i.test(mat.name);
    const base = mat?.albedoColor ?? { r: 1, g: 1, b: 1 };
    const em = mat?.emissiveColor;
    const rgb = glow
      ? (em && em.r + em.g + em.b > 0.05 ? [em.r, em.g, em.b] : [base.r, base.g, base.b]).map((v) => v * glowBoost(mat!.name))
      : [base.r, base.g, base.b];
    const VC = mesh.getVerticesData(VertexBuffer.ColorKind);
    // a paper lantern glows brightest through its middle and dims toward its top and bottom (not one flat colour)
    let lanternY: [number, number] | null = null;
    if (glow && /paper_lantern/i.test(mat!.name)) {
      let lo = Infinity, hi = -Infinity;
      for (let k = 1; k < P.length; k += 3) { lo = Math.min(lo, P[k]); hi = Math.max(hi, P[k]); }
      lanternY = [(lo + hi) / 2, Math.max(1e-4, (hi - lo) / 2)];
    }

    let model = kit.get(root.name);
    if (!model) kit.set(root.name, model = { name: root.name, parts: [], min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) });
    let part = model.parts.find((q) => q.role === role && q.glow === glow);
    if (!part) model.parts.push(part = { role, glow, pivot, p: [], n: [], c: [], i: [], tris: 0 });
    const first = part.p.length / 3;
    for (let k = 0; k < P.length / 3; k++) {
      Vector3.TransformCoordinatesFromFloatsToRef(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], L, tmp);
      Vector3.TransformNormalFromFloatsToRef(N[k * 3], N[k * 3 + 1], N[k * 3 + 2], L, nn);
      nn.normalize();
      part.p.push(tmp.x, tmp.y, tmp.z); part.n.push(nn.x, nn.y, nn.z);
      model.min.minimizeInPlace(tmp); model.max.maximizeInPlace(tmp);
      const vc = VC ? [VC[k * 4], VC[k * 4 + 1], VC[k * 4 + 2]] : [1, 1, 1];
      if (lanternY) { const t = (P[k * 3 + 1] - lanternY[0]) / lanternY[1], f = 0.6 + 0.4 * (1 - t * t); vc[0] *= f; vc[1] *= f * f; vc[2] *= f * f * f; }
      part.c.push(rgb[0] * vc[0], rgb[1] * vc[1], rgb[2] * vc[2], glow ? 0 : 1);
    }
    // Geo meshes keep Babylon's default front face, which in this right-handed scene is the opposite of glTF's
    // counter-clockwise: swap each triangle, unless a mirrored transform has already swapped it
    const flip = L.determinant() > 0;
    for (let k = 0; k < I.length; k += 3) {
      if (flip) part.i.push(first + I[k], first + I[k + 2], first + I[k + 1]);
      else part.i.push(first + I[k], first + I[k + 1], first + I[k + 2]);
    }
    part.tris += I.length / 3;
  }
  box.dispose();
  return kit;
}

/** Loads a kit, or resolves to an empty one if the file is missing or broken (the boxes stay then). */
export const tryKit = (url: string, scene: Scene) =>
  loadKit(url, scene).catch((e) => { console.warn(`kit ${url}:`, e); return new Map() as Kit; });

/** Several kits as one (a missing file only leaves its models out). */
export async function loadKits(urls: string[], scene: Scene): Promise<Kit> {
  const all: Kit = new Map();
  for (const kit of await Promise.all(urls.map((u) => tryKit(u, scene)))) for (const [k, v] of kit) all.set(k, v);
  return all;
}
