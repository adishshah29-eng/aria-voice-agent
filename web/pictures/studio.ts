// The photo studio for the Aura still life. It films the camera's journey ahead of time: every
// frame averages many slightly different pictures, which gives soft shadows and lens blur like
// a real photograph. Visitors only download the frames, so their computers never draw any 3D.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { clamp, ease, LAST, mix, PLACES, viewAt } from '../src/home/journey.ts';
import { createProducts } from './products.ts';
import { createBlock, createContact, createDrops, createGlow, createJaali, createReflections, createRoom } from './room.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (hex: string) => new THREE.Color(hex);

// The day. sun: where the light comes from. patch: where the window's light lands, from the
// product. fill: soft light from the rest of the room (a lamp on the right at night).
interface Hour {
  sun: THREE.Vector3;
  color: THREE.Color;
  power: number;
  patch: [number, number];
  fill: THREE.Color;
  soft: number;
  from: THREE.Vector3;
  mirror: number;
  lamp?: number;
}
const HOURS: Hour[] = [
  { sun: V(-6.4, 3.1, 6.6), color: C('#ffb27c'), power: 7.2, patch: [0.5, 2.1], fill: C('#f0ddcb'), soft: 2.1, from: V(-3, 5, 6), mirror: 0.42 },
  { sun: V(-5.6, 4.6, 6.6), color: C('#ffdcb4'), power: 6.6, patch: [0.3, 1.9], fill: C('#f4e9dd'), soft: 2.3, from: V(-3, 9, 6), mirror: 0.5 },
  { sun: V(-5.2, 5.0, 5.2), color: C('#ffe4c4'), power: 7, patch: [0.35, 1.9], fill: C('#f4e9dd'), soft: 2.3, from: V(-3, 9, 6), mirror: 0.55 },
  { sun: V(-2.4, 8.4, 6.2), color: C('#fff8ec'), power: 8, patch: [0.2, 1.7], fill: C('#f1ede5'), soft: 2.5, from: V(-2, 8, 6), mirror: 0.62 },
  { sun: V(3.7, 2.7, 7), color: C('#ff9a50'), power: 7.6, patch: [1.25, 2.1], fill: C('#eccfbd'), soft: 2.35, from: V(3, 11, 6), mirror: 0.4 },
  { sun: V(-5.4, 5.4, 6.2), color: C('#8fb0ea'), power: 1.45, patch: [0.3, 2.0], fill: C('#a9a6b4'), soft: 0.2, lamp: 1, from: V(5, 3.6, 4.2), mirror: 0.2 },
  { sun: V(-5.4, 5.0, 6.6), color: C('#8fb0ea'), power: 1.8, patch: [0.4, 2.1], fill: C('#a9a6b4'), soft: 0.2, lamp: 1, from: V(5, 3.8, 4.6), mirror: 0.2 },
];
const CALL: Hour = { mirror: 0.4, sun: V(-6.2, 3.8, 6.2), color: C('#ffc28a'), power: 6.6, patch: [0.4, 2.3], fill: C('#e6d8c8'), soft: 1.9, from: V(-3, 5, 6) };

// Evenly spread "random" numbers, so a few dozen frames cover every direction.
const halton = (i: number, base: number) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };
const disc = (i: number, a: number, b: number): [number, number] => { const r = Math.sqrt(halton(i, a)); const t = halton(i, b) * Math.PI * 2; return [r * Math.cos(t), r * Math.sin(t)]; };

// The call screen's sunlight is taken brighter than usual, so Aria's loudest words have room to glow.
const TALK_BOOST = 1.3;

export interface Shot {
  p: number; // Where on the journey.
  width: number;
  height: number;
  samples: number; // How many pictures to average.
  zoom?: number; // Moves closer, for the small pictures in the shop.
  centred?: boolean;
  talk?: 'shade' | 'sun' | 'drift'; // The call screen: out of focus, with or without window light.
}

export async function openStudio(canvas: HTMLCanvasElement) {
  await Promise.all(["500 40px 'Bodoni Moda Variable'", "500 20px 'Figtree Variable'"].map((f) => document.fonts.load(f, 'Aura')));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.transmissionResolutionScale = 0.75;

  const scene = new THREE.Scene();
  const background = C('#1a1916');
  scene.background = background;
  scene.environment = createReflections(renderer);
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 90);
  const { rock } = createRoom(scene);
  const make = createProducts();

  // --- What stands at each stop -------------------------------------------------------
  const stop = (index: number, ...things: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...things); g.position.x = PLACES[index]!; scene.add(g); return g; };
  const put = (thing: THREE.Object3D, x: number, z: number, turn = 0, y = 0) => { thing.position.set(x, y, z); thing.rotation.y = turn; return thing; };
  const plinth = createBlock(3.1, 0.42, 2, rock);
  const glows: ReturnType<typeof createGlow>[] = [];
  const glow = (color: string, length: number, x: number, z: number, strength: number, y = 0) => { const g = createGlow(color, length); g.position.set(x, y + 0.006, z); g.userData.strength = strength; glows.push(g); return g; };
  const base = (radius: number, x: number, z: number, y = 0) => { const c = createContact(radius); c.position.set(x, y + 0.004, z); return c; };
  const step = createBlock(1.9, 0.4, 1.3, rock);
  const group = stop(0,
    put(make.wash(), -2.6, -0.4, 0.16), put(step, 0.12, -1.2, 0, 0.2), put(make.sunscreen(), 0.12, -1.2, 0, 0.4), put(make.toner(), 2.82, -0.45, -0.14),
    put(make.serum(), -1.12, 0.6, 0.08), put(make.night(), 1.18, 0.75, -0.06),
    base(0.76, -2.6, -0.4), base(0.58, 2.82, -0.45), base(0.69, -1.12, 0.6), base(1.06, 1.18, 0.75),
    glow('#c4590f', 2.1, -1.12, 0.6, 0.34), glow('#d98a80', 2.4, 2.82, -0.45, 0.3));
  const stops = [group,
      stop(1, put(make.wash(), 0, 0, 0.12), base(0.76, 0, 0), createDrops()),
      stop(2, put(make.serum(), 0, 0, 0.1), base(0.69, 0, 0), glow('#c4590f', 2.6, 0, 0, 0.8)),
      stop(3, put(make.sunscreen(), 0, 0, 0.12), base(0.55, 0, 0)),
      stop(4, put(plinth, 0, -0.1, 0, 0.21), put(make.toner(), 0, 0, 0.02, 0.42), base(0.58, 0, 0, 0.42), glow('#e08b80', 2.6, 0, 0, 0.32, 0.42)),
      stop(5, put(make.night({ open: true }), -0.75, 0, 0.1), base(1.06, -0.75, 0), base(1.05, 1.24, 0.3))];
  const glassParts: THREE.Mesh[] = [];
  const metals = new Set<THREE.MeshPhysicalMaterial>(); // Bare metal is only as bright as what it reflects, so it keeps more of the window.
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.userData.glass) glassParts.push(o);
    if (o.material.metalness === 1) { o.material.envMap = scene.environment; metals.add(o.material); }
  });

  // --- Light ----------------------------------------------------------------------------
  const sun = new THREE.DirectionalLight('#fff', 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 1280);
  sun.shadow.radius = 2.2;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight('#fff', 1);
  fill.castShadow = true;
  fill.shadow.mapSize.set(1024, 768);
  fill.shadow.radius = 7;
  fill.shadow.bias = -0.001;
  fill.shadow.normalBias = 0.03;
  // This camera stops short of the jaali, so only the sun is shaped by it.
  Object.assign(fill.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 0.5, far: 20 });
  // The bedside lamp. It is close by, so its light falls off across the wall.
  const lamp = new THREE.PointLight('#ffb877', 0, 0, 1.6);
  const jaali = createJaali();
  scene.add(lamp, sun, sun.target, fill, fill.target, jaali);

  // --- Averaging ----------------------------------------------------------------------------
  const target = (options: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...options });
  const frame = target({ depthBuffer: true, samples: 4 });
  let front = target();
  let back = target();
  const averageMaterial = new THREE.ShaderMaterial({
    uniforms: { fresh: { value: frame.texture }, old: { value: null }, share: { value: 1 } },
    vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D fresh, old; uniform float share; varying vec2 at; void main(){ gl_FragColor = mix(texture2D(old, at), min(texture2D(fresh, at), vec4(24.)), share); }',
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const average = new FullScreenQuad(averageMaterial);
  // The last step is the "camera": tone, darker corners and a trace of film grain.
  const developed = { room: { value: front.texture }, size: { value: new THREE.Vector2() } };
  const develop = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: developed,
    vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D room; uniform vec2 size; varying vec2 at;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 c = texture2D(room, at).rgb;
        vec2 d = (at - .5) * vec2(min(1., size.x / size.y), min(1., size.y / size.x) * 1.15);
        c *= 1. - .3 * smoothstep(.1, .62, dot(d, d) * 1.7);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        float grey = dot(gl_FragColor.rgb, vec3(.3, .59, .11));
        gl_FragColor.rgb = mix(vec3(grey), gl_FragColor.rgb, .94);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (grain(gl_FragCoord.xy) - .5) * .006;
      }`,
    depthTest: false, depthWrite: false,
  }));
  const eye = V(0, 0, 0), look = V(0, 0, 0);

  // --- The hour ---------------------------------------------------------------------------------
  const now = { sun: V(0, 0, 0), from: V(0, 0, 0), color: C('#fff'), fill: C('#fff'), power: 0, soft: 0, mirror: 0, lamp: 0, patch: [0, 0] as [number, number], stop: 0 };
  function setHour(p: number, call: boolean) {
    const i = Math.min(LAST, Math.floor(p));
    const a = call ? CALL : HOURS[i]!, b = call ? CALL : HOURS[Math.min(LAST, i + 1)]!;
    const t = ease(p - i);
    now.sun.copy(a.sun).normalize().lerp(b.sun.clone().normalize(), t).normalize();
    now.from.copy(a.from).normalize().lerp(b.from.clone().normalize(), t).normalize();
    now.color.copy(a.color).lerp(b.color, t);
    now.fill.copy(a.fill).lerp(b.fill, t);
    for (const k of ['soft', 'mirror', 'lamp'] as const) now[k] = mix(a[k] ?? 0, b[k] ?? 0, t);
    now.patch = [mix(a.patch[0], b.patch[0], t), mix(a.patch[1], b.patch[1], t)];
    now.stop = Math.min(LAST, Math.round(p));
    // Each stop has its own window. Between two windows the wall falls into shade.
    now.power = mix(a.power, b.power, t) * (1 - ease(1 - Math.abs(p - i - 0.5) / 0.36));
    scene.environmentIntensity = now.mirror;
    metals.forEach((m) => { m.envMapIntensity = 0.3 + now.mirror * 0.75; });
    group.position.x = PLACES[p > 3 ? LAST : 0]!;
    stops.forEach((g) => { g.visible = Math.abs(g.position.x - look.x) < 12; });
    for (const g of glows) {
      g.rotation.z = Math.atan2(now.sun.x, now.sun.z) + Math.PI;
      g.material.opacity = g.userData.strength * clamp(now.power / 7);
    }
  }
  const across = V(0, 0, 0), upward = V(0, 0, 0), dir = V(0, 0, 0);
  function light(sample: number, slide: number, portrait: boolean) {
    const centre = V(PLACES[now.stop]! + now.patch[0] + slide, now.patch[1], -1.2);
    across.crossVectors(V(0, 1, 0), now.sun).normalize();
    upward.crossVectors(now.sun, across);
    const [sx, sy] = sample ? disc(sample, 2, 3) : [0, 0];
    dir.copy(now.sun).addScaledVector(across, sx * 0.005).addScaledVector(upward, sy * 0.005);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(dir, 20);
    sun.color.copy(now.color);
    sun.intensity = now.power;
    jaali.position.copy(centre).addScaledVector(now.sun, 13);
    jaali.lookAt(sun.position);
    // Soft room light: a new direction each frame, gathered around its main source.
    dir.copy(now.from);
    if (sample) {
      const [a, b] = disc(sample, 5, 7);
      dir.set(now.from.x * 0.9 + a * 1.05, Math.max(0.06, now.from.y * 0.75 + b * 0.8), Math.max(0.12, now.from.z * 0.8 + halton(sample, 11) * 0.5)).normalize();
    }
    fill.target.position.set(look.x + (portrait ? 0 : 0.2), 1.6, 0);
    fill.position.copy(fill.target.position).addScaledVector(dir, 9);
    fill.color.copy(now.fill);
    fill.intensity = now.soft * 2.1;
    lamp.position.set(look.x + 5.2, 4.2, 3.2);
    lamp.intensity = now.lamp * 31;
    // Glass blocks only part of the light, so it casts a shadow in every second frame.
    for (const part of glassParts) part.castShadow = sample > 0 && sample % 2 === 0;
  }


  function resize(width: number, height: number) {
    if (canvas.width === width && canvas.height === height) return;
    renderer.setSize(width, height, false);
    for (const t of [frame, front, back]) t.setSize(width, height);
    developed.size.value.set(width, height);
    camera.aspect = width / height;
    // The sun's shadow must cover all that is in view: wide on a desktop, tall on a phone.
    const tall = width < height;
    Object.assign(sun.shadow.camera, tall ? { left: -7, right: 7, top: 8, bottom: -24, near: 1, far: 44 } : { left: -13, right: 13, top: 8, bottom: -14, near: 1, far: 40 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(tall ? 1024 : 2048, tall ? 2048 : 1760);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }

  async function take({ p, width, height, samples, zoom = 1, centred = false, talk }: Shot) {
    resize(width, height);
    const portrait = width < height;
    const view = viewAt(p, portrait ? 'portrait' : 'landscape');
    view.distance /= zoom;
    if (centred) view.shiftX = view.shiftY = 0;
    look.set(view.x, view.y, talk ? 3.4 : 0.55); // Focus on the labels. On a call, focus in front of everything.
    eye.set(view.x, view.y + view.distance * view.rise, view.distance);
    setHour(p, talk !== undefined);
    if (talk) now.power *= talk === 'shade' ? 0 : TALK_BOOST;
    for (const g of glows) if (talk === 'shade') g.material.opacity = 0;

    const lens = (talk ? 0.3 : portrait ? 0.12 : 0.105) * (view.distance / 11);
    for (let sample = 1; sample <= samples; sample++) {
      light(sample, talk === 'drift' ? 0.55 : 0, portrait);
      const [lensX, lensY] = disc(sample, 3, 5);
      camera.position.set(eye.x + lensX * lens, eye.y + lensY * lens, eye.z);
      camera.lookAt(look);
      camera.updateProjectionMatrix();
      const m = camera.projectionMatrix.elements; // Slides the picture, like a shift lens, so verticals stay straight.
      m[8]! += view.shiftX * 2 + ((halton(sample, 2) - 0.5) * 2) / width;
      m[9]! += -view.shiftY * 2 + ((halton(sample, 3) - 0.5) * 2) / height;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.setRenderTarget(frame);
      renderer.render(scene, camera);
      averageMaterial.uniforms.old!.value = front.texture;
      averageMaterial.uniforms.share!.value = 1 / sample;
      renderer.setRenderTarget(back);
      average.render(renderer);
      [front, back] = [back, front];
    }
    developed.room.value = front.texture;
    renderer.setRenderTarget(null);
    develop.render(renderer);
  }

  return { take };
}
