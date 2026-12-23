/**
 * hero/monolith.ts · v2 WP1 (SPEC-V2 §3.3–§3.9). MONOLITH, quietly: her thirty crossword tiles stand up as one glazed
 * slab on the page. A port of the MONOLITH lab (v2/spec-lab/lab/js/monolith.js) with the production changes:
 *
 *   · geometry  one rounded cube split into its glazed face and its terracotta body; two InstancedMeshes of 30 share
 *               one instance matrix, so the slab is 2 draw calls (≤ 7 per frame with both shadow passes and the floor)
 *   · glaze     one 2048 × 1024 atlas (atlas.ts); each face picks its cell by an instanced uv offset, and cross-fades
 *               to a second cell for the re-deal
 *   · light     a warm, frontal sun (normalize(−.45, .50, .74), shadowed, 1024²), a soft fill from up-left, a cool sky
 *               and a dim room environment; the floor's own contact-hardening shadow (floor-shadow.ts) fades to
 *               nothing before the stage's edge
 *   · camera    level (no pitch: verticals stay vertical), framed by lens shift so the slab's centre lands at a set
 *               point of the stage
 *   · states    loading → intro (edge-on pillar turning to rest, 3.2 s, once per session, never late) → rest; moving
 *               while the pointer or a press plays; still under reduced motion; flat on any failure (boot.ts)
 *   · budget    frames are drawn only while something moves; one high-quality frame per settle; nothing at rest,
 *               off-screen or in a hidden tab; a watchdog ends slow motion
 *   · hooks     ?hero=rest · still · flat · t:<ms> (a frozen intro frame) · press:<ms> (a frozen press frame) · intro
 *               (play the intro even when late or seen; for QA) — inert without ?hero (§3.7)
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DepthTexture, DirectionalLight, DynamicDrawUsage, Euler,
  Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, NearestFilter, NeutralToneMapping, OrthographicCamera, PCFShadowMap,
  PerspectiveCamera, Plane, PlaneGeometry, PMREMGenerator, Quaternion, Raycaster, RedFormat, Scene, SRGBColorSpace,
  UnsignedIntType, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { COLORS, COLS, DEAL, FIRST_DEAL, GRID, indexOf, isVoid, readingOrder, redeal, type Deal } from '../../lib/crossword';
import { buildAtlas, cellUv } from './atlas';
import { makeFloorMaterial, PCF_MOVING, PCF_SETTLED } from './floor-shadow';

export type Mode = 'live' | 'still';
export interface MountOptions {
  mode: Mode;
  /** the ?hero= value, or null */
  debug: string | null;
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  /** go flat (a lost context, a failed frame) */
  onFail(): void;
}
export interface MonolithHandle {
  readonly state: string | undefined;
  whenSettled(): Promise<void>;
  jump(yawDeg: number): void;
  press(): void;
  dispose(): void;
}

/* ---------- the slab (§3.3) ---------- */
const PITCH = 1.01; // cube + a hairline seam: one mass, thirty pieces
const BEVEL = 0.035;
const VOID_DEPTH = 0.38; // her blank white tiles are set back into the slab as niches
const SHIFT = 0.3; // her offset tile
const SMALL = 0.42; // her little peach cube
const BODY = '#8C3A1B'; // the unglazed terracotta every cube shares
const REST_YAW = MathUtils.degToRad(-24);
const START_YAW = MathUtils.degToRad(-90); // edge-on: a plain terracotta pillar
/** the atlas is sampled 2 texels inside each cell, so no mip level bleeds a neighbour's colour onto a bevel */
const INSET = 2 / 256;

/* ---------- light and camera ---------- */
const SUN_DIR = new Vector3(-0.45, 0.5, 0.74).normalize();
const F = 5.4; // light frustum half-size: covers the slab at any yaw
const MAP = 1024;
const TARGET = new Vector3(0, 3, 0); // the slab's centre
const CAM_Y = 8.6;
/**
 * lens shift: the slab's centre lands at (sx, sy) of the stage; uFadeLen per layout (§3.1, §3.8). Desktop sy is .53,
 * as in the validated reference renders (the lab framed every stage narrower than 700 px with .53): the slab's top then
 * lines up with the headline's first line.
 */
const VIEW = {
  desk: { sx: 0.45, sy: 0.53, fov: 17.5, camZ: 37, fade: 11 },
  stacked: { sx: 0.46, sy: 0.52, fov: 15.8, camZ: 33, fade: 8 },
};
/** the desktop stage's proportion at 1440 × 900 (560 × 748), for which the desktop fov is set */
const DESK_ASPECT = 560 / 748;

/* ---------- timeline (§3.4) ---------- */
const INTRO_MS = 3200;
const LATE_MS = 1500; // never animate late: a first frame later than this after navigation skips the intro
// press · read: the 14 letters step forward in reading order
const STEP = 0.5, STAGGER = 115, OUT = 520, HOLD = 700, BACK = 1100;
// press · the ⊥ rights itself while the words are out, and turns back while still stepped out (a turn while flush
// with its neighbours would cut its corners through them), then goes home last
const FLIP_UP = 300, FLIP_MS = 900, FLIP_HOME = 800;
// …and is lifted a little further while it turns, so its corners pass in front of its neighbours, never through them
const FLIP_LIFT = 0.4;
// press · the re-deal of the 10 plain cubes
const DEAL_AT = 600, DEAL_STAGGER = 30, RECEDE = 0.28, RECEDE_MS = 300, SWAP_MS = 180, RETURN_MS = 360;
// pointer (fine pointers only)
const PARALLAX_YAW = 0.15, PARALLAX_CAM = -0.9, PARALLAX_LAMBDA = 3.2;
const PROX_PUSH = 0.08, PROX_SIGMA = 0.9, PROX_LAMBDA = 6;
const EPS_RAD = 1e-4, EPS_UNIT = 1e-3;
// watchdog: 5 consecutive frames over 50 ms during the intro or a press end it
const SLOW_MS = 50, SLOW_FRAMES = 5;

/** let the page handle input between the heavier setup steps (they all run after the first paint) */
const yieldToPage = () => new Promise<void>((res) => {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) s.yield().then(res, res);
  else setTimeout(res, 0);
});
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of x ∈ [0, 1], solved for t by Newton's method (≤ 20 steps) */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 20; i++) {
      const e = X(t) - x;
      if (Math.abs(e) < 1e-7) break;
      const d = dX(t);
      if (Math.abs(d) < 1e-7) break;
      t = clamp01(t - e / d);
    }
    return ((ay * t + by) * t + cy) * t;
  };
}
/** the intro's curve: emphasized decelerate, so the slab passes the squashed angles in under a second */
const introEase = cubicBezier(0.2, 0, 0, 1);

/** one rounded cube, split into its +z face (glazed) and the other five sides (terracotta) */
function splitCube(): { face: BufferGeometry; body: BufferGeometry } {
  const box = new RoundedBoxGeometry(1, 1, 1, 3, BEVEL);
  const { start, count } = box.groups[4];
  const n = box.getAttribute('position').count;
  const pick = (ranges: [number, number][], names: string[]) => {
    const geo = new BufferGeometry();
    for (const name of names) {
      const a = box.getAttribute(name);
      const out = new Float32Array(ranges.reduce((s, [, c]) => s + c, 0) * a.itemSize);
      let o = 0;
      for (const [s, c] of ranges) {
        out.set((a.array as Float32Array).subarray(s * a.itemSize, (s + c) * a.itemSize), o);
        o += c * a.itemSize;
      }
      geo.setAttribute(name, new BufferAttribute(out, a.itemSize));
    }
    return geo;
  };
  const face = pick([[start, count]], ['position', 'normal', 'uv']);
  const body = pick([[0, start], [start + count, n - start - count]], ['position', 'normal']);
  box.dispose();
  return { face, body };
}

interface Cube {
  i: number;
  home: Vector3;
  scale: number;
  read: number; // press: letters step forward
  deal: number; // press: the re-deal recedes
  prox: number; // pointer proximity
  spin: number; // the ⊥
}

export async function mountMonolith(stage: HTMLElement, opts: MountOptions): Promise<MonolithHandle> {
  const { mode, debug, canvas, gl } = opts;
  const button = stage.querySelector<HTMLButtonElement>('.hero__press');
  const hero = stage.closest<HTMLElement>('[data-hero]') ?? stage;
  const session = {
    get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const stacked = matchMedia('(max-width: 960px)');

  /* ---------- renderer ---------- */
  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
  /** the device's pixel ratio, capped (§3.4); read on every frame, so zoom or a move to another screen re-renders sharp */
  const pixelRatio = () => Math.min(devicePixelRatio || 1, coarse && memory <= 4 ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatio());
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.3;
  // a cool sky against the warm sun: the shaded flank turns faintly violet-brown, as it would outdoors
  scene.add(new HemisphereLight('#DFE6FF', '#FFF4EA', 0.3));
  // the soft fill from up-left (a window's worth of falloff on the faces)
  const fill = new DirectionalLight('#FFF2E2', 0.9);
  fill.position.set(-9, 11, 9);
  fill.target.position.copy(TARGET);
  scene.add(fill, fill.target);
  // the sun: warm, frontal, about 30° up; its shadow falls back into the page
  const sun = new DirectionalLight('#FFF0DC', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(MAP, MAP);
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 2;
  Object.assign(sun.shadow.camera, { left: -F, right: F, top: F, bottom: -F, near: 1, far: 70 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.target.position.copy(TARGET);
  sun.position.copy(TARGET).addScaledVector(SUN_DIR, 32);
  scene.add(sun, sun.target);

  // the floor's depth pass, from the sun
  const depthRT = new WebGLRenderTarget(MAP, MAP, {
    depthBuffer: true, stencilBuffer: false, format: RedFormat, generateMipmaps: false, depthTexture: new DepthTexture(MAP, MAP),
  });
  const depthTex = depthRT.depthTexture!;
  depthTex.type = UnsignedIntType;
  depthTex.minFilter = depthTex.magFilter = NearestFilter;
  const lightCam = new OrthographicCamera(-F, F, F, -F, 1, 70);
  lightCam.position.copy(sun.position);
  lightCam.lookAt(TARGET);
  lightCam.updateMatrixWorld();
  lightCam.updateProjectionMatrix();
  const depthOnly = new MeshBasicMaterial({ colorWrite: false });
  const floorMat = makeFloorMaterial(depthTex);
  floorMat.uniforms.uDepthRange.value = lightCam.far - lightCam.near;
  floorMat.uniforms.uFrustumW.value = 2 * F;
  floorMat.uniforms.uLightVP.value.multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);
  const floorGeo = new PlaneGeometry(260, 260);
  const floor = new Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  scene.add(floor);

  /* ---------- the thirty cubes ---------- */
  const tiles = GRID.flat();
  const cubes: Cube[] = tiles.map((tile, i) => {
    const r = Math.floor(i / COLS), c = i % COLS;
    const home = new Vector3((c - 2) * PITCH, (5 - r) * PITCH + 0.5, 0);
    let scale = 1;
    if (tile.shift) home.x += SHIFT;
    if (isVoid(tile)) home.z -= VOID_DEPTH;
    if (tile.small) {
      // resting on the cube below, tucked to the cell's front-left
      scale = SMALL;
      const below = (5 - (r + 1)) * PITCH + 0.5;
      home.set((c - 2) * PITCH - 0.5 + scale / 2, below + 0.5 + scale / 2, 0.5 - scale / 2);
    }
    return { i, home, scale, read: 0, deal: 0, prox: 0, spin: 0 };
  });
  const flipCube = cubes[tiles.findIndex((t) => t.flip)];
  const readSeq = readingOrder().map(([r, c]) => cubes[indexOf(r, c)]);
  const dealSlots = DEAL.map(([r, c]) => indexOf(r, c));
  const dealCell = (cell: number) => cellUv(dealSlots[cell]);

  const { face: faceGeo, body: bodyGeo } = splitCube();
  const N = cubes.length;
  const uvA = new InstancedBufferAttribute(new Float32Array(N * 2), 2).setUsage(DynamicDrawUsage);
  const uvB = new InstancedBufferAttribute(new Float32Array(N * 2), 2).setUsage(DynamicDrawUsage);
  const mixAttr = new InstancedBufferAttribute(new Float32Array(N), 1).setUsage(DynamicDrawUsage);
  cubes.forEach((k) => { uvA.setXY(k.i, ...cellUv(k.i)); uvB.setXY(k.i, ...cellUv(k.i)); });
  faceGeo.setAttribute('instanceUv', uvA);
  faceGeo.setAttribute('instanceUv2', uvB);
  faceGeo.setAttribute('instanceMix', mixAttr);

  await yieldToPage();
  const atlasCanvas = await buildAtlas();
  await yieldToPage();
  const atlas: Texture = new CanvasTexture(atlasCanvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const bodyMat = new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.95, metalness: 0 });
  const glaze = new MeshPhysicalMaterial({ map: atlas, roughness: 0.58, clearcoat: 0.18, clearcoatRoughness: 0.3 });
  glaze.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 instanceUv; attribute vec2 instanceUv2; attribute float instanceMix;
varying vec2 vMapUv2; varying float vMix;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
vec2 cellUv = clamp(uv, vec2(${INSET.toFixed(6)}), vec2(${(1 - INSET).toFixed(6)})) * vec2(0.125, 0.25);
vMapUv = cellUv + instanceUv; vMapUv2 = cellUv + instanceUv2; vMix = instanceMix;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vMapUv2; varying float vMix;`)
      .replace('#include <map_fragment>', 'diffuseColor *= mix(texture2D(map, vMapUv), texture2D(map, vMapUv2), vMix);');
  };
  glaze.customProgramCacheKey = () => 'sv-glaze';

  const bodyMesh = new InstancedMesh(bodyGeo, bodyMat, N);
  const faceMesh = new InstancedMesh(faceGeo, glaze, N);
  faceMesh.instanceMatrix = bodyMesh.instanceMatrix; // one matrix buffer for both halves of every cube
  bodyMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const bodyColor = new Color(BODY), peach = new Color(COLORS.peach);
  tiles.forEach((t, i) => bodyMesh.setColorAt(i, t.small ? peach : bodyColor));
  for (const m of [bodyMesh, faceMesh]) {
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false; // instances move; the slab is always in view
  }
  const slab = new Group();
  slab.add(bodyMesh, faceMesh);
  scene.add(slab);

  /* ---------- camera: level, framed by lens shift ---------- */
  const camera = new PerspectiveCamera(17.5, 1, 1, 300);
  const size = { w: 0, h: 0 };
  function frame(): void {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const dpr = pixelRatio();
    if (dpr !== renderer.getPixelRatio()) renderer.setPixelRatio(dpr); // resizes the buffer at the last CSS size
    if (w !== size.w || h !== size.h) {
      renderer.setSize(w, h, false);
      size.w = w; size.h = h;
    }
    const desk = !stacked.matches;
    const v = desk ? VIEW.desk : VIEW.stacked;
    floorMat.uniforms.uFadeLen.value = v.fade;
    camera.aspect = w / h;
    camera.position.set(0, CAM_Y + pose.camY, v.camZ);
    camera.rotation.set(0, 0, 0);
    camera.updateMatrixWorld();
    const near = camera.near;
    // a desktop stage narrower than the 1440 one's proportion (tall screens, 961–1200 px) keeps the slab at the size
    // its width allows, and moves it a little right on the narrowest, so it always keeps clear of her headline
    const fit = desk ? Math.min(1, camera.aspect / DESK_ASPECT) : 1;
    const sx = desk ? v.sx + 0.05 * clamp01((448 - w) / 64) : v.sx;
    const halfV = (Math.tan(MathUtils.degToRad(v.fov) / 2) * near) / fit;
    const halfH = halfV * camera.aspect;
    const t = _v.copy(TARGET).sub(camera.position);
    const left = (t.x / -t.z) * near - sx * 2 * halfH;
    const top = (t.y / -t.z) * near + v.sy * 2 * halfV;
    camera.projectionMatrix.makePerspective(left, left + 2 * halfH, top, top - 2 * halfV, near, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /* ---------- pose ---------- */
  const pose = { yaw: REST_YAW, yawOff: 0, yawOffT: 0, camY: 0, camYT: 0 };
  let deal: Deal = FIRST_DEAL;
  const _v = new Vector3(), _p = new Vector3(), _s = new Vector3(), _q = new Quaternion(), _e = new Euler(), _m = new Matrix4();
  function applyPose(): void {
    slab.rotation.y = pose.yaw + pose.yawOff;
    for (const k of cubes) {
      _p.set(k.home.x, k.home.y, k.home.z + k.read + k.deal + k.prox);
      _q.setFromEuler(_e.set(0, 0, k.spin));
      _m.compose(_p, _q, _s.setScalar(k.scale));
      bodyMesh.setMatrixAt(k.i, _m);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    slab.updateMatrixWorld(true);
    floorMat.uniforms.uSlabInv.value.copy(slab.matrixWorld).invert();
  }
  function applyDeal(d: Deal): void {
    d.forEach((cell, s) => { uvA.setXY(dealSlots[s], ...dealCell(cell)); uvB.setXY(dealSlots[s], ...dealCell(cell)); mixAttr.setX(dealSlots[s], 0); });
    uvA.needsUpdate = uvB.needsUpdate = mixAttr.needsUpdate = true;
  }

  /* ---------- render: ≤ 7 draws ---------- */
  function render(hq: boolean): void {
    applyPose();
    frame();
    // the floor's depth pass (2 draws)
    floor.visible = false;
    scene.overrideMaterial = depthOnly;
    renderer.setRenderTarget(depthRT);
    renderer.clear();
    renderer.render(scene, lightCam);
    scene.overrideMaterial = null;
    renderer.setRenderTarget(null);
    floor.visible = true;
    // three's shadow map (2) + slab (2) + floor (1)
    floorMat.uniforms.uSamples.value = hq ? PCF_SETTLED : PCF_MOVING;
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    if (hq) publishBounds();
  }

  /** the slab's projected bounds, for the press button and its focus ring (--fx/--fy/--fw/--fh on the stage) */
  const lo = new Vector3(), hi = new Vector3();
  function publishBounds(): void {
    lo.set(Infinity, Infinity, Infinity); hi.set(-Infinity, -Infinity, -Infinity);
    for (const k of cubes) {
      const h = k.scale / 2;
      _p.set(k.home.x, k.home.y, k.home.z + k.read + k.deal + k.prox);
      lo.min(_v.copy(_p).subScalar(h)); hi.max(_v.copy(_p).addScalar(h));
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z).applyMatrix4(slab.matrixWorld).project(camera);
      const x = (_v.x * 0.5 + 0.5) * size.w, y = (-_v.y * 0.5 + 0.5) * size.h;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const set = (k: string, v: number) => stage.style.setProperty(k, `${v.toFixed(1)}px`);
    set('--fx', x0); set('--fy', y0); set('--fw', x1 - x0); set('--fh', y1 - y0);
    if (button && button.hidden && !dead) button.hidden = false;
  }

  /* ---------- press (§3.4) ---------- */
  const LAST_BACK = (readSeq.length - 1) * STAGGER + OUT + HOLD; // when the last letter starts home
  const PRESS_END = LAST_BACK + FLIP_MS + FLIP_HOME;
  type PressAnim = { t: number; next: number[]; swapped: boolean[] };
  let pressAnim: PressAnim | null = null;
  let pressCount = 0;

  function posePress(a: PressAnim): void {
    const t = a.t;
    readSeq.forEach((k, i) => {
      const lt = t - i * STAGGER;
      let p = 0;
      if (k === flipCube) {
        // out with DATA, held while it turns upright, the words read and it turns back, then home last
        if (lt > 0 && lt < OUT) p = easeOutCubic(lt / OUT);
        else if (lt >= OUT) p = 1 - easeInOutSine(clamp01((t - LAST_BACK - FLIP_MS) / FLIP_HOME));
      } else if (lt > 0 && lt < OUT) p = easeOutCubic(lt / OUT);
      else if (lt >= OUT && lt < OUT + HOLD) p = 1;
      else if (lt >= OUT + HOLD) p = 1 - easeInOutSine(clamp01((lt - OUT - HOLD) / BACK));
      k.read = STEP * p;
    });
    const up = clamp01((t - FLIP_UP) / FLIP_MS), back = clamp01((t - LAST_BACK) / FLIP_MS);
    flipCube.spin = Math.PI * (easeInOutSine(up) + easeInOutSine(back));
    flipCube.read += FLIP_LIFT * (Math.sin(Math.PI * up) + Math.sin(Math.PI * back));
    dealSlots.forEach((slot, j) => {
      const u = t - (DEAL_AT + j * DEAL_STAGGER);
      const k = cubes[slot];
      let z = 0, mix = 0;
      if (u > 0 && u < RECEDE_MS) z = -RECEDE * easeInOutSine(u / RECEDE_MS);
      else if (u >= RECEDE_MS && u < RECEDE_MS + SWAP_MS) { z = -RECEDE; mix = easeInOutSine((u - RECEDE_MS) / SWAP_MS); }
      else if (u >= RECEDE_MS + SWAP_MS) {
        if (!a.swapped[j]) {
          a.swapped[j] = true;
          uvA.setXY(slot, ...dealCell(a.next[j]));
          uvA.needsUpdate = true;
        }
        z = -RECEDE * (1 - easeOutCubic(clamp01((u - RECEDE_MS - SWAP_MS) / RETURN_MS)));
      }
      k.deal = z;
      mixAttr.setX(slot, mix);
    });
    mixAttr.needsUpdate = true;
  }
  function startPress(): PressAnim {
    const next = redeal(deal, pressCount);
    next.forEach((cell, j) => uvB.setXY(dealSlots[j], ...dealCell(cell)));
    uvB.needsUpdate = true;
    return { t: 0, next, swapped: next.map(() => false) };
  }
  function endPress(): void {
    if (!pressAnim) return;
    deal = pressAnim.next;
    pressAnim = null;
    for (const k of cubes) { k.read = 0; k.deal = 0; k.spin = 0; }
    applyDeal(deal);
  }
  function press(): void {
    if (dead || intro || pressAnim) return;
    pressCount++;
    stage.dataset.pressCount = String(pressCount);
    if (mode === 'still') {
      // reduced motion: the new arrangement, at once, in one frame
      deal = redeal(deal, pressCount);
      applyDeal(deal);
      kick();
      return;
    }
    pressAnim = startPress();
    setState('moving');
    kick();
  }

  /* ---------- pointer: parallax and proximity (fine pointers, live only) ---------- */
  let pointerOK = mode === 'live' && matchMedia('(hover: hover) and (pointer: fine)').matches && session.get('sv:hero-slow') !== '1';
  let prox: { x: number; y: number } | null = null;
  const ray = new Raycaster(), ndc = new Vector2(), facePlane = new Plane(), slabInv = new Matrix4();
  const faceBounds = { x0: -2 * PITCH - 0.75, x1: 2 * PITCH + SHIFT + 0.75, y0: -0.25, y1: 6 * PITCH + 0.25 };
  function onMove(e: PointerEvent): void {
    if (!pointerOK || e.pointerType === 'touch') return;
    const r = hero.getBoundingClientRect();
    pose.yawOffT = ((e.clientX - r.left) / r.width - 0.5) * PARALLAX_YAW;
    pose.camYT = ((e.clientY - r.top) / r.height - 0.5) * PARALLAX_CAM;
    const cr = canvas.getBoundingClientRect();
    prox = null;
    if (cr.width && cr.height) {
      ndc.set(((e.clientX - cr.left) / cr.width) * 2 - 1, -((e.clientY - cr.top) / cr.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      facePlane.set(_v.set(0, 0, 1), -0.5).applyMatrix4(slab.matrixWorld);
      if (ray.ray.intersectPlane(facePlane, _p)) {
        _p.applyMatrix4(slabInv.copy(slab.matrixWorld).invert());
        if (_p.x > faceBounds.x0 && _p.x < faceBounds.x1 && _p.y > faceBounds.y0 && _p.y < faceBounds.y1) prox = { x: _p.x, y: _p.y };
      }
    }
    if (stage.dataset.state === 'rest') setState('moving');
    kick();
  }
  function onLeave(): void {
    pose.yawOffT = 0;
    pose.camYT = 0;
    prox = null;
    if (stage.dataset.state === 'rest') setState('moving');
    kick();
  }

  /* ---------- the loop: runs only while something moves ---------- */
  let intro: { t: number } | null = null;
  let running = false, raf = 0, prev = 0, frames = 0, slow = 0, dirty = false, dead = false, ready = false;
  let onScreen = true;
  /** the state a settle returns to: rest, still under reduced motion, intro for a frozen intro frame (?hero=t:ms) */
  let restState = mode === 'still' ? 'still' : 'rest';
  let waiters: (() => void)[] = [];
  const canRun = () => !dead && onScreen && !document.hidden;
  const busy = () => running || !!intro || !!pressAnim || dirty;

  function setState(s: string): void {
    stage.dataset.state = s;
  }
  function settled(): void {
    const w = waiters;
    waiters = [];
    w.forEach((f) => f());
  }
  function kick(): void {
    if (dead) return;
    if (!canRun()) { dirty = true; return; }
    if (running) return;
    running = true;
    dirty = false;
    frames = 0;
    slow = 0;
    prev = performance.now();
    raf = requestAnimationFrame(tick);
  }
  /** advance everything by dt ms; true while anything is still moving */
  function step(dt: number): boolean {
    let moving = false;
    if (intro) {
      intro.t += dt;
      const p = clamp01(intro.t / INTRO_MS);
      pose.yaw = START_YAW + (REST_YAW - START_YAW) * introEase(p);
      if (p >= 1) intro = null;
      else moving = true;
    }
    const s = dt / 1000;
    pose.yawOff = MathUtils.damp(pose.yawOff, pose.yawOffT, PARALLAX_LAMBDA, s);
    pose.camY = MathUtils.damp(pose.camY, pose.camYT, PARALLAX_LAMBDA, s);
    if (Math.abs(pose.yawOff - pose.yawOffT) > EPS_RAD || Math.abs(pose.camY - pose.camYT) > EPS_UNIT) moving = true;
    else { pose.yawOff = pose.yawOffT; pose.camY = pose.camYT; }
    if (pressAnim) {
      pressAnim.t += dt;
      if (pressAnim.t >= PRESS_END) endPress();
      else { posePress(pressAnim); moving = true; }
    }
    const twoS2 = 2 * PROX_SIGMA * PROX_SIGMA;
    for (const k of cubes) {
      let target = 0;
      if (prox && !pressAnim) {
        const dx = prox.x - k.home.x, dy = prox.y - k.home.y;
        target = PROX_PUSH * Math.exp(-(dx * dx + dy * dy) / twoS2);
      }
      k.prox = MathUtils.damp(k.prox, target, PROX_LAMBDA, s);
      if (Math.abs(k.prox - target) > EPS_UNIT) moving = true;
      else k.prox = target;
    }
    return moving;
  }
  function watchdog(): void {
    // too slow for motion here: jump to the end, keep the picture, and stop following the pointer this session
    if (intro) { intro = null; pose.yaw = REST_YAW; }
    endPress();
    pointerOK = false;
    session.set('sv:hero-slow', '1');
    pose.yawOff = pose.yawOffT = pose.camY = pose.camYT = 0;
    prox = null;
    for (const k of cubes) k.prox = 0;
  }
  function tick(now: number): void {
    raf = 0;
    if (!canRun()) { running = false; dirty = true; return; }
    try {
      const raw = now - prev;
      prev = now;
      if ((intro || pressAnim) && frames > 0) {
        slow = raw > SLOW_MS ? slow + 1 : 0;
        if (slow >= SLOW_FRAMES) watchdog();
      }
      frames++;
      const moving = step(Math.min(raw, SLOW_MS));
      if (moving) {
        render(false);
        raf = requestAnimationFrame(tick);
        return;
      }
      running = false;
      render(true); // exactly one high-quality frame per settle
      setState(restState);
      settled();
    } catch {
      fail();
    }
  }

  /* ---------- lifecycle ---------- */
  function dispose(): void {
    dead = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    running = false;
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    dprQuery?.removeEventListener('change', onDpr);
    hero.removeEventListener('pointermove', onMove);
    hero.removeEventListener('pointerleave', onLeave);
    button?.removeEventListener('click', press);
    for (const d of [faceGeo, bodyGeo, floorGeo, bodyMat, glaze, floorMat, depthOnly, atlas, depthTex, depthRT, envRT]) d.dispose();
    bodyMesh.dispose();
    faceMesh.dispose();
    renderer.dispose();
  }
  function fail(): void {
    if (dead) return;
    dispose();
    if (button) button.hidden = true;
    opts.onFail();
    settled();
  }
  const onVisibility = () => { if (!document.hidden && dirty) kick(); };
  // a new size gets one new frame (the observer's first, unchanged report is ignored)
  const ro = new ResizeObserver(() => { if (ready && (stage.clientWidth !== size.w || stage.clientHeight !== size.h)) kick(); });
  // a new pixel ratio with no new CSS size (the window moved to another screen) also gets one new frame; the query
  // matches one ratio only, so it is re-armed after each change
  let dprQuery: MediaQueryList | null = null;
  function watchDpr(): void {
    dprQuery?.removeEventListener('change', onDpr);
    dprQuery = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`);
    dprQuery.addEventListener('change', onDpr);
  }
  function onDpr(): void {
    watchDpr();
    if (ready) kick();
  }
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    if (onScreen && dirty && ready) kick();
  }, { threshold: 0.01 });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail(); }, { once: true });

  /* ---------- first frame ---------- */
  await renderer.compileAsync(scene, camera);
  if (gl.isContextLost()) { fail(); return handle(); }
  ready = true;
  ro.observe(stage);
  io.observe(stage);
  document.addEventListener('visibilitychange', onVisibility);
  watchDpr();
  button?.addEventListener('click', press);
  if (pointerOK) {
    hero.addEventListener('pointermove', onMove);
    hero.addEventListener('pointerleave', onLeave);
  }

  const freeze = debug?.match(/^(t|press):(\d+(?:\.\d+)?)$/);
  if (mode === 'still') {
    render(true);
    setState('still');
  } else if (freeze) {
    // a still of the timeline for review: the intro or a press, `ms` in
    const ms = +freeze[2];
    stage.dataset.skip = '';
    if (freeze[1] === 't') {
      pose.yaw = START_YAW + (REST_YAW - START_YAW) * introEase(clamp01(ms / INTRO_MS));
      restState = 'intro';
      render(true);
      setState('intro');
    } else {
      const a = startPress();
      a.t = Math.min(ms, PRESS_END);
      posePress(a);
      render(true);
      setState('rest');
    }
  } else {
    // the intro's first frame, drawn while the canvas is still transparent (it also compiles what compileAsync could
    // not: the shadow and depth passes); only if it is ready on time does the intro play (never animate late)
    pose.yaw = START_YAW;
    render(false);
    const r = stage.getBoundingClientRect();
    const inView = r.bottom > 0 && r.top < innerHeight && !document.hidden;
    if (debug !== 'intro' && (debug === 'rest' || performance.now() > LATE_MS || !inView || session.get('sv:hero') === 'seen')) {
      // skipped (late, out of view, seen this session, or asked for): fade in at rest
      stage.dataset.skip = '';
      pose.yaw = REST_YAW;
      render(true);
      setState('rest');
    } else {
      session.set('sv:hero', 'seen');
      intro = { t: 0 };
      setState('intro');
      kick();
    }
  }
  // the atlas is on the GPU now: give back its 8 MB canvas (the texture is never uploaded again)
  atlasCanvas.width = atlasCanvas.height = 1;
  if (!running) settled();
  return handle();

  function handle(): MonolithHandle {
    return {
      get state() { return stage.dataset.state; },
      whenSettled: () => new Promise<void>((res) => { if (dead || !busy()) res(); else waiters.push(res); }),
      jump(yawDeg: number) { intro = null; pose.yaw = MathUtils.degToRad(yawDeg); kick(); },
      press,
      dispose,
    };
  }
}
