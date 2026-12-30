// The 3D world: one Babylon engine, one scene per room (studio, arcade, field) loaded from GLB files built in Blender.
// Clickable things are glTF nodes named hs_<id>; named planes (monitor_screen, face_*, marquee_*, screen_*…) get
// textures painted at runtime. If a GLB is missing, a blocky stand-in with the same names is built so the game runs.

import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Vector3, Matrix } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { STUDIO, studioLights } from "./studioLight";
import { loadSky, plainSky } from "./studioSky";
import { footShade } from "./footShade";
import { modelUrl } from "./modelUrl";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { ColorCurves } from "@babylonjs/core/Materials/colorCurves";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { VideoTexture } from "@babylonjs/core/Materials/Textures/videoTexture";
import "@babylonjs/core/Engines/Extensions/engine.videoTexture";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { Material } from "@babylonjs/core/Materials/material";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/core/Culling/ray";
import "@babylonjs/core/Rendering/depthRendererSceneComponent";
import "@babylonjs/loaders/glTF/2.0";
import { createGrass, type Grass, type GrassStats } from "./grass";
import { startLoop } from "./effects";
import { createSky, type Sky } from "./sky";
import { createAtmosphere } from "./atmosphere";
import { createSkyDome, SKY } from "./skyDome";
import { paintOver } from "./painterly";
import { createFieldLight, type FieldLight } from "./fieldLight";
import { createRiverside, type Riverside } from "./riverside";
import { createPlayer, type Player } from "./player";
import { loadKits, type Kit } from "./kit";
import { CloseUp, type Kind, type Mode, type FreeRect } from "./closeup";
import { rigDuong, type DuongRig } from "./duong";
import { roomZoom } from "./roomZoom";
import { loadRigs, type Rigs } from "./rig";
import { createBlobShadows } from "./blobShadow";
export type { Kind, Mode, FreeRect };

// the stylised field models (Blender, public/assets/models/kit_v2, remodelled in blender-remodel/; the first low-poly kit
// stays in kit/): riverside props E1-E4, more stalls and the food they sell E5, Tết decorations E6, the
// new Tết props E7, the festival's props (GDD) E8 game booths, E9 market and food, E10 culture, E11 decor; the last boxes
// replaced: E12 structures, E13 garden and the scholar, E14 riverside game booths, E15 lion dance, E16 the hoa đăng's
// parts, E17 the festival's ground and effects; env_lantern_hoian the Hội An silk lantern that replaces E6's
// env_tet_lantern_red (blender-remodel/hoian_lantern); the duck pet X; env_dusk_S* the stalls redone for the painted dusk village
// (blender-remodel/dusk/import_dusk.py), over the older ones of the same names (later files win). The kit's characters
// (characters_A-E, P: about 19 MB over the wire) are not loaded: every one of them is in the rigs (RIG_FILES), and the
// riverside crowd only falls back to a kit figure for a model the rigs lack.
const KIT_DIR = "kit_v2";
const KIT_FILES = ["env_E1", "env_E2", "env_E3", "env_E4", "env_E5", "env_E6", "env_E7", "env_E8", "env_E9", "env_E10", "env_E11", "env_E12", "env_E13", "env_E14", "env_E15", "env_E16", "env_E17", "env_lantern_hoian", "pets_X", "env_dusk_S1", "env_dusk_S2", "env_dusk_S3"];

// the characters rigged and keyframed in Blender (blender-rig/ → public/assets/models/rig; the kit_v2 characters rigged
// with the same rig_lib by blender-remodel/rig_v2/build_rig_v2.py → rig_v2): the player and the riverside people on the
// field, Duong at his desk in the studio. Paths are under public/assets/models. The field's player is Minh
// (rig_v2/player_minh, converted from Owen's Minh_Character_Pack by blender-remodel/minh_player/convert_minh.py); the
// rig_lib player rig_v2/characters_P is kept, and switching back is putting it in player_minh's place.
// rig_v2/dusk_C* are the people redone for the painted dusk village (they replace rig_v2/characters_A-E; nobody may be in
// two files, these load side by side); blender-remodel/dusk/import_dusk.py writes them and checks this list.
const RIG_FILES: Partial<Record<RoomName, string[]>> = {
  field: ["rig_v2/player_minh", "rig_v2/dusk_C1", "rig_v2/dusk_C2", "rig_v2/dusk_C3"],
  studio: ["rig/duong_studio"],
};

export type RoomName = "studio" | "arcade" | "field";

export interface WorldState {
  seen: string[];
}
export interface Painters {
  /** Draws a named plane's texture. Return false if the name is not handled. */
  paint(name: string, ctx: CanvasRenderingContext2D, w: number, h: number, state: WorldState): boolean;
  /** Pixel size for a named plane (aspect from the model). */
  size(name: string): [number, number] | null;
  /** Poster image for an arcade screen. */
  poster(slug: string): string;
  /** What the cabinet's screen plays on hover. */
  video(slug: string): string;
}

const AMBER = new Color3(1, 0.71, 0.28), WHITE = new Color3(0.82, 0.86, 0.95), CYAN = new Color3(0.35, 0.82, 1);
const mobile = matchMedia("(pointer: coarse)").matches;

/** hs_play_<slug> → play-<slug>, hs_badge_<x> → badge-<x>, hs_<x> → <x> */
export function hotspotId(name: string): string | null {
  if (!name.startsWith("hs_")) return null;
  const rest = name.slice(3);
  if (rest.startsWith("play_")) return "play-" + rest.slice(5);
  if (rest.startsWith("badge_")) return "badge-" + rest.slice(6);
  return rest;
}

/** The hotspot a room is left by for another one (and come back in by): null in the field, which has no door. */
function portalTo(room: RoomName, other: RoomName): string | null {
  if (room === "studio") return other === "field" ? "window" : "door";
  if (room === "arcade") return "exit";
  return null;
}
/**
 * Direction (portal → camera) to fly up to a door: both doors are in a left wall (facing +X), so come at them almost
 * head-on, a little from the front of the room, rather than slanting in from the room view. The window keeps the default.
 */
function portalView(id: string): Vector3 | null {
  return id === "door" || id === "exit" ? new Vector3(1, 0.12, 0.3) : null;
}

export class World {
  readonly engine: Engine;
  scene: Scene | null = null;
  room: RoomName | null = null;
  camera: Camera | null = null;
  grass: Grass | null = null;
  player: Player | null = null;
  /** The field's riverside and model kit (for the Tết fair's booths, world/fair.ts); null in the other rooms. */
  river: Riverside | null = null;
  kit: Kit | null = null;
  /** The field's night sky (sky.ts): where its fireworks burst, for the stargazing on the hill. */
  sky: Sky | null = null;
  /** The field's light (fieldLight.ts): refresh() after static things are built there. */
  light: FieldLight | null = null;
  private air: ReturnType<typeof createAtmosphere> | null = null;
  hotspots = new Map<string, { node: TransformNode; meshes: AbstractMesh[] }>();
  /** Which hs_<id> nodes are clickable; other hs_ nodes in a GLB stay plain props. */
  knows: (id: string) => boolean = () => true;
  onActivate: (id: string) => void = () => {};
  onHover: (id: string | null) => void = () => {};
  onMiss: () => void = () => {};
  onGrassStats: (s: GrassStats) => void = () => {};
  /** How a hotspot reacts: picked up (Item Inspection), zoomed to, or a way out. */
  kindOf: (id: string) => Kind = () => "zoom";
  /** Part of the screen free of panels, where close-ups centre the object. */
  freeRect: () => FreeRect = () => ({ left: 0, top: 0, width: innerWidth, height: innerHeight });
  /** Direction (object → camera) to zoom in from, for objects the default front view does not suit. */
  viewOf: (id: string) => [number, number, number] | null = () => null;
  /** room → inspect / focus / travel and back */
  onMode: (m: Mode) => void = () => {};
  closeup: CloseUp | null = null;
  private duong: DuongRig | null = null;
  /** Screen position of each hotspot's label anchor, refreshed every frame (CSS px). */
  onLabels: (pos: Map<string, { x: number; y: number; visible: boolean }>) => void = () => {};

  private highlight: HighlightLayer | null = null;
  private hovered: string | null = null;
  private selected: string | null = null;
  private state: WorldState | null = null;
  private seenColor = new Map<string, Color3>();
  private painted = new Map<string, DynamicTexture>();
  private video: { slug: string; tex: VideoTexture; prev: BaseTexture | null; mat: PBRMaterial | StandardMaterial } | null = null;
  private loadingStudio: Scene | null = null;
  private headNode: TransformNode | null = null;

  constructor(readonly canvas: HTMLCanvasElement, readonly painters: Painters) {
    this.engine = new Engine(canvas, !mobile, { stencil: true, preserveDrawingBuffer: false, powerPreference: "high-performance" }, true);
    this.engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2));
    addEventListener("resize", () => { this.engine.resize(); this.fitCamera(); });
    let failed = false;
    this.engine.runRenderLoop(() => {
      const scene = this.scene;
      if (this.paused || scene === this.loadingStudio || !scene?.activeCamera) return;   // covered by a game, or a room is still loading
      try { scene.render(); }
      catch (e) { if (!failed) { failed = true; console.error(e); } }   // never let one bad frame stop the loop
    });
  }

  /** Stop drawing while something covers the whole screen (Abyss Harvest, game.js). */
  paused = false;

  // ---------------------------------------------------------------- rooms
  async enter(room: RoomName, state: WorldState) {
    this.state = state;
    const old = this.scene;
    this.grass?.dispose(); this.grass = null;
    this.player?.dispose(); this.player = null;
    this.river = null; this.kit = null; this.sky = null;
    this.light?.dispose(); this.light = null; this.air = null;
    this.video = null;
    this.hotspots.clear();
    this.painted.clear();

    const scene = new Scene(this.engine);
    scene.useRightHandedSystem = true;               // glTF space: no handedness flip
    scene.skipPointerMovePicking = false;
    scene.clearColor = new Color4(0.043, 0.051, 0.075, 1);
    // Finish installing grain uniforms before the first material compiles.
    this.loadingStudio = room === "studio" ? scene : null;
    this.scene = scene;
    this.room = room;

    // the field's stylised models (characters, riverside props) load alongside the room
    const fieldKit = room === "field" ? loadKits(KIT_FILES.map((f) => modelUrl(`${KIT_DIR}/${f}.glb`)), scene) : null;
    const rigFiles = RIG_FILES[room];
    const roomRigs: Promise<Rigs> = rigFiles ? loadRigs(rigFiles.map((f) => modelUrl(`${f}.glb`)), scene) : Promise.resolve(new Map());
    const morning = room === "studio" ? loadSky(STUDIO.sunDir).catch((e) => { console.error("no morning sky:", e); return plainSky(STUDIO.background); }) : null;
    let cam: Camera | null = null;
    try {
      const c = await LoadAssetContainerAsync(modelUrl(`${room}.glb`), scene);
      c.addAllToScene();
      cam = c.cameras[0] ?? null;
    } catch {
      cam = fallback(room, scene);
    }
    this.setupCamera(room, cam);
    if (room !== "studio") this.setupLights(room);
    // Blender-only preview planes (what the runtime textures will look like) sit on top of the real faces
    for (const n of [...scene.transformNodes, ...scene.meshes]) if (n.name.startsWith("preview_") || n.name.startsWith("Geo_preview_")) n.setEnabled(false);
    this.collectHotspots();
    // Duong turns to the camera and waves when clicked (studio.glb only: the stand-in room has no arm to cut out)
    const duong = room === "studio" ? this.hotspots.get("duong") : undefined;
    const face = this.viewOf("duong");
    const rigs = await roomRigs;
    const duongRig = rigs.get("duong");
    if (duong && !duongRig) console.error("no rig/duong_studio.glb: Duong stays still");
    this.duong = duong && face && duongRig && scene.getMeshByName("Geo_hs_duong_Hoodie")
      ? rigDuong(scene, duong.node, duong.meshes, new Vector3(face[0], 0, face[2]), duongRig) : null;
    if (morning) this.highlight = await studioLights(scene, mobile, await morning);
    // after the lights: these sheets cast no shadow and take none
    if (this.duong) for (const m of footShade(scene, this.duong.bones)) this.highlight?.addExcludedMesh(m);
    if (this.loadingStudio === scene) this.loadingStudio = null;
    this.closeup = new CloseUp(scene, this.camera as ArcRotateCamera, this.canvas, this.hotspots, (id) => this.kindOf(id), {
      freeRect: () => this.freeRect(),
      onMode: (m) => { this.refreshHighlight(); this.onMode(m); },
      viewOf: (id) => { const d = this.viewOf(id); return d ? Vector3.FromArray(d) : null; },
    });
    this.paintAll();
    this.setupPicking();
    if (room === "field") { this.light = createFieldLight(scene, this.camera!); createSkyDome(scene, this.camera!); }
    if (room === "field") this.grass = createGrass(scene, this.camera!, this.light!, (s) => this.onGrassStats(s));
    if (room === "field") {
      // quay, promenade, stalls, people, the long bridge (before the sky: it finds the new river); the player walks there
      const kit = (await fieldKit) ?? new Map();
      const river = createRiverside(scene, this.camera!, kit, rigs, this.light!);
      this.river = river; this.kit = kit;
      this.air = createAtmosphere(scene, this.camera!, this.light!, river.bankZ);
      const me = rigs.get("player");
      if (me) this.player = createPlayer(scene, this.camera as ArcRotateCamera, this.grass, river, me);
      else console.error("no player rig (rig_v2/player_minh): no player");
      // whatever covers the player fades (seeThrough.ts), once they have moved the camera
      const see = this.light!.see, walker = this.player;
      if (walker) scene.onBeforeRenderObservable.add(() => {
        const { x, z } = walker.state, shut = walker.framed || walker.lookingUp || (this.closeup?.mode ?? "room") !== "room";
        see.update(shut ? null : { x, y: walker.floorAt(x, z), z }, Math.min(0.05, this.engine.getDeltaTime() / 1000));
      });
      // fake shadows under everyone's feet (the field has no shadow maps), on the ground the player walks on
      createBlobShadows(scene, (x, z) => this.player?.floorAt(x, z) ?? river.groundY(x, z));
    }
    if (room === "field") this.sky = createSky(scene, this.camera!);   // stars, Taurus and Virgo (go with the scene)
    this.relight();
    this.setupLabels();
    this.sync(state);
    startLoop(room, scene);
    old?.dispose();
  }

  /** The field: its light and air again, after static things were built there (the stage, the festival). */
  relight() { this.river?.water.adopt(); this.light?.refresh(); this.air?.refresh(); }

  private setupCamera(room: RoomName, src: Camera | null) {
    const scene = this.scene!;
    if (src) {   // world matrices are not computed before the first render: compute the chain root → camera
      const chain: { computeWorldMatrix(force?: boolean): unknown; parent: unknown }[] = [];
      for (let n: any = src; n; n = n.parent) chain.unshift(n);
      for (const n of chain) n.computeWorldMatrix(true);
    }
    const pos = src?.globalPosition.clone() ?? new Vector3(4.6, 3.7, 6.2);
    const fwd = src ? src.getDirection(new Vector3(0, 0, -1)) : new Vector3(-4.6, -2.7, -7).normalize();
    const vfov = src?.fov ?? 0.8;
    src?.dispose();
    if (room === "field") {
      // three-quarter view over the grass; desktop and portrait phones get their own framing (fieldView)
      const cam = new ArcRotateCamera("cam", Math.PI / 2, 1.2, 14.5, Vector3.Zero(), scene);
      cam.minZ = 0.1; cam.maxZ = 400;
      cam.wheelDeltaPercentage = 0.01;
      cam.panningSensibility = 0;
      cam.angularSensibilityX = cam.angularSensibilityY = 2200;
      cam.inertia = 0.85;
      cam.attachControl(this.canvas, true);
      this.camera = cam;
      scene.activeCamera = cam;
      this.fieldProfile = null;
      this.fitCamera();
      return;
    } else {
      // orbit a little around the point the Blender camera looks at (where its ray meets y = 1)
      const t = fwd.y < -0.01 ? (1.0 - pos.y) / fwd.y : 8;
      const target = pos.add(fwd.scale(t));
      const cam = new ArcRotateCamera("cam", 0, 0, 10, target, scene);
      cam.setPosition(pos);
      cam.fov = vfov; cam.minZ = 0.05; cam.maxZ = 200;
      const a = cam.alpha, b = cam.beta;
      cam.lowerAlphaLimit = a - 0.28; cam.upperAlphaLimit = a + 0.28;
      cam.lowerBetaLimit = b - 0.12; cam.upperBetaLimit = b + 0.08;
      cam.lowerRadiusLimit = cam.upperRadiusLimit = cam.radius;
      cam.panningSensibility = 0;
      cam.angularSensibilityX = cam.angularSensibilityY = 2600;
      cam.inertia = 0.85;
      cam.attachControl(this.canvas, true);
      cam.inputs.removeByType("ArcRotateCameraMouseWheelInput");   // the studio has its own zoom (roomZoom.ts)
      if (room === "studio") roomZoom(scene, cam, this.canvas, () => this.closeup?.mode === "room" && this.scene === scene, matchMedia("(prefers-reduced-motion: reduce)").matches);
      this.camera = cam;
    }
    scene.activeCamera = this.camera;
    (this.camera as Camera & { baseFov?: number }).baseFov = vfov;
    this.fitCamera();
  }

  /** Keep the Blender framing's horizontal field of view on narrow screens (phones see the whole room, smaller). */
  private fieldProfile: "desktop" | "phone" | null = null;
  /** Field framing (from the Codex camera review): vertical-fixed FOV, limits that keep the props and the bridge in view. */
  private fieldView(cam: ArcRotateCamera) {
    const profile = this.engine.getRenderWidth() < this.engine.getRenderHeight() ? "phone" : "desktop";
    if (profile === this.fieldProfile) return;
    this.fieldProfile = profile;
    const v = profile === "phone"
      ? { target: [0, 0, -10], alpha: [1.43, 1.71], beta: 1.22, betaLim: [1.12, 1.26], radius: 14.5, radLim: [14.0, 16.5], fov: 1.06 }   // β 1.22: the sky (constellations, moon) clears the HUD
      : { target: [0, 0, -11.5], alpha: [1.19, 1.95], beta: 1.22, betaLim: [1.09, 1.25], radius: 14.5, radLim: [11.5, 17], fov: 0.95 };
    cam.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
    cam.fov = v.fov;
    cam.setTarget(Vector3.FromArray(v.target));
    cam.lowerAlphaLimit = v.alpha[0]; cam.upperAlphaLimit = v.alpha[1];
    cam.lowerBetaLimit = v.betaLim[0]; cam.upperBetaLimit = v.betaLim[1];
    cam.lowerRadiusLimit = v.radLim[0]; cam.upperRadiusLimit = v.radLim[1];
    cam.alpha = Math.PI / 2; cam.beta = v.beta; cam.radius = v.radius;
  }

  private fitCamera() {
    if (this.room === "field" && this.camera instanceof ArcRotateCamera) return this.fieldView(this.camera);
    const cam = this.camera as (Camera & { baseFov?: number }) | null;
    if (!cam?.baseFov) return;
    const aspect = this.engine.getRenderWidth() / Math.max(1, this.engine.getRenderHeight());
    const design = 16 / 9;
    if (aspect >= design) { cam.fovMode = Camera.FOVMODE_VERTICAL_FIXED; cam.fov = cam.baseFov; }
    else {
      cam.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
      const h = 2 * Math.atan(Math.tan(cam.baseFov / 2) * design);
      cam.fov = aspect < 1 ? h * 0.9 : h;
    }
  }

  private setupLights(room: "arcade" | "field") {
    const scene = this.scene!;
    const glow = new GlowLayer("glow", scene, { mainTextureSamples: mobile ? 1 : 4, blurKernelSize: 48 });
    glow.intensity = room === "arcade" ? 0.45 : room === "field" ? 0.22 : 0.55;
    let shadows: ShadowGenerator | null = null;

    if (room === "arcade") {
      const hemi = new HemisphericLight("hemi", new Vector3(0, 1, 0.2), scene);
      hemi.intensity = 0.35; hemi.diffuse = new Color3(0.6, 0.45, 0.95); hemi.groundColor = new Color3(0.12, 0.05, 0.18);
      for (const [x, col] of [[-3, new Color3(1, 0.42, 0.84)], [0, new Color3(0.35, 0.82, 1)], [3, new Color3(1, 0.42, 0.84)]] as const) {
        const p = new PointLight("neon" + x, new Vector3(x, 2.6, -1), scene); p.diffuse = col; p.intensity = 9; p.range = 8;
      }
      const key = new DirectionalLight("key", new Vector3(0.2, -1, -0.6).normalize(), scene);
      key.position = new Vector3(0, 8, 6); key.intensity = 0.8; key.diffuse = new Color3(0.9, 0.85, 1);
      shadows = new ShadowGenerator(mobile ? 1024 : 2048, key);
    } else {
      const hemi = new HemisphericLight("hemi", new Vector3(0, 1, 0), scene);
      hemi.intensity = 0.9; hemi.diffuse = new Color3(1, 0.78, 0.62); hemi.groundColor = new Color3(0.15, 0.2, 0.1);
      const sun = new DirectionalLight("sun", new Vector3(0.4, -0.35, 0.85).normalize(), scene);
      sun.intensity = 1.1; sun.diffuse = new Color3(1, 0.7, 0.45);   // dusk glow; sky.ts adds the cool moonlight
      // the Blender ground is 60 × 80 m: extend it under the edges of every camera angle, and fade the far scenery
      // (river, bridge, trees, extended ground) into the dusk sky so no edge of the world shows
      const sky = SKY.horizon;
      scene.clearColor = new Color4(sky.r, sky.g, sky.b, 1);
      scene.fogMode = Scene.FOGMODE_LINEAR; scene.fogStart = 30; scene.fogEnd = 225; scene.fogColor = sky;
      // field_ground gets the grass soil material in grass.ts
      // the extension is unlit and sky-coloured: beyond the Blender ground it reads as dusk haze, never as a dark band
      const outer = CreateGround("field_outer", { width: 260, height: 300 }, scene);
      outer.position.set(0, -0.25, -130);
      outer.isPickable = false;
      const om = new StandardMaterial("field_outer", scene);
      om.disableLighting = true; om.emissiveColor = sky; om.specularColor = Color3.Black();
      outer.material = om;
    }
    if (shadows) {
      shadows.usePercentageCloserFiltering = true;
      shadows.bias = 0.002; shadows.normalBias = 0.02;
      for (const m of scene.meshes) { if (m.getTotalVertices() > 0) { shadows.addShadowCaster(m, false); m.receiveShadows = true; } }
    }
    // emissive materials (screens, neon, bulbs) glow; everything else gets a little more roughness under real lights
    const emissive = room === "arcade" ? 1.0 : 1.4;   // the arcade is mostly neon: less, or it burns to white
    for (const mat of scene.materials) if (mat instanceof PBRMaterial && !mat.unlit && mat.emissiveColor.toLuminance() > 0.01) mat.emissiveIntensity = emissive;

    const pipe = new DefaultRenderingPipeline("pipe", true, scene, [this.camera!]);
    pipe.samples = mobile ? 1 : 4;
    pipe.fxaaEnabled = mobile;
    pipe.imageProcessingEnabled = true;
    pipe.imageProcessing.toneMappingEnabled = true;
    pipe.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipe.imageProcessing.exposure = room === "field" ? 1.0 : 1.15;
    pipe.imageProcessing.contrast = 1.12;
    pipe.imageProcessing.vignetteEnabled = true;
    pipe.imageProcessing.vignetteWeight = 1.6;
    pipe.bloomEnabled = !mobile;
    pipe.bloomThreshold = room === "arcade" ? 0.9 : 0.75; pipe.bloomWeight = room === "arcade" ? 0.18 : 0.25; pipe.bloomKernel = 48;
    if (room === "field") {   // the painted evening: rich colour, cool shadows, a soft bloom on the lanterns only
      pipe.imageProcessing.exposure = 0.98; pipe.imageProcessing.contrast = 1.24; pipe.imageProcessing.vignetteWeight = 1.3;
      pipe.bloomThreshold = 0.95; pipe.bloomWeight = 0.26; pipe.bloomKernel = 96; pipe.bloomScale = 0.5;
      const curves = new ColorCurves();
      curves.globalSaturation = 10; curves.shadowsHue = 230; curves.shadowsDensity = 25; curves.highlightsHue = 32; curves.highlightsDensity = 18;
      pipe.imageProcessing.colorCurvesEnabled = true; pipe.imageProcessing.colorCurves = curves;
      if (!mobile) paintOver(this.camera!);
    }

    this.highlight = new HighlightLayer("hl", scene, { isStroke: true, blurHorizontalSize: 0.55, blurVerticalSize: 0.55, mainTextureRatio: mobile ? 0.5 : 1 });
    this.highlight.innerGlow = false;
    this.highlight.outerGlow = true;
  }

  // ---------------------------------------------------------------- hotspots
  private collectHotspots() {
    const scene = this.scene!;
    for (const n of [...scene.transformNodes, ...scene.meshes]) {
      const id = hotspotId(n.name);
      if (!id || this.hotspots.has(id) || !this.knows(id)) continue;
      const meshes = (n instanceof Mesh ? [n as AbstractMesh] : []).concat(n.getChildMeshes(false)).filter((m) => m.getTotalVertices() > 0);
      for (const m of meshes) m.metadata = { ...(m.metadata ?? {}), hs: id };
      this.hotspots.set(id, { node: n as TransformNode, meshes });
    }
    this.headNode = this.room === "studio" && matchMedia("(prefers-reduced-motion: reduce)").matches
      ? null : scene.getTransformNodeByName("duong_head");
  }

  private hsAt(x: number, y: number): string | null {
    const pick = this.scene!.pick(x, y, (m) => m.isEnabled() && m.isVisible && !!m.metadata?.hs);
    return (pick?.hit && pick.pickedMesh?.metadata?.hs) || null;
  }

  private setupPicking() {
    const scene = this.scene!;
    let down: { x: number; y: number; t: number } | null = null;
    scene.onPointerObservable.add((pi) => {
      const mode = this.closeup?.mode ?? "room";
      if (pi.type === PointerEventTypes.POINTERMOVE) {
        const id = mode === "room" ? this.hsAt(scene.pointerX, scene.pointerY) : null;
        if (id !== this.hovered) { this.hovered = id; this.closeup?.setHovered(id); this.refreshHighlight(); this.onHover(id); }
        this.canvas.style.cursor = mode === "inspect" ? "grab" : mode !== "room" ? "default" : id ? "pointer" : "grab";
      } else if (pi.type === PointerEventTypes.POINTERDOWN) {
        // a second finger makes it a pinch, not a tap
        down = (pi.event as PointerEvent).isPrimary === false ? null : { x: scene.pointerX, y: scene.pointerY, t: performance.now() };
      } else if (pi.type === PointerEventTypes.POINTERUP && down) {
        const moved = Math.hypot(scene.pointerX - down.x, scene.pointerY - down.y);
        if (moved < 8 && performance.now() - down.t < 600 && mode !== "room") {
          // in a close-up a click on the held item does nothing; anywhere else steps back out
          if (mode !== "travel" && !this.closeup!.hitsItem(scene.pointerX, scene.pointerY)) this.onMiss();
        } else if (moved < 8 && performance.now() - down.t < 600) {
          const id = this.hsAt(scene.pointerX, scene.pointerY);
          if (id) this.onActivate(id); else this.onMiss();
        }
        down = null;
      }
    });
    this.canvas.addEventListener("pointerleave", () => { if (this.hovered) { this.hovered = null; this.closeup?.setHovered(null); this.refreshHighlight(); this.onHover(null); } });
  }

  /** Every clickable thing is outlined: amber = not opened yet, white = opened, cyan = open in the panel. */
  refreshHighlight() {
    const hl = this.highlight;
    if (!hl || !this.state) return;
    hl.removeAllMeshes();
    if (this.closeup && this.closeup.mode !== "room") return;   // outlines would draw over the dimmed room
    for (const [id, h] of this.hotspots) {
      if (!h.node.isEnabled()) continue;
      const seen = this.state.seen.includes(id);
      // the studio's things stay clean in the daylight (their labels show the way): only the one in hand is outlined
      if (this.room === "studio" && id !== this.selected && id !== this.hovered) continue;
      let c = seen ? WHITE.scale(0.55) : AMBER.scale(0.8);
      if (id === this.selected) c = CYAN;
      if (id === this.hovered) c = seen ? WHITE : AMBER;
      for (const m of h.meshes) if (m instanceof Mesh && m.isEnabled()) hl.addMesh(m, c);
    }
  }
  setSelected(id: string | null) { this.selected = id; this.refreshHighlight(); }

  // ---------------------------------------------------------------- close-ups (closeup.ts)
  /** Item Inspection: pick it up and hold it in front of the camera. */
  inspect(id: string) { return this.closeup?.inspect(id) ?? Promise.resolve(); }
  /** Zoom the camera in on something that stays in place. */
  focus(id: string) { return this.closeup?.focus(id) ?? Promise.resolve(); }
  /** Duong turns to the camera and waves (true), or back to his desk (false). */
  hello(on: boolean) { this.duong?.hello(on); }
  /** Put the item back / bring the camera home. */
  settle() { return this.closeup?.settle() ?? Promise.resolve(); }
  /** Room change, first leg: fly up to the way out toward `to` (the field, with no door, pushes into the grass). */
  leaveFor(to: RoomName) {
    const c = this.closeup;
    if (!c) return Promise.resolve();
    const id = this.room ? portalTo(this.room, to) : null;
    return id && this.hotspots.has(id) ? c.flyInto(id, portalView(id)) : c.pushForward();
  }
  /** Room change, second leg: start up close at the way in from `from` and pull back to the room view. */
  arriveFrom(from: RoomName) {
    const id = this.room ? portalTo(this.room, from) : null;
    return this.closeup?.arrive(id && this.hotspots.has(id) ? { id, viewDir: portalView(id) } : {}) ?? Promise.resolve();
  }

  // ---------------------------------------------------------------- labels
  private setupLabels() {
    const scene = this.scene!;
    const out = new Map<string, { x: number; y: number; visible: boolean }>();
    const tmp = new Vector3();
    scene.onAfterRenderObservable.add(() => {
      const cam = this.camera!;
      const w = this.engine.getRenderWidth(), h = this.engine.getRenderHeight();
      const scale = this.canvas.clientWidth / Math.max(1, w);
      const vp = cam.getTransformationMatrix();
      out.clear();
      for (const [id, hs] of this.hotspots) {
        if (!hs.node.isEnabled() || !hs.meshes.length) continue;
        let x0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (const m of hs.meshes) {
          if (!m.isEnabled()) continue;
          const bb = m.getBoundingInfo().boundingBox;
          x0 = Math.min(x0, bb.minimumWorld.x); x1 = Math.max(x1, bb.maximumWorld.x); y1 = Math.max(y1, bb.maximumWorld.y);
          z0 = Math.min(z0, bb.minimumWorld.z); z1 = Math.max(z1, bb.maximumWorld.z);
        }
        if (y1 === -Infinity) continue;
        tmp.set((x0 + x1) / 2, y1 + 0.06, (z0 + z1) / 2);
        const p = Vector3.Project(tmp, Matrix.IdentityReadOnly, vp, cam.viewport.toGlobal(w, h));
        out.set(id, { x: p.x * scale, y: p.y * scale, visible: p.z > 0 && p.z < 1 && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h });
      }
      this.onLabels(out);
      // small idle animation: Duong's head
      if (this.headNode) this.headNode.rotation.x = Math.sin(performance.now() / 1000 * 1.3) * 0.03;
    });
  }

  // ---------------------------------------------------------------- textures on named planes
  private paintAll() {
    const scene = this.scene!;
    for (const mesh of scene.meshes) {
      const size = this.painters.size(mesh.name);
      if (!size) continue;
      const tex = new DynamicTexture("dt_" + mesh.name, { width: size[0], height: size[1] }, scene, true, Texture.TRILINEAR_SAMPLINGMODE, undefined, false);
      this.painted.set(mesh.name, tex);
      applyTexture(mesh, tex, LUMINOUS.test(mesh.name));
    }
    // arcade screens: poster now, video while hovered
    for (const mesh of scene.meshes) {
      if (!mesh.name.startsWith("screen_")) continue;
      const slug = mesh.name.slice(7);
      const tex = new Texture(this.painters.poster(slug), scene, { invertY: false });
      applyTexture(mesh, tex, true);
    }
  }
  repaint() {
    if (!this.state) return;
    for (const [name, tex] of this.painted) {
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      const { width, height } = tex.getSize();
      ctx.clearRect(0, 0, width, height);
      if (this.painters.paint(name, ctx, width, height, this.state)) tex.update(false);
    }
  }

  preview(slug: string | null) {
    const scene = this.scene;
    if (!scene) return;
    if (this.video && this.video.slug !== slug) {
      const v = this.video;
      v.tex.video.pause();
      setTexture(v.mat, v.prev, true);
      v.tex.dispose();
      this.video = null;
    }
    if (!slug || this.video) return;
    const mesh = scene.getMeshByName("screen_" + slug);
    const mat = mesh?.material as PBRMaterial | StandardMaterial | undefined;
    if (!mesh || !mat) return;
    const tex = new VideoTexture("vid_" + slug, this.painters.video(slug), scene, false, false, Texture.BILINEAR_SAMPLINGMODE,
      { autoPlay: true, loop: true, muted: true, autoUpdateTexture: true });
    tex.vScale = -1; tex.vOffset = 1;   // video frames upload flipped relative to the poster image
    this.video = { slug, tex, prev: getTexture(mat), mat };
    setTexture(mat, tex, true);
  }

  // ---------------------------------------------------------------- state → scene
  sync(state: WorldState) {
    this.state = state;
    const scene = this.scene;
    if (!scene) return;
    const show = (name: string, on: boolean) => {
      const n = scene.getTransformNodeByName(name) ?? scene.getMeshByName(name);
      n?.setEnabled(on);
    };
    // leftovers of the old item quest in the GLBs: the chip in the arcade prize case stays as decoration
    show("item_atlas", false);
    show("item_shader", false);
    this.repaint();
    this.refreshHighlight();
  }
}

// ---------------------------------------------------------------- texture helpers
/** Planes that are light sources themselves (screens, marquees, neon signs): drawn unlit and kept out of glow/bloom. */
const LUMINOUS = /^(screen_|marquee_|arcade_sign$|monitor_screen$)/;

/** Printed things in the studio: lit by the room like any paper, no light of their own. */
const PRINTED = /^(face_|diploma_face$)/;

function applyTexture(mesh: AbstractMesh, tex: BaseTexture, luminous = false) {
  let mat = mesh.material as Material | null;
  if (!(mat instanceof PBRMaterial) && !(mat instanceof StandardMaterial)) {
    const m = new PBRMaterial("pm_" + mesh.name, mesh.getScene());
    m.metallic = 0; m.roughness = 0.6;
    mesh.material = mat = m;
  } else {
    mat = mat.clone(mat.name + "_" + mesh.name)!;   // planes may share a material: give each its own
    mesh.material = mat;
  }
  setTexture(mat as PBRMaterial | StandardMaterial, tex, luminous);
  if (PRINTED.test(mesh.name) && mat instanceof PBRMaterial) mat.emissiveIntensity = 0;
  if (luminous) (mesh.getScene().effectLayers.find((l) => l.getClassName() === "GlowLayer") as GlowLayer | undefined)?.addExcludedMesh(mesh as Mesh);
}
function setTexture(mat: PBRMaterial | StandardMaterial, tex: BaseTexture | null, luminous = false) {
  if (mat instanceof PBRMaterial) {
    mat.albedoTexture = tex; mat.albedoColor = Color3.White();
    if (luminous) {   // the picture itself, at its own brightness
      mat.unlit = true; mat.emissiveTexture = null; mat.emissiveColor = Color3.Black();
    } else {
      mat.unlit = false; mat.emissiveTexture = tex; mat.emissiveColor = Color3.White(); mat.emissiveIntensity = 0.9;
    }
  } else {
    mat.diffuseTexture = tex; mat.emissiveTexture = tex; mat.emissiveColor = Color3.White();
  }
}
function getTexture(mat: PBRMaterial | StandardMaterial) {
  return mat instanceof PBRMaterial ? mat.albedoTexture : mat.diffuseTexture;
}

// ---------------------------------------------------------------- stand-in rooms (used until the GLBs exist)
function fallback(room: RoomName, scene: Scene): Camera {
  const mat = (hex: string, emissive = false) => {
    const m = new PBRMaterial("fb" + hex, scene);
    m.albedoColor = Color3.FromHexString(hex); m.roughness = 0.7; m.metallic = 0;
    if (emissive) m.emissiveColor = Color3.FromHexString(hex);
    return m;
  };
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, color: string, parent?: TransformNode) => {
    const b = CreateBox(name, { width: w, height: h, depth: d }, scene);
    b.position.set(x, y, z); b.material = mat(color); if (parent) b.setParent(parent);
    return b;
  };
  const hs = (name: string, x: number, y: number, z: number) => { const n = new TransformNode(name, scene); n.position.set(x, y, z); return n; };
  const plane = (name: string, w: number, h: number, x: number, y: number, z: number, parent?: TransformNode, rotY = 0) => {
    const p = CreatePlane(name, { width: w, height: h, sideOrientation: Mesh.DOUBLESIDE }, scene);
    p.position.set(x, y, z); p.rotation.y = rotY; p.material = mat("#ffffff", true); if (parent) p.setParent(parent);
    return p;
  };
  let cam: FreeCamera;
  if (room === "studio") {
    box("floor", 7, 0.1, 4, 0, -0.05, -0.5, "#5a4030");
    box("wallBack", 7, 3.2, 0.1, 0, 1.6, -2.5, "#1e2438");
    box("wallLeft", 0.1, 3.2, 4, -3.5, 1.6, -0.5, "#232a3c");
    box("desk", 2.2, 0.08, 0.8, 0, 0.75, -1.9, "#6b4b36");
    const mon = hs("hs_monitor", 0, 1.1, -2.1); box("monBody", 0.7, 0.42, 0.05, 0, 1.1, -2.15, "#20242f", mon); plane("monitor_screen", 0.64, 0.36, 0, 1.1, -2.12, mon);
    const d = hs("hs_duong", 0.2, 0.7, -1.1); box("duongBody", 0.45, 0.6, 0.3, 0.2, 0.85, -1.1, "#3a4f8a", d); box("chair", 0.55, 0.9, 0.12, 0.2, 0.75, -0.85, "#d9534f", d);
    const head = new TransformNode("duong_head", scene); head.setParent(d); const hd = CreateSphere("head", { diameter: 0.3 }, scene); hd.position.set(0.2, 1.33, -1.1); hd.material = mat("#e8b48a"); hd.setParent(head);
    const lampL = hs("lamp_light", -0.7, 1.3, -2.0); box("lamp", 0.1, 0.5, 0.1, -0.7, 1.0, -2.0, "#c8b080", lampL);
    const dr = hs("hs_drawer", 0.75, 0.55, -1.7); box("drawer_front", 0.5, 0.2, 0.5, 0.75, 0.55, -1.75, "#7a5a40", dr);
    const at = hs("item_atlas", 0.75, 0.68, -1.6); box("atlasMesh", 0.18, 0.02, 0.14, 0.75, 0.68, -1.6, "#5ad1ff", at);
    const ph = hs("hs_phone", 0.95, 0.85, -2.0); box("phoneMesh", 0.08, 0.15, 0.02, 0.95, 0.86, -2.0, "#2a2f40", ph);
    const pr = hs("hs_printer", 1.7, 0.6, -2.0); box("printerMesh", 0.5, 0.3, 0.4, 1.7, 0.6, -2.0, "#c9cfdc", pr);
    const board = hs("cork", -2.0, 1.8, -2.44); box("corkMesh", 1.3, 0.9, 0.04, -2.0, 1.8, -2.44, "#b88a5a", board);
    for (const [i, id] of ["supercent", "iit", "maru"].entries()) { const b = hs("hs_badge_" + id, -2.4 + i * 0.4, 1.8, -2.4); plane("face_" + id, 0.24, 0.32, -2.4 + i * 0.4, 1.8, -2.4, b); }
    const ed = hs("hs_education", -0.6, 1.9, -2.42); plane("diploma_face", 0.5, 0.375, -0.6, 1.9, -2.42, ed);
    const bs = hs("hs_bookshelf", 3.0, 1.0, -2.2); box("shelfMesh", 0.8, 2.0, 0.4, 3.0, 1.0, -2.2, "#4b3524", bs);
    const wn = hs("hs_window", 1.6, 1.7, -2.44); plane("window_glass", 1.4, 1.05, 1.6, 1.7, -2.44, wn);
    const dr2 = hs("hs_door", -3.44, 1.05, -0.2); box("doorMesh", 0.06, 2.1, 0.95, -3.44, 1.05, -0.2, "#3a2a5a", dr2); plane("door_sign", 0.9, 0.22, -3.42, 2.35, -0.2, dr2, Math.PI / 2);
    cam = new FreeCamera("CAM_Studio", new Vector3(4.6, 3.7, 6.2), scene); cam.setTarget(new Vector3(0, 1.0, -0.8)); cam.fov = 0.6;
  } else if (room === "arcade") {
    box("floor", 9, 0.1, 4.5, 0, -0.05, -0.5, "#2a1a3a");
    box("wallBack", 9, 3.4, 0.1, 0, 1.7, -2.7, "#1a1430");
    // same row as arcade.glb: the big wide cabinet in the middle (abyss-harvest), seven small ones beside it
    const row = ["amusement-park", "water-park", "floating-water", "pizza-ready-halloween", "abyss-harvest",
      "pizza-ready-ocean-rescue", "target-smash", "pizza-ready"];
    row.forEach((s, i) => {
      const wide = s === "abyss-harvest", x = i < 4 ? -3.85 + i * 0.84 : i === 4 ? 0 : 1.35 + (i - 5) * 0.84;
      const n = hs("hs_play_" + s, x, 0.9, -2.2);
      box("cab_" + s, wide ? 1.1 : 0.7, 1.8, 0.6, x, 0.9, -2.2, "#2b2250", n);
      plane("screen_" + s, wide ? 0.96 : 0.34, wide ? 0.54 : 0.74, x, 1.15, -1.89, n);
      plane("marquee_" + s, wide ? 1.0 : 0.65, wide ? 0.25 : 0.16, x, 1.75, -1.89, n);
    });
    const pz = hs("hs_prize", 3.8, 0.6, -0.8); box("counter", 1.0, 1.0, 0.6, 3.8, 0.5, -0.8, "#241b3d", pz);
    const bu = hs("item_burst", 3.8, 1.1, -0.8); box("chip", 0.2, 0.05, 0.2, 3.8, 1.1, -0.8, "#7be08a", bu);
    const ex = hs("hs_exit", -4.4, 1.05, -0.5); box("exitMesh", 0.06, 2.1, 0.95, -4.44, 1.05, -0.5, "#3a2a5a", ex);
    plane("arcade_sign", 4.2, 0.7, 0, 2.75, -2.6);
    cam = new FreeCamera("CAM_Arcade", new Vector3(0, 2.6, 8.5), scene); cam.setTarget(new Vector3(0, 1.3, -1.2)); cam.fov = 0.6;
  } else {
    const g = CreateGround("field_ground", { width: 120, height: 160 }, scene); g.position.z = -78; g.material = mat("#142a0b");
    const it = hs("item_shader", 1.8, 1.1, -5); const s = CreateSphere("chipGlow", { diameter: 0.25 }, scene); s.position.set(1.8, 1.1, -5); s.material = mat("#5ad1ff", true); s.setParent(it);
    cam = new FreeCamera("CAM_Field", new Vector3(0, 1.35, 0), scene); cam.setTarget(new Vector3(0, 1.0, -10)); cam.fov = 0.6;
  }
  return cam;
}
