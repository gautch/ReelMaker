import * as THREE from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TTFLoader } from './ttfloader_local.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import bowlbyData from '@fontsource/bowlby-one/files/bowlby-one-latin-400-normal.woff';
import antonData from '@fontsource/anton/files/anton-latin-400-normal.woff';
import bungeeData from '@fontsource/bungee/files/bungee-latin-400-normal.woff';
import lilitaData from '@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff';

/* ------------------------------------------------------------------ fonts */
const ttf = new TTFLoader();
const toBuf = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
const FONTS = {
  bowlby: new Font(ttf.parse(toBuf(bowlbyData))),
  anton: new Font(ttf.parse(toBuf(antonData))),
  bungee: new Font(ttf.parse(toBuf(bungeeData))),
  lilita: new Font(ttf.parse(toBuf(lilitaData))),
};

/* ---------------------------------------------------------------- presets
   A preset = two full parameter sets (simple / extreme) with identical shape.
   One intensity value (0..1) blends every number and colour between them.
   Layers go front -> back: face, rim1, rim2, body (extrusion).
   zf = z of the layer's front cap, off = outline inflation, d = extrude depth */
const L = (off, zf, d, bevT, bevS, mat) => ({ off, zf, d, bevT, bevS, mat });

const PRESETS = {
  gold: {
    label: 'Gold Award', font: 'bowlby', skew: 0, text: 'AWARD', points: 'twinkle', pointColor: '#ffe7a0',
    bg: { inner: '#4a3512', outer: '#060403', speckle: true },
    simple: {
      fx: { bloom: 0.06, env: 1.0, streak: 0, points: 0.0, key: 1.0 },
      layers: [
        L(0.0, 0, 0.05, 0.035, 0.03, { color: '#f6c850', colorB: '#c8861a', metal: 1, rough: 0.28, clear: 0.2 }),
        L(0.004, -0.02, 0.05, 0.01, 0.004, { color: '#fff0b0', colorB: '#fff0b0', metal: 1, rough: 0.2, clear: 0 }),
        L(0.006, -0.04, 0.05, 0.01, 0.004, { color: '#b8791a', colorB: '#b8791a', metal: 1, rough: 0.3, clear: 0 }),
        L(0.008, -0.06, 0.16, 0.01, 0.006, { color: '#6d4208', colorB: '#6d4208', metal: 1, rough: 0.4, clear: 0 }),
      ],
    },
    extreme: {
      fx: { bloom: 0.2, env: 1.1, streak: 0.45, points: 0.45, key: 0.55 },
      layers: [
        L(0.0, 0, 0.09, 0.05, 0.045, { color: '#ffd35a', colorB: '#d98a10', metal: 0.88, rough: 0.2, clear: 0.35 }),
        L(0.05, -0.04, 0.09, 0.02, 0.014, { color: '#fff0a8', colorB: '#ffd45c', metal: 0.9, rough: 0.15, clear: 0.3 }),
        L(0.1, -0.08, 0.1, 0.025, 0.022, { color: '#e0a02a', colorB: '#9c5f0c', metal: 0.9, rough: 0.2, clear: 0.3 }),
        L(0.13, -0.12, 0.42, 0.03, 0.03, { color: '#9a5e0c', colorB: '#4a2905', metal: 0.85, rough: 0.3, clear: 0.2 }),
      ],
    },
  },

  candy: {
    label: 'Candy', font: 'lilita', skew: 0, text: 'Unicorn', points: 'float', pointColor: '#ffffff',
    bg: { inner: '#ff5bd0', outer: '#e3139a', speckle: false },
    simple: {
      fx: { bloom: 0.03, env: 0.3, streak: 0, points: 0.0, key: 1.2 },
      layers: [
        L(0.0, 0, 0.06, 0.05, 0.045, { color: '#10a0ff', colorB: '#ffe830', mid: '#7fe6c8', metal: 0, rough: 0.45, clear: 0.25 }),
        L(0.004, -0.02, 0.06, 0.01, 0.004, { color: '#ffffff', colorB: '#ffffff', metal: 0, rough: 0.4, clear: 0 }),
        L(0.016, -0.04, 0.06, 0.02, 0.01, { color: '#ff2f8f', colorB: '#ff2f8f', metal: 0, rough: 0.4, clear: 0.4 }),
        L(0.02, -0.06, 0.12, 0.02, 0.01, { color: '#8a2ad8', colorB: '#8a2ad8', metal: 0, rough: 0.5, clear: 0 }),
      ],
    },
    extreme: {
      fx: { bloom: 0.06, env: 0.3, streak: 0, points: 0.5, key: 1.3 },
      layers: [
        L(0.0, 0, 0.1, 0.075, 0.06, { color: '#10a0ff', colorB: '#ffe830', mid: '#7fe6c8', metal: 0, rough: 0.45, clear: 0.25 }),
        L(0.022, -0.05, 0.1, 0.03, 0.015, { color: '#ffffff', colorB: '#ffffff', metal: 0, rough: 0.3, clear: 0.8 }),
        L(0.07, -0.1, 0.1, 0.05, 0.04, { color: '#ff2f8f', colorB: '#ff2f8f', metal: 0, rough: 0.25, clear: 1 }),
        L(0.085, -0.15, 0.5, 0.04, 0.03, { color: '#7a1fd0', colorB: '#4a0f99', metal: 0, rough: 0.35, clear: 0.5 }),
      ],
    },
  },

  fire: {
    label: 'Fire', font: 'anton', skew: 0, text: 'FIRE', points: 'rise', pointColor: '#ffb040',
    bg: { inner: '#2a0c05', outer: '#060101', speckle: false },
    simple: {
      fx: { bloom: 0.12, env: 0.7, streak: 0, points: 0.0, key: 1.0, fire: 0.4 },
      layers: [
        L(0.0, 0, 0.05, 0.03, 0.028, { color: '#30140a', colorB: '#30140a', metal: 0.6, rough: 0.35, clear: 0.2 }),
        L(0.004, -0.02, 0.05, 0.01, 0.004, { color: '#ffb02e', colorB: '#ffb02e', metal: 1, rough: 0.25, clear: 0 }),
        L(0.006, -0.04, 0.05, 0.01, 0.004, { color: '#a82208', colorB: '#a82208', metal: 0.8, rough: 0.35, clear: 0 }),
        L(0.008, -0.06, 0.16, 0.01, 0.006, { color: '#1a0804', colorB: '#1a0804', metal: 0.6, rough: 0.5, clear: 0 }),
      ],
    },
    extreme: {
      fx: { bloom: 0.35, env: 0.8, streak: 0, points: 0.8, key: 1.0, fire: 1.15 },
      layers: [
        L(0.0, 0, 0.09, 0.045, 0.04, { color: '#2a0f06', colorB: '#2a0f06', metal: 0.7, rough: 0.28, clear: 0.6 }),
        L(0.022, -0.04, 0.09, 0.025, 0.016, { color: '#ffd24a', colorB: '#ff8a1c', metal: 1, rough: 0.2, clear: 0.4 }),
        L(0.05, -0.08, 0.1, 0.03, 0.025, { color: '#c42a0a', colorB: '#7a1204', metal: 0.8, rough: 0.28, clear: 0.4 }),
        L(0.064, -0.12, 0.4, 0.03, 0.028, { color: '#241008', colorB: '#0c0402', metal: 0.7, rough: 0.4, clear: 0.2 }),
      ],
    },
  },

  chrome: {
    label: 'Chrome', font: 'bungee', skew: 0.22, text: 'FURIOUS', points: 'streak', pointColor: '#ffae55',
    bg: { inner: '#1a1430', outer: '#020206', speckle: false },
    simple: {
      fx: { bloom: 0.06, env: 1.0, streak: 0.0, points: 0.0, key: 1.0 },
      layers: [
        L(0.0, 0, 0.05, 0.03, 0.026, { color: '#dfe5f5', colorB: '#4a5270', metal: 1, rough: 0.08, clear: 0 }),
        L(0.004, -0.02, 0.05, 0.01, 0.004, { color: '#ffffff', colorB: '#ffffff', metal: 1, rough: 0.05, clear: 0 }),
        L(0.006, -0.04, 0.05, 0.01, 0.004, { color: '#9fb2d8', colorB: '#9fb2d8', metal: 1, rough: 0.1, clear: 0 }),
        L(0.008, -0.06, 0.16, 0.01, 0.006, { color: '#15161c', colorB: '#15161c', metal: 1, rough: 0.2, clear: 0 }),
      ],
    },
    extreme: {
      fx: { bloom: 0.3, env: 1.3, streak: 1.0, points: 0.6, key: 0.6 },
      layers: [
        L(0.0, 0, 0.09, 0.045, 0.04, { color: '#dfe5f5', colorB: '#2b3148', metal: 1, rough: 0.06, clear: 0.3 }),
        L(0.014, -0.04, 0.09, 0.02, 0.012, { color: '#ffffff', colorB: '#c4cde2', metal: 1, rough: 0.04, clear: 0.5 }),
        L(0.034, -0.08, 0.1, 0.03, 0.02, { color: '#b4c4e6', colorB: '#6d7da4', metal: 1, rough: 0.06, clear: 0.5 }),
        L(0.05, -0.12, 0.4, 0.03, 0.026, { color: '#101117', colorB: '#050509', metal: 1, rough: 0.18, clear: 0.4 }),
      ],
    },
  },
};

/* ------------------------------------------------------------------- utils */
const lerp = (a, b, t) => a + (b - a) * t;
function lerpObj(a, b, t) {
  if (typeof a === 'number') return lerp(a, b, t);
  if (typeof a === 'string') return '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
  if (Array.isArray(a)) return a.map((v, i) => lerpObj(v, b[i], t));
  const o = {};
  for (const k in a) o[k] = lerpObj(a[k], b[k] ?? a[k], t);
  return o;
}

/* ------------------------------------------------------------------- scene */
const canvasHost = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
canvasHost.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0, 10);

/* custom studio environment: dark room with bright softboxes -> strong, contrasty reflections */
function makeEnv() {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x4a4b58, side: THREE.BackSide }));
  env.add(room);
  const add = (w, h, x, y, z, intensity, color = 0xffffff) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z); p.lookAt(0, 0, 0); env.add(p);
  };
  add(16, 5, 0, 14, 2, 5);               // big top softbox
  add(3, 14, -14, 2, 4, 3.5, 0xfff0dc);    // warm left strip
  add(3, 14, 14, 2, 4, 3.5, 0xdce8ff);     // cool right strip
  add(10, 2.5, 0, -9, 8, 2.5, 0xffd9b0);    // low warm card
  add(16, 10, 0, 2, 16, 2.2);                 // front fill
  add(2, 10, -8, 0, -14, 5);             // back rim strips
  add(2, 10, 8, 0, -14, 5);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.02).texture;
  pm.dispose();
  return tex;
}
scene.environment = makeEnv();

const key = new THREE.DirectionalLight(0xffffff, 2);
scene.add(key);
const rim = new THREE.DirectionalLight(0xaab8ff, 1.2);
rim.position.set(-4, 2, -3);
scene.add(rim);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.55, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ------------------------------------------------- patched material (gradient + fire) */
const timeU = { value: 0 };
function makeMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.3 });
  m.userData.u = {
    uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uBot: { value: new THREE.Color() },
    uYmin: { value: -0.5 }, uYmax: { value: 0.5 }, uFire: { value: 0 }, uTime: timeU,
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vP;
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; uniform float uYmin; uniform float uYmax; uniform float uFire; uniform float uTime;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float gs = clamp((vP.y - uYmin) / (uYmax - uYmin), 0., 1.);
diffuseColor.rgb = gs < 0.5 ? mix(uBot, uMid, gs * 2.0) : mix(uMid, uTop, (gs - 0.5) * 2.0);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uFire > 0.001) {
  float s = 1. - clamp((vP.y - uYmin) / (uYmax - uYmin), 0., 1.);
  float n  = fbm(vP.xy * 2.4 + vec2(uTime * 0.12, -uTime * 0.7));
  float n2 = fbm(vP.xy * 6.0 + vec2(-uTime * 0.2, -uTime * 1.5));
  float hh = clamp(n * 0.8 + n2 * 0.4 + s * 0.3 - 0.32, 0., 1.);
  vec3 r = mix(vec3(0.04,0.0,0.0), vec3(1.0,0.12,0.0), smoothstep(0.25,0.5,hh));
  r = mix(r, vec3(1.0,0.6,0.04), smoothstep(0.5,0.72,hh));
  r = mix(r, vec3(1.0,0.95,0.55), smoothstep(0.78,1.0,hh));
  totalEmissiveRadiance += r * uFire;
}`);
  };
  return m;
}

/* ------------------------------------------------------------- sprites / fx */
function starTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.15, 'rgba(255,255,255,.85)');
  rg.addColorStop(0.4, 'rgba(255,255,255,.18)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  g.globalCompositeOperation = 'lighter';
  for (const [w, h] of [[128, 5], [5, 128]]) {
    const lg = g.createLinearGradient(0, 0, w > h ? 128 : 0, w > h ? 0 : 128);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(.5, 'rgba(255,255,255,.95)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.fillRect(64 - w / 2, 64 - h / 2, w, h);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function streakTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 0, 512, 0);
  lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg; g.fillRect(0, 0, 512, 64);
  g.globalCompositeOperation = 'destination-in';
  const vg = g.createLinearGradient(0, 0, 0, 64);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(.5, 'rgba(0,0,0,1)'); vg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = vg; g.fillRect(0, 0, 512, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const N_PTS = 180;
const ptsGeo = new THREE.BufferGeometry();
ptsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_PTS * 3), 3));
const ptsMat = new THREE.PointsMaterial({ map: starTexture(), size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
const points = new THREE.Points(ptsGeo, ptsMat);
points.frustumCulled = false;
scene.add(points);
const seeds = Array.from({ length: N_PTS }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), s: 0.4 + Math.random(), p: Math.random() * 6.28 }));

const streak = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: streakTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x9ec1ff }));
streak.position.z = -0.35;
scene.add(streak);

function backdrop(cfg) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(512, 330, 20, 512, 330, 640);
  rg.addColorStop(0, cfg.inner); rg.addColorStop(1, cfg.outer);
  g.fillStyle = rg; g.fillRect(0, 0, 1024, 640);
  if (cfg.speckle) {
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(255,${200 + Math.random() * 55 | 0},${120 + Math.random() * 80 | 0},${Math.random() * 0.35})`;
      const s = Math.random() * 1.8; g.fillRect(Math.random() * 1024, Math.random() * 640, s, s);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ------------------------------------------------------------- text builder */
const group = new THREE.Group();
scene.add(group);

const S = {
  preset: 'gold', text: 'AWARD', intensity: 0, light: 35, depthMul: 1, bevelMul: 1, glowMul: 1,
  pulse: false, sway: true,
};
let materials = [];
let layerMeshes = [];
let geoCache = new Map();
let shapeInfo = { cx: 0, cy: 0, w: 4, h: 1 };
let lastGeoKey = '';
let dirtyGeo = true;

function measure(font, text, skew) {
  const shapes = font.generateShapes(text, 1);
  const g = new THREE.ShapeGeometry(shapes);
  if (skew) g.applyMatrix4(new THREE.Matrix4().set(1, skew, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
  g.computeBoundingBox();
  const b = g.boundingBox; g.dispose();
  return { cx: (b.min.x + b.max.x) / 2, cy: (b.min.y + b.max.y) / 2, w: b.max.x - b.min.x, h: b.max.y - b.min.y };
}

function layerGeo(font, text, skew, l) {
  const bt = Math.max(l.bevT * S.bevelMul, 0.002), bs = Math.max(l.bevS * S.bevelMul, 0.002);
  const depth = l.d * S.depthMul;
  const g = new TextGeometry(text, {
    font, size: 1, depth, curveSegments: 7, bevelEnabled: true,
    bevelThickness: bt, bevelSize: bs, bevelOffset: l.off - bs, bevelSegments: 5,
  });
  if (skew) g.applyMatrix4(new THREE.Matrix4().set(1, skew, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
  // front cap sits at z = zf
  g.translate(-shapeInfo.cx, -shapeInfo.cy, l.zf - depth - bt);
  return g;
}

function setPreset(id) {
  S.preset = id;
  const P = PRESETS[id];
  S.text = P.text;
  document.getElementById('text').value = S.text;
  materials.forEach((m) => m.dispose());
  materials = [0, 1, 2, 3].map(makeMaterial);
  scene.background = backdrop(P.bg);
  ptsMat.color.set(P.pointColor);
  streak.material.color.set(id === 'gold' ? '#ffd98a' : '#9ec1ff');
  clearCache();
  document.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('on', b.dataset.preset === id));
  dirtyGeo = true;
}
function clearCache() {
  geoCache.forEach((arr) => arr.forEach((g) => g.dispose()));
  geoCache.clear(); lastGeoKey = '';
}

function rebuildGeometry() {
  const P = PRESETS[S.preset];
  const font = FONTS[P.font];
  const text = S.text.trim() || ' ';
  shapeInfo = measure(font, text, P.skew);
  const q = Math.round(S.intensity * 20) / 20;
  const key = `${S.preset}|${text}|${q}|${S.depthMul.toFixed(2)}|${S.bevelMul.toFixed(2)}`;
  if (key === lastGeoKey) return;
  lastGeoKey = key;
  let geos = geoCache.get(key);
  if (!geos) {
    const cfg = lerpObj(P.simple, P.extreme, q);
    geos = cfg.layers.map((l) => layerGeo(font, text, P.skew, l));
    geoCache.set(key, geos);
    if (geoCache.size > 120) { const k0 = geoCache.keys().next().value; geoCache.get(k0).forEach((g) => g.dispose()); geoCache.delete(k0); }
  }
  layerMeshes.forEach((m) => group.remove(m));
  layerMeshes = geos.map((g, i) => { const m = new THREE.Mesh(g, materials[i]); group.add(m); return m; });
  // rest-state z-extent for points + camera framing
  const pad = 0.55;
  const w = shapeInfo.w + pad, h = shapeInfo.h + pad;
  const fovY = THREE.MathUtils.degToRad(camera.fov);
  const dH = (h / 2) / Math.tan(fovY / 2);
  const dW = (w / 2) / (Math.tan(fovY / 2) * camera.aspect);
  camera.position.z = Math.max(dH, dW) * 1.3 + 0.5;
  streak.scale.set(Math.max(w * 2.6, 6), 0.55 * Math.max(1, shapeInfo.h), 1);
  streak.position.y = 0;
  seeds.forEach((s) => { s.bx = (s.x - 0.5) * (shapeInfo.w + 1.6); s.by = (s.y - 0.5) * (shapeInfo.h + 1.2); s.bz = 0.1 + s.z * 0.9; });
}

function applyMaterials(t) {
  const P = PRESETS[S.preset];
  const cfg = lerpObj(P.simple, P.extreme, t);
  const hh = shapeInfo.h / 2 + 0.1;
  cfg.layers.forEach((l, i) => {
    const m = materials[i], u = m.userData.u, mt = l.mat;
    u.uTop.value.set(mt.color); u.uBot.value.set(mt.colorB);
    if (mt.mid) u.uMid.value.set(mt.mid); else u.uMid.value.copy(u.uTop.value).lerp(u.uBot.value, 0.5);
    u.uYmin.value = -hh; u.uYmax.value = hh;
    u.uFire.value = i === 0 ? (cfg.fx.fire || 0) : 0;
    m.metalness = mt.metal; m.roughness = mt.rough; m.clearcoat = mt.clear; m.clearcoatRoughness = 0.05;
    m.envMapIntensity = cfg.fx.env;
  });
  bloom.strength = cfg.fx.bloom * S.glowMul;
  key.intensity = cfg.fx.key;
  ptsMat.opacity = Math.min(1, cfg.fx.points * 2) * 0.95;
  streak.material.opacity = cfg.fx.streak * Math.min(1.4, S.glowMul);
  return cfg;
}

function animatePoints(time, cfg) {
  const P = PRESETS[S.preset];
  const n = Math.round(N_PTS * cfg.fx.points);
  ptsGeo.setDrawRange(0, n);
  const pos = ptsGeo.attributes.position.array;
  const bw = shapeInfo.w + 1.6, bh = shapeInfo.h + 1.2;
  for (let i = 0; i < n; i++) {
    const s = seeds[i]; let x = s.bx, y = s.by, z = s.bz;
    if (P.points === 'rise') { y = ((s.y + time * 0.08 * s.s) % 1) * bh - bh / 2 - shapeInfo.h * 0.3; x += Math.sin(time * 0.9 + s.p) * 0.15; }
    else if (P.points === 'float') { y += Math.sin(time * 0.6 * s.s + s.p) * 0.2; x += Math.cos(time * 0.5 * s.s + s.p) * 0.15; }
    else if (P.points === 'streak') { x = ((s.x + time * 0.35 * s.s) % 1) * bw - bw / 2; }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
  }
  ptsGeo.attributes.position.needsUpdate = true;
  const base = P.points === 'twinkle' ? 0.2 : P.points === 'rise' ? 0.1 : P.points === 'streak' ? 0.1 : 0.2;
  ptsMat.size = base * (P.points === 'twinkle' ? 0.8 + 0.4 * Math.sin(time * 3) : 1);
}

/* ---------------------------------------------------------------- UI wiring */
const $ = (id) => document.getElementById(id);
const bar = $('intensity'), barOut = $('intensityOut');
function setIntensity(v) { S.intensity = THREE.MathUtils.clamp(v, 0, 1); bar.value = Math.round(S.intensity * 100); barOut.textContent = Math.round(S.intensity * 100) + '%'; dirtyGeo = true; }
bar.addEventListener('input', () => { S.pulse = false; $('pulse').checked = false; setIntensity(bar.value / 100); });
$('text').addEventListener('input', (e) => { S.text = e.target.value; clearCache(); dirtyGeo = true; });
$('light').addEventListener('input', (e) => { S.light = +e.target.value; });
$('depth').addEventListener('input', (e) => { S.depthMul = +e.target.value; dirtyGeo = true; });
$('bevel').addEventListener('input', (e) => { S.bevelMul = +e.target.value; dirtyGeo = true; });
$('glow').addEventListener('input', (e) => { S.glowMul = +e.target.value; });
$('pulse').addEventListener('change', (e) => { S.pulse = e.target.checked; });
$('sway').addEventListener('change', (e) => { S.sway = e.target.checked; });
document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => setPreset(b.dataset.preset)));
const ptr = { x: 0, y: 0 };
addEventListener('pointermove', (e) => { ptr.x = (e.clientX / innerWidth - 0.5) * 2; ptr.y = (e.clientY / innerHeight - 0.5) * 2; });

function resize() {
  const w = canvasHost.clientWidth, h = canvasHost.clientHeight;
  renderer.setSize(w, h); composer.setSize(w, h);
  bloom.resolution.set(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix(); dirtyGeo = true; lastGeoKey = '';
}
addEventListener('resize', resize);

/* --------------------------------------------------------------------- loop */
const clock = new THREE.Clock();
let rotY = 0, rotX = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  timeU.value = time;
  if (S.pulse) { setIntensity(0.5 - 0.5 * Math.cos(time * 0.9)); }
  if (dirtyGeo) { rebuildGeometry(); dirtyGeo = false; }
  const cfg = applyMaterials(S.intensity);
  animatePoints(time, cfg);

  const swayY = S.sway ? Math.sin(time * 0.55) * 0.2 : 0;
  const swayX = S.sway ? Math.sin(time * 0.37 + 1) * 0.05 : 0;
  rotY += ((ptr.x * 0.28 + swayY) - rotY) * Math.min(1, dt * 4);
  rotX += ((ptr.y * 0.14 + swayX) - rotX) * Math.min(1, dt * 4);
  group.rotation.set(rotX, rotY, 0);

  const a = THREE.MathUtils.degToRad(S.light);
  scene.environmentRotation.y = a; scene.backgroundRotation && 0;
  key.position.set(Math.cos(a) * 5, 3.5, Math.sin(a) * 5 + 4);
  camera.lookAt(0, 0, 0);
  composer.render();
  requestAnimationFrame(frame);
}

resize();
setPreset('gold');
setIntensity(0);
frame();

window.demo = {
  setPreset, setIntensity, setText: (t) => { S.text = t; $('text').value = t; clearCache(); dirtyGeo = true; },
  setLight: (v) => { S.light = v; $('light').value = v; }, state: S,
  freeze: () => { S.sway = false; $('sway').checked = false; S.pulse = false; $('pulse').checked = false; },
};
