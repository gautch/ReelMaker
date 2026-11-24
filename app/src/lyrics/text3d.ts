import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { blendPreset, quantizeIntensity, type Preset } from './blend';
import { textLayers } from './geometry';

export interface TextRenderer {
  canvas: OffscreenCanvas;
  draw(text: string, intensity: number, t: number): void;
  // Spike-only switches for chasing rendering bugs.
  debug: { layer: number; wireframe: boolean; noBloom: boolean; finish: boolean };
  dispose(): void;
}

interface Uniforms {
  uTop: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uBot: { value: THREE.Color };
  uYmin: { value: number };
  uYmax: { value: number };
}

type GradientMaterial = THREE.MeshPhysicalMaterial & { userData: { u: Uniforms } };

// Physical material with a vertical three-stop colour gradient painted over the base colour.
function makeMaterial(): GradientMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.3 }) as GradientMaterial;
  const u: Uniforms = {
    uTop: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uBot: { value: new THREE.Color() },
    uYmin: { value: -0.5 },
    uYmax: { value: 0.5 },
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP;\nuniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; uniform float uYmin; uniform float uYmax;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat gs = clamp((vP.y - uYmin) / (uYmax - uYmin), 0., 1.);\ndiffuseColor.rgb = gs < 0.5 ? mix(uBot, uMid, gs * 2.0) : mix(uMid, uTop, (gs - 0.5) * 2.0);',
      );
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

const MAX_CACHED_STEPS = 120;

export function createTextRenderer(opts: { width: number; height: number; font: Font; preset: Preset; premultipliedAlpha?: boolean; clear?: string }): TextRenderer {
  const { width, height, font, preset } = opts;
  const canvas = new OffscreenCanvas(width, height);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: opts.premultipliedAlpha ?? true, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  if (opts.clear) renderer.setClearColor(opts.clear, 1); // spike reference render on a flat background
  else renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  scene.environment = makeEnv(renderer);
  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
  const key = new THREE.DirectionalLight(0xffffff, 2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xaab8ff, 1.2);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  const group = new THREE.Group();
  scene.add(group);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(width, height);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.3, 0.55, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const materials = preset.simple.layers.map(makeMaterial);
  const meshes: THREE.Mesh[] = [];
  const geoCache = new Map<string, THREE.BufferGeometry[]>();
  let lastKey = '';
  let shape = { cx: 0, cy: 0, w: 4, h: 1 };

  function measure(text: string) {
    const g = new THREE.ShapeGeometry(font.generateShapes(text, 1));
    g.computeBoundingBox();
    const b = g.boundingBox!;
    if (!isFinite(b.min.x)) { g.dispose(); return { cx: 0, cy: 0, w: 0, h: 0 }; } // blank text
    g.dispose();
    return { cx: (b.min.x + b.max.x) / 2, cy: (b.min.y + b.max.y) / 2, w: b.max.x - b.min.x, h: b.max.y - b.min.y };
  }

  function rebuild(text: string, q: number) {
    shape = measure(text);
    const cacheKey = `${text}|${q}`;
    if (cacheKey !== lastKey) {
      lastKey = cacheKey;
      let geos = geoCache.get(cacheKey);
      if (!geos) {
        geos = textLayers(font, text, blendPreset(preset, q).layers).map((g) => g.translate(-shape.cx, -shape.cy, 0));
        geoCache.set(cacheKey, geos);
        if (geoCache.size > MAX_CACHED_STEPS) {
          const oldest = geoCache.keys().next().value as string;
          geoCache.get(oldest)!.forEach((g) => g.dispose());
          geoCache.delete(oldest);
        }
      }
      meshes.forEach((m) => group.remove(m));
      meshes.length = 0;
      geos.forEach((g, i) => {
        const m = new THREE.Mesh(g, materials[i]);
        group.add(m);
        meshes.push(m);
      });
    }
    // Frame the line: fit width and height with padding.
    const w = shape.w + 0.55;
    const h = shape.h + 0.55;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    camera.position.set(0, 0, Math.max(h / 2 / tanHalf, w / 2 / (tanHalf * camera.aspect)) * 1.3 + 0.5);
  }

  return {
    canvas,
    debug: { layer: -1, wireframe: false, noBloom: false, finish: false },
    draw(text, intensity, t) {
      rebuild(text.trim() || ' ', quantizeIntensity(intensity));
      const cfg = blendPreset(preset, intensity);
      const hh = shape.h / 2 + 0.1;
      cfg.layers.forEach((l, i) => {
        const m = materials[i];
        const u = m.userData.u;
        u.uTop.value.set(l.mat.color);
        u.uBot.value.set(l.mat.colorB);
        if (l.mat.mid) u.uMid.value.set(l.mat.mid);
        else u.uMid.value.copy(u.uTop.value).lerp(u.uBot.value, 0.5);
        u.uYmin.value = -hh;
        u.uYmax.value = hh;
        m.metalness = l.mat.metal;
        m.roughness = l.mat.rough;
        m.clearcoat = l.mat.clear;
        m.clearcoatRoughness = 0.05;
        m.envMapIntensity = cfg.fx.env;
      });
      bloom.strength = cfg.fx.bloom;
      key.intensity = cfg.fx.key;
      // Sway is a pure function of t so the same frame always renders the same.
      group.rotation.set(Math.sin(t * 0.37 + 1) * 0.05, Math.sin(t * 0.55) * 0.2, 0);
      const a = THREE.MathUtils.degToRad(35);
      scene.environmentRotation.y = a;
      key.position.set(Math.cos(a) * 5, 3.5, Math.sin(a) * 5 + 4);
      camera.lookAt(0, 0, 0);
      meshes.forEach((m, i) => {
        m.visible = this.debug.layer < 0 || this.debug.layer === i;
        materials[i].wireframe = this.debug.wireframe;
      });
      if (cfg.fx.bloom > 0 && !this.debug.noBloom) composer.render();
      else renderer.render(scene, camera);
      if (this.debug.finish) renderer.getContext().finish(); // timing only: wait for the GPU
    },
    dispose() {
      geoCache.forEach((arr) => arr.forEach((g) => g.dispose()));
      geoCache.clear();
      materials.forEach((m) => m.dispose());
      (scene.environment as THREE.Texture).dispose();
      bloom.dispose(); // EffectComposer.dispose() does not dispose its passes
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // dispose() alone leaves the WebGL context alive
    },
  };
}
