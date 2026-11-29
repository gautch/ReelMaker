// Draws the 2D look: flat colours, no lights, no tone mapping. Same shape as the 3D renderer, so the lyric layer can use either.
import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { quantizeIntensity } from './blend';
import { fitScale } from './fit';
import { wearAt, type FlatStyle } from './flat';
import { flatLayers, flatShape, type FlatLayers } from './flatGeometry';
import { GeoCache } from './geoCache';
import { GLINT_HALF, GLINT_SLANT, glintCentre } from './glint';
import { DEFAULT_PLACE, faceExtent, placeShift, type Placement } from './place';
import type { TextRenderer } from './text3d';

const REFERENCE_VIEW_H = 4;
const MIN_CACHED = 16;

const NOISE = `
float wh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wc(vec2 i){ return wh(mod(i, 289.)); } // large cell numbers would use up the float's precision
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(wc(i), wc(i + vec2(1, 0)), f.x), mix(wc(i + vec2(0, 1)), wc(i + vec2(1, 1)), f.x), f.y); }`;
// How much ink is left at a place on the letters: patches where it took badly, specks and fine scratches where it is gone.
const WEAR = `
if (uWear > 0.) {
  vec2 q = vP.xy + vec2(wh(vec2(uSeed, 1.)), wh(vec2(uSeed, 2.))) * 40.;
  vec2 held = vP.xy + vec2(wh(vec2(uStill, 3.)), wh(vec2(uStill, 4.))) * 40.; // the big patches do not flicker
  float patchy = wn(held * 3.) * 0.65 + wn(held * 9.) * 0.35;
  float speck = wn(q * 34.) * 0.7 + wn(q * 80.) * 0.3;
  float scratch = wn(vec2(q.x * 2.5, q.y * 38.)) * 0.75 + wn(q * 21.) * 0.25;
  float ink = 1. - uWear * 0.65 * smoothstep(0.52, 0.78, patchy);
  ink *= smoothstep(-0.03, 0.03, 0.80 - uWear * 0.2 + (1. - uWear) * 0.2 - speck);
  ink *= 1. - uWear * smoothstep(0.76, 0.84, scratch);
  diffuseColor.a *= ink;
}`;
// Spray that got past the stencil: the letters' silhouette sampled at jittered points, which gives the grain of paint.
const SPRAY = `
uniform sampler2D uMask; uniform vec2 uSize; uniform float uRadius; uniform float uAmount; uniform float uSeed; uniform float uStill; uniform vec3 uColor;
${NOISE}
void main() {
  vec2 px = gl_FragCoord.xy;
  float turn = wh(px * 0.013 + uSeed) * 6.2832, far = wh(px * 0.031 + uSeed + 7.), sum = 0.;
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.39996 + turn, r = sqrt((float(i) + far) / 24.) * uRadius;
    sum += texture2D(uMask, (px + vec2(cos(a), sin(a)) * r) / uSize).r;
  }
  float blot = 0.45 + 1.1 * wn(px / uRadius * 0.9 + uStill * 3.);
  float alpha = clamp(sum / 24. * 1.5 * blot, 0., 1.) * uAmount * (0.7 + 0.6 * wh(floor(px / 2.) + uSeed));
  gl_FragColor = vec4(uColor, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
}`;

export function createFlatRenderer(opts: { width: number; height: number; font: Font; style: FlatStyle; premultipliedAlpha?: boolean }): TextRenderer<FlatStyle> {
  const { width, height } = opts;
  let font = opts.font;
  let style = opts.style;
  let fontVersion = 0;
  const canvas = new OffscreenCanvas(width, height);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: opts.premultipliedAlpha ?? true, antialias: true, preserveDrawingBuffer: false, stencil: true });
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
  const worn = { uWear: { value: 0 }, uSeed: { value: 0 }, uStill: { value: 0 } };
  // Worn ink is translucent, and the letter pieces overlap: the stencil buffer lets each layer paint a pixel only once.
  [outlineMat, faceMat].forEach((m, i) => { m.stencilRef = i + 1; m.stencilFunc = THREE.NotEqualStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; });
  outlineMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, worn);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform float uWear; uniform float uSeed; uniform float uStill;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${WEAR}`);
  };
  faceMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, worn);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 shineUv; varying vec2 vShine; varying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShine = shineUv; vP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vShine; varying vec3 vP; uniform float uLight; uniform float uGloss; uniform float uGlintPos; uniform float uGlintAmt; uniform vec3 uGlintColor; uniform float uWear; uniform float uSeed; uniform float uStill;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= 1. - uLight * 0.7 * (1. - smoothstep(0., 1.1, vShine.y));
float d = vShine.y - (0.55 + 0.08 * vShine.x);
float above = smoothstep(-0.01, 0.01, d);
diffuseColor.rgb *= 1. - uGloss * 0.45 * (1. - above);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), uGloss * 0.7 * above * (1. - smoothstep(0., 0.45, d)));
float band = (vP.x - vP.y * ${GLINT_SLANT.toFixed(3)} - uGlintPos) / ${GLINT_HALF.toFixed(3)};
diffuseColor.rgb = mix(diffuseColor.rgb, uGlintColor, max(0., 1. - band * band) * uGlintAmt);${WEAR}`);
  };
  const meshes = [boxMat, outlineMat, faceMat].map((m, i) => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    mesh.renderOrder = i;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const placeholder = meshes[0].geometry;

  // The overspray is drawn first, from a half-size picture of the letters' silhouette.
  const mask = new THREE.WebGLRenderTarget(Math.ceil(width / 2), Math.ceil(height / 2));
  const maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false });
  const sprayMat = new THREE.ShaderMaterial({
    uniforms: { uMask: { value: mask.texture }, uSize: { value: new THREE.Vector2(width, height) }, uRadius: { value: 1 }, uAmount: { value: 0 }, uSeed: worn.uSeed, uStill: worn.uStill, uColor: { value: new THREE.Color() } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: SPRAY, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.PlaneGeometry(2, 2);
  const sprayScene = new THREE.Scene();
  const sprayQuad = new THREE.Mesh(quad, sprayMat);
  sprayQuad.frustumCulled = false;
  sprayScene.add(sprayQuad);

  /** Draws the silhouette into the mask, then the spray onto the cleared canvas. The text must then be drawn without clearing. */
  function spray(amount: number, radius: number) {
    const [box, outline, face] = meshes;
    const shown = meshes.map((m) => m.visible);
    box.visible = outline.visible = false;
    face.material = maskMat;
    renderer.setRenderTarget(mask);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    face.material = faceMat;
    meshes.forEach((m, i) => { m.visible = shown[i]; });
    sprayMat.uniforms.uAmount.value = amount;
    sprayMat.uniforms.uRadius.value = Math.max(1, radius);
    renderer.render(sprayScene, camera);
  }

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
      const ink = wearAt(style, intensity, t, rows.join(' '));
      worn.uWear.value = ink.wear;
      worn.uSeed.value = ink.seed;
      worn.uStill.value = ink.still;
      outlineMat.stencilWrite = faceMat.stencilWrite = ink.wear > 0;
      if (ink.spray > 0) {
        sprayMat.uniforms.uColor.value.set(style.text);
        spray(ink.spray * 0.7, 0.26 * fit * transform.scale * (height / view.h));
        renderer.autoClear = false;
        renderer.clearStencil();
      }
      renderer.render(scene, camera);
      renderer.autoClear = true;
      camera.clearViewOffset();
    },
    drawExtras() {
      renderer.clear(); // the 2D look has no sparkles or streak
    },
    dispose() {
      cache.clear();
      placeholder.dispose();
      [boxMat, outlineMat, faceMat, maskMat, sprayMat].forEach((m) => m.dispose());
      quad.dispose();
      mask.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
