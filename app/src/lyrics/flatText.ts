// Draws the 2D look: flat colours, no lights, no tone mapping. Same shape as the 3D renderer, so the lyric layer can use either.
import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { quantizeIntensity } from './blend';
import { fitScale } from './fit';
import type { FlatStyle } from './flat';
import { flatLayers, flatShape, type FlatLayers } from './flatGeometry';
import { GeoCache } from './geoCache';
import { GLINT_HALF, GLINT_SLANT, glintCentre } from './glint';
import { DEFAULT_PLACE, faceExtent, placeShift, type Placement } from './place';
import type { TextRenderer } from './text3d';

const REFERENCE_VIEW_H = 4;
const MIN_CACHED = 16;

export function createFlatRenderer(opts: { width: number; height: number; font: Font; style: FlatStyle; premultipliedAlpha?: boolean }): TextRenderer<FlatStyle> {
  const { width, height } = opts;
  let font = opts.font;
  let style = opts.style;
  let fontVersion = 0;
  const canvas = new OffscreenCanvas(width, height);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: opts.premultipliedAlpha ?? true, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
  camera.position.set(0, 0, REFERENCE_VIEW_H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  camera.lookAt(0, 0, 0);
  const view = { w: REFERENCE_VIEW_H * camera.aspect, h: REFERENCE_VIEW_H };
  const group = new THREE.Group();
  scene.add(group);

  // Box, outline, face, painted in that order over each other with no depth test.
  const material = () => new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const boxMat = material(), outlineMat = material(), faceMat = material();
  const u = { uLight: { value: 0 }, uGloss: { value: 0 }, uGlintPos: { value: 0 }, uGlintAmt: { value: 0 }, uGlintColor: { value: new THREE.Color() } };
  faceMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 shineUv; varying vec2 vShine; varying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShine = shineUv; vP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vShine; varying vec3 vP; uniform float uLight; uniform float uGloss; uniform float uGlintPos; uniform float uGlintAmt; uniform vec3 uGlintColor;')
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= 1. - uLight * 0.7 * (1. - smoothstep(0., 1.1, vShine.y));
float d = vShine.y - (0.55 + 0.08 * vShine.x);
float above = smoothstep(-0.01, 0.01, d);
diffuseColor.rgb *= 1. - uGloss * 0.45 * (1. - above);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), uGloss * 0.7 * above * (1. - smoothstep(0., 0.45, d)));
float band = (vP.x - vP.y * ${GLINT_SLANT.toFixed(3)} - uGlintPos) / ${GLINT_HALF.toFixed(3)};
diffuseColor.rgb = mix(diffuseColor.rgb, uGlintColor, max(0., 1. - band * band) * uGlintAmt);`);
  };
  const meshes = [boxMat, outlineMat, faceMat].map((m, i) => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    mesh.renderOrder = i;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const placeholder = meshes[0].geometry;

  const dispose = (g: FlatLayers) => { g.face.dispose(); g.outline?.dispose(); g.box?.dispose(); };
  const cache = new GeoCache<FlatLayers>(MIN_CACHED, dispose);
  let lastKey = '';

  function geometryFor(rows: string[], intensity: number, align: Placement['col']): { key: string; geo: FlatLayers } {
    const q = quantizeIntensity(intensity);
    const shape = flatShape(style, q);
    const key = `${fontVersion}|${q}|${align}|${shape.grow}|${shape.outline}|${style.boxOn}|${rows.join('\n')}`;
    let geo = cache.get(key);
    if (!geo) {
      geo = flatLayers(font, rows, { ...shape, box: style.boxOn, align });
      cache.set(key, geo, [key, lastKey]); // the geometry on screen is never evicted
    }
    return { key, geo };
  }

  return {
    canvas,
    prebuild(rows, intensity, place = DEFAULT_PLACE) {
      if (rows.length) geometryFor(rows, intensity, place.col);
    },
    configure(f, next) {
      if (f !== font) { font = f; fontVersion++; }
      style = next;
    },
    drawLine(rows, intensity, t, transform, sway, glint, place = DEFAULT_PLACE) {
      if (!rows.length) { renderer.clear(); return; }
      const { key, geo } = geometryFor(rows, intensity, place.col);
      lastKey = key;
      [geo.box, geo.outline, geo.face].forEach((g, i) => {
        meshes[i].geometry = g ?? placeholder;
        meshes[i].visible = !!g;
      });
      boxMat.color.set(style.box);
      boxMat.opacity = style.boxOpacity / 100;
      outlineMat.color.set(style.outline);
      faceMat.color.set(style.text);
      u.uLight.value = style.light / 100;
      u.uGloss.value = style.gloss / 100;
      u.uGlintColor.value.set(style.glow);
      u.uGlintAmt.value = glint ? glint.strength : 0;
      u.uGlintPos.value = glint ? glintCentre(glint.pos, geo.size.w, geo.size.h) : 0;
      const wobble = Number.isFinite(sway) ? Math.min(1, Math.max(0, sway)) : 1;
      const fit = fitScale({ w: geo.size.w, h: geo.size.h, view }) * (place.size / 100);
      group.scale.setScalar(Math.max(1e-4, fit * transform.scale));
      group.position.set(transform.x * view.w, transform.y * view.h, transform.z * view.h);
      group.rotation.set(wobble * Math.sin(t * 0.37 + 1) * 0.05 + transform.rotX, wobble * Math.sin(t * 0.55) * 0.2 + transform.rotY, 0);
      const shift = placeShift(place, faceExtent(geo.size, fit, view));
      if (shift.x || shift.y) camera.setViewOffset(width, height, -shift.x * width, shift.y * height, width, height);
      renderer.render(scene, camera);
      camera.clearViewOffset();
    },
    drawExtras() {
      renderer.clear(); // the 2D look has no sparkles or streak
    },
    dispose() {
      cache.clear();
      placeholder.dispose();
      [boxMat, outlineMat, faceMat].forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
