import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { blendPreset, quantizeIntensity, type Preset } from './blend';
import { POINT_COUNT, extrasLayout, pointCount, pointOpacity, pointPositions, pointSize } from './extras';
import { containScale, fitScale } from './fit';
import { GLINT_HALF, GLINT_SLANT, glintCentre, type Glint } from './glint';
import { leanFor, type TurnedTransform } from './camera';
import { DEFAULT_PLACE, faceExtent, placeShift, type Placement } from './place';
import { GeoCache } from './geoCache';
import { rowsLayers } from './geometry';
import { shineFor } from './shine';

/** `Look` is what configure takes: a Preset for the 3D text, a FlatStyle for the 2D look. */
export interface TextRenderer<Look = Preset> {
  canvas: OffscreenCanvas;
  /** Draws one line (its rows, see wrapRows) alone on a cleared canvas at an intensity from 0 to 1, moved by `transform` (its opacity is for the caller to composite) with `sway` (0 to 1) of the text wobble, with the glint band if given, at `place`. No rows clears the canvas. */
  drawLine(rows: string[], intensity: number, t: number, transform: TurnedTransform, sway: number, glint?: Glint | null, place?: Placement): void;
  /** Draws only the sparkles and the streak of the look on a cleared canvas (the canvas is left clear when the look has none). The streak follows the line `rows` at `place`; the sparkles stay put. */
  drawExtras(intensity: number, t: number, place?: Placement, rows?: string[]): void;
  /** Builds the geometry for rows ahead of drawing them (it only fills the cache). */
  prebuild(rows: string[], intensity: number, place?: Placement): void;
  /** Switches the font and look without creating a new WebGL context. */
  configure(font: Font, look: Look): void;
  dispose(): void;
}

interface Uniforms {
  uTop: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uBot: { value: THREE.Color };
  uYmin: { value: number };
  uYmax: { value: number };
  uFire: { value: number };
  uTime: { value: number };
  uGlintPos: { value: number };
  uGlintAmt: { value: number };
  uShineOn: { value: number };
  uShineH: { value: number };
  uShineSlant: { value: number };
  uShineWidth: { value: number };
  uShineSoft: { value: number };
  uShineColor: { value: THREE.Color };
  uShineAmt: { value: number };
  uLift: { value: number };
  uLean: { value: number };
}

type GradientMaterial = THREE.MeshPhysicalMaterial & { userData: { u: Uniforms } };

// Physical material with a vertical three-stop colour gradient painted over the base colour.
function makeMaterial(uTime: { value: number }, glint: Pick<Uniforms, 'uGlintPos' | 'uGlintAmt'>): GradientMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.3 }) as GradientMaterial;
  const u: Uniforms = {
    uTop: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uBot: { value: new THREE.Color() },
    uYmin: { value: -0.5 },
    uYmax: { value: 0.5 },
    uFire: { value: 0 },
    uTime,
    ...glint,
    uShineOn: { value: 0 },
    uShineH: { value: 0 },
    uShineSlant: { value: 0 },
    uShineWidth: { value: 0 },
    uShineSoft: { value: 0 },
    uShineColor: { value: new THREE.Color() },
    uShineAmt: { value: 0 },
    uLift: { value: 0 },
    uLean: { value: 0 },
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP;\nattribute vec2 shineUv; varying vec2 vShine; varying float vFront; uniform float uLean;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = vec3(position.x, position.y + uLean * position.z, position.z);\nvShine = shineUv;\nvFront = step(0.9, normal.z);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP;\nuniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; uniform float uYmin; uniform float uYmax; uniform float uFire; uniform float uTime; uniform float uGlintPos; uniform float uGlintAmt;
varying vec2 vShine; uniform float uShineOn; uniform float uShineH; uniform float uShineSlant; uniform float uShineWidth; uniform float uShineSoft; uniform vec3 uShineColor; uniform float uShineAmt;
varying float vFront; uniform float uLift;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }`)
      .replace(
        '#include <color_fragment>',
        // The reflection line replaces the block gradient: lower tones under a hard edge, a bright band fading out above it.
        `#include <color_fragment>
float gs = clamp((vP.y - uYmin) / (uYmax - uYmin), 0., 1.);
diffuseColor.rgb = gs < 0.5 ? mix(uBot, uMid, gs * 2.0) : mix(uMid, uTop, (gs - 0.5) * 2.0);
if (uShineOn > 0.5) {
  float s = vShine.y;
  float d = s - (uShineH + uShineSlant * vShine.x);
  vec3 below = mix(uBot, uMid, clamp(s / max(uShineH, 0.001), 0., 1.));
  vec3 above = mix(uTop, uShineColor, uShineAmt * (1. - smoothstep(0., max(uShineWidth, 0.001), max(d, 0.))));
  float e = max(uShineSoft, fwidth(d));
  diffuseColor.rgb = mix(below, above, smoothstep(-e, e, d));
}`,
      )
      // Stepped sides are seen almost edge-on, where any gloss turns into a mirror and flashes white slivers, so they are matte.
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (uLift > 0.) roughnessFactor = mix(1., roughnessFactor, vFront);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nif (uLift > 0.) material.clearcoat *= vFront;\n#endif')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * uLift * (1. - vFront); // the stepped sides face away from the lights
if (uFire > 0.001) {
  float s = 1. - clamp((vP.y - uYmin) / (uYmax - uYmin), 0., 1.);
  float n  = fbm(vP.xy * 2.4 + vec2(uTime * 0.12, -uTime * 0.7));
  float n2 = fbm(vP.xy * 6.0 + vec2(-uTime * 0.2, -uTime * 1.5));
  float hh = clamp(n * 0.8 + n2 * 0.4 + s * 0.3 - 0.32, 0., 1.);
  vec3 r = mix(vec3(0.04,0.0,0.0), vec3(1.0,0.12,0.0), smoothstep(0.25,0.5,hh));
  r = mix(r, vec3(1.0,0.6,0.04), smoothstep(0.5,0.72,hh));
  r = mix(r, vec3(1.0,0.95,0.55), smoothstep(0.78,1.0,hh));
  totalEmissiveRadiance += r * uFire;
}
if (uGlintAmt > 0.001) {
  float d = (vP.x - vP.y * ${GLINT_SLANT.toFixed(3)} - uGlintPos) / ${GLINT_HALF.toFixed(3)};
  totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * max(0.0, 1.0 - d * d) * uGlintAmt * 2.5; // 2.5 clears the bloom threshold
}`);
  };
  return m;
}

// Dark room with bright softboxes: strong, contrasty reflections for metal.
function makeEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x4a4b58, side: THREE.BackSide })));
  const add = (w: number, h: number, x: number, y: number, z: number, intensity: number, color = 0xffffff) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    env.add(p);
  };
  add(16, 5, 0, 14, 2, 5);
  add(3, 14, -14, 2, 4, 3.5, 0xfff0dc);
  add(3, 14, 14, 2, 4, 3.5, 0xdce8ff);
  add(10, 2.5, 0, -9, 8, 2.5, 0xffd9b0);
  add(16, 10, 0, 2, 16, 2.2);
  add(2, 10, -8, 0, -14, 5);
  add(2, 10, 8, 0, -14, 5);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.02).texture;
  pm.dispose();
  env.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });
  return tex;
}


// The prototype's sprite textures (starTexture, streakTexture), drawn on an OffscreenCanvas.
function canvasTexture(w: number, h: number, paint: (g: OffscreenCanvasRenderingContext2D) => void): THREE.Texture {
  const c = new OffscreenCanvas(w, h);
  paint(c.getContext('2d') as OffscreenCanvasRenderingContext2D);
  const t = new THREE.CanvasTexture(c as unknown as HTMLCanvasElement); // three accepts an OffscreenCanvas; its type does not say so
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function starTexture(): THREE.Texture {
  return canvasTexture(128, 128, (g) => {
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.15, 'rgba(255,255,255,.85)');
    rg.addColorStop(0.4, 'rgba(255,255,255,.18)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = 'lighter';
    for (const [w, h] of [[128, 5], [5, 128]]) {
      const lg = g.createLinearGradient(0, 0, w > h ? 128 : 0, w > h ? 0 : 128);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,.95)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      g.fillRect(64 - w / 2, 64 - h / 2, w, h);
    }
  });
}

function streakTexture(): THREE.Texture {
  return canvasTexture(512, 64, (g) => {
    const lg = g.createLinearGradient(0, 0, 512, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,1)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.fillRect(0, 0, 512, 64);
    g.globalCompositeOperation = 'destination-in';
    const vg = g.createLinearGradient(0, 0, 0, 64);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.5, 'rgba(0,0,0,1)');
    vg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = vg;
    g.fillRect(0, 0, 512, 64);
  });
}

const MIN_CACHED = 16; // the geometry in use plus the levels a line will pass through; the rest is evicted oldest first

export function createTextRenderer(opts: { width: number; height: number; font: Font; preset: Preset; premultipliedAlpha?: boolean; clear?: string }): TextRenderer {
  const { width, height } = opts;
  let font = opts.font;
  let preset = opts.preset;
  let fontVersion = 0;
  const canvas = new OffscreenCanvas(width, height);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: opts.premultipliedAlpha ?? true, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  if (opts.clear) renderer.setClearColor(opts.clear, 1); // reference render on a flat background
  else renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  scene.environment = makeEnv(renderer);
  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
  // The camera never moves: it sees REFERENCE_VIEW_H world units of height at the text plane, and every line is scaled to fit instead.
  const REFERENCE_VIEW_H = 4;
  camera.position.set(0, 0, REFERENCE_VIEW_H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  camera.lookAt(0, 0, 0);
  const view = { w: REFERENCE_VIEW_H * camera.aspect, h: REFERENCE_VIEW_H };
  const key = new THREE.DirectionalLight(0xffffff, 2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xaab8ff, 1.2);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  const group = new THREE.Group();
  scene.add(group);
  // The up and down lean is a shear applied at draw time, so turning the camera never rebuilds geometry.
  const leaning = new THREE.Group();
  leaning.matrixAutoUpdate = false;
  group.add(leaning);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(width, height);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.3, 0.55, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const timeU = { value: 0 }; // one clock for the Fire flame, shared by the four materials
  const glintU = { uGlintPos: { value: 0 }, uGlintAmt: { value: 0 } }; // shared too, and set on every line drawn
  const materials = preset.simple.layers.map(() => makeMaterial(timeU, glintU));

  // Sparkle points and the light streak: additive sprites in the scene (not in the swaying text group), sized from the camera view.
  const starMap = starTexture();
  const streakMap = streakTexture();
  const positions = new Float32Array(POINT_COUNT * 3);
  const pointsGeo = new THREE.BufferGeometry();
  pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pointsMat = new THREE.PointsMaterial({ map: starMap, size: 0.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const points = new THREE.Points(pointsGeo, pointsMat);
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  const streakMat = new THREE.MeshBasicMaterial({ map: streakMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const streakGeo = new THREE.PlaneGeometry(1, 1);
  const streak = new THREE.Mesh(streakGeo, streakMat);
  streak.position.z = -0.35; // set from the view on every draw
  streak.visible = false;
  scene.add(streak);
  const meshes: THREE.Mesh[] = [];
  const geoCache = new GeoCache<THREE.BufferGeometry[]>(MIN_CACHED, (geos) => geos.forEach((g) => g.dispose()));
  let lastKey = '';
  let block = { w: 1, h: 1 };
  const bounds = new THREE.Box3(); // every layer, back ones included
  // What shapes the geometry (offsets, depths, bevels) per intensity step: colours and light do not, so a colour drag reuses the cache.
  const shapeSig = new Map<number, string>();
  const sigFor = (q: number) => {
    let s = shapeSig.get(q);
    if (s === undefined) {
      s = blendPreset(preset, q).layers.map((l) => [l.off, l.zf, l.d, l.bevT, l.bevS].join(',')).join(';') + `|${preset.skew}|${preset.drop?.x}`;
      shapeSig.set(q, s);
    }
    return s;
  };

  function geometryFor(rows: string[], q: number, align: Placement['col']): { cacheKey: string; geos: THREE.BufferGeometry[] } {
    const cacheKey = `${fontVersion}|${q}|${align}|${sigFor(q)}|${rows.join('\n')}`;
    let geos = geoCache.get(cacheKey);
    if (!geos) {
      geos = rowsLayers(font, rows, blendPreset(preset, q).layers, preset.skew, undefined, preset.drop?.x, align);
      geoCache.set(cacheKey, geos, [cacheKey, lastKey]); // the geometry on screen is never evicted
    }
    return { cacheKey, geos };
  }

  /** The size of the face, which the fit and the placement are measured on. */
  function faceSize(face: THREE.BufferGeometry): { w: number; h: number } {
    face.computeBoundingBox();
    const b = face.boundingBox!;
    return isFinite(b.min.x) ? { w: b.max.x - b.min.x, h: b.max.y - b.min.y } : { w: 0, h: 0 };
  }

  function rebuild(rows: string[], q: number, align: Placement['col']) {
    const { cacheKey, geos } = geometryFor(rows, q, align);
    if (cacheKey !== lastKey) {
      lastKey = cacheKey;
      meshes.forEach((m) => leaning.remove(m));
      meshes.length = 0;
      geos.forEach((g, i) => {
        const m = new THREE.Mesh(g, materials[i]);
        leaning.add(m);
        meshes.push(m);
      });
    }
    bounds.makeEmpty();
    for (const g of geos) { g.computeBoundingBox(); bounds.union(g.boundingBox!); }
    block = faceSize(geos[0]);
  }

  return {
    canvas,
    prebuild(rows, intensity, place = DEFAULT_PLACE) {
      if (rows.length) geometryFor(rows, quantizeIntensity(intensity), place.col);
    },
    configure(f, p) {
      if (f !== font) { font = f; fontVersion++; }
      preset = p;
      shapeSig.clear();
    },
    drawLine(rows, intensity, t, transform, sway, glint, place = DEFAULT_PLACE) {
      if (!rows.length) { renderer.clear(); return; }
      rebuild(rows, quantizeIntensity(intensity), place.col);
      const cfg = blendPreset(preset, intensity);
      const hh = block.h / 2 + 0.1;
      const lean = transform.cam ? leanFor(preset.drop?.y, transform.cam.x) : 0;
      leaning.matrix.set(1, 0, 0, 0, 0, 1, lean, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      leaning.matrixWorldNeedsUpdate = true;
      bounds.applyMatrix4(leaning.matrix); // rebuild() measured them unsheared
      cfg.layers.forEach((l, i) => {
        const m = materials[i];
        const u = m.userData.u;
        u.uTop.value.set(l.mat.color);
        u.uBot.value.set(l.mat.colorB);
        if (l.mat.mid) u.uMid.value.set(l.mat.mid);
        else u.uMid.value.copy(u.uTop.value).lerp(u.uBot.value, 0.5);
        u.uYmin.value = -hh;
        u.uYmax.value = hh;
        u.uFire.value = i === 0 ? cfg.fx.fire ?? 0 : 0;
        m.metalness = l.mat.metal;
        m.roughness = l.mat.rough;
        m.clearcoat = l.mat.clear;
        m.clearcoatRoughness = 0.05;
        m.envMapIntensity = cfg.fx.env;
        u.uLift.value = preset.drop ? 0.3 : 0;
        u.uLean.value = lean;
        const line = shineFor(preset, i);
        u.uShineOn.value = line ? 1 : 0; // set for every material on every draw, so a switch of look leaves no line behind
        if (line) {
          u.uShineH.value = line.height;
          u.uShineSlant.value = line.slant;
          u.uShineWidth.value = line.width;
          u.uShineSoft.value = line.softness;
          u.uShineColor.value.set(line.color);
          u.uShineAmt.value = line.strength;
        }
      });
      timeU.value = t;
      glintU.uGlintAmt.value = glint ? glint.strength : 0;
      glintU.uGlintPos.value = glint ? glintCentre(glint.pos, block.w, block.h) : 0;
      points.visible = false;
      streak.visible = false;
      group.visible = true;
      // Where the line is: fitted to the box, moved by the motion, with the wobble (a pure function of t so the same frame always renders the same).
      const wobble = Number.isFinite(sway) ? Math.min(1, Math.max(0, sway)) : 1;
      const fit = fitScale({ w: block.w, h: block.h, view }) * (place.size / 100);
      // A turned camera can swing the deep layers out of the frame.
      const keep = transform.cam ? containScale({ box: bounds, scale: fit, rot: transform.cam, sway: { x: wobble * 0.05, y: wobble * 0.2 }, dist: camera.position.z, view }) : 1;
      group.scale.setScalar(Math.max(1e-4, fit * keep * transform.scale));
      group.position.set(transform.x * view.w, transform.y * view.h, transform.z * view.h);
      group.rotation.set(wobble * Math.sin(t * 0.37 + 1) * 0.05 + transform.rotX, wobble * Math.sin(t * 0.55) * 0.2 + transform.rotY, 0);
      bloom.strength = cfg.fx.bloom;
      key.intensity = cfg.fx.key;
      const a = THREE.MathUtils.degToRad(35);
      scene.environmentRotation.y = a;
      key.position.set(Math.cos(a) * 5, 3.5, Math.sin(a) * 5 + 4);
      // The camera's window onto the scene is slid instead of the text: the letters look the same in a corner, and nothing is cut off on the way in.
      const shift = placeShift(place, faceExtent(block, fit * keep, view, transform.cam, camera.position.z));
      if (shift.x || shift.y) camera.setViewOffset(width, height, -shift.x * width, shift.y * height, width, height);
      if (cfg.fx.bloom > 0) composer.render();
      else renderer.render(scene, camera);
      camera.clearViewOffset();
    },
    drawExtras(intensity, t, place = DEFAULT_PLACE, rows = []) {
      const cfg = blendPreset(preset, intensity);
      group.visible = false;
      // The extras follow the camera's view of the text plane, which never changes, so they stay put whatever the lines do.
      const layout = extrasLayout(view);
      const n = pointCount(cfg.fx.points);
      points.visible = n > 0;
      if (n > 0) {
        pointPositions(t, preset.points, n, layout.box, positions);
        pointsGeo.setDrawRange(0, n);
        pointsGeo.attributes.position.needsUpdate = true;
        pointsMat.opacity = pointOpacity(cfg.fx.points);
        pointsMat.size = pointSize(preset.points, t, layout.k);
        pointsMat.color.set(preset.pointColor);
      }
      streak.visible = cfg.fx.streak > 0.001;
      if (streak.visible) {
        streak.scale.set(layout.streak.w, layout.streak.h, 1);
        // The streak goes where the words go. It is behind them, so the same move on screen is a little more in the world.
        const face = rows.length && (place.col || place.row) ? faceSize(geometryFor(rows, quantizeIntensity(intensity), place.col).geos[0]) : { w: 0, h: 0 };
        const shift = placeShift(place, faceExtent(face, fitScale({ w: face.w, h: face.h, view }) * (place.size / 100), view));
        const deeper = (camera.position.z - layout.streak.z) / camera.position.z;
        streak.position.set(shift.x * view.w * deeper, shift.y * view.h * deeper, layout.streak.z);
        streakMat.opacity = Math.min(1, cfg.fx.streak);
        streakMat.color.set(preset.streakColor);
      }
      if (!points.visible && !streak.visible) { renderer.clear(); return; }
      bloom.strength = cfg.fx.bloom;
      if (cfg.fx.bloom > 0) composer.render();
      else renderer.render(scene, camera);
    },
    dispose() {
      geoCache.clear();
      materials.forEach((m) => m.dispose());
      starMap.dispose();
      streakMap.dispose();
      pointsGeo.dispose();
      pointsMat.dispose();
      streakGeo.dispose();
      streakMat.dispose();
      (scene.environment as THREE.Texture).dispose();
      bloom.dispose(); // EffectComposer.dispose() does not dispose its passes
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // dispose() alone leaves the WebGL context alive
    },
  };
}
