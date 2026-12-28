// The five Aura products. One unit is about 4 cm; each stands on y = 0 and faces +z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { brushed, label, smudges } from './textures.ts';

type Outline = [radius: number, height: number, rounding?: number][];
type MaterialOptions = THREE.MeshPhysicalMaterialParameters;

const v2 = (x: number, y: number) => new THREE.Vector2(x, y);

// Spins an outline of [radius, height, corner rounding] into a solid, like a potter's wheel.
export function turned(points: Outline, material: THREE.Material, segments = 128) {
  const line: THREE.Vector2[] = [];
  points.forEach(([x, y, round = 0], i) => {
    const here = v2(x, y);
    const before = points[i - 1];
    const after = points[i + 1];
    if (!round || !before || !after) {
      line.push(here);
      return;
    }
    const a = v2(before[0], before[1]).sub(here);
    const b = v2(after[0], after[1]).sub(here);
    const r = Math.min(round, a.length() / 2, b.length() / 2);
    const from = here.clone().add(a.setLength(r));
    const to = here.clone().add(b.setLength(r));
    line.push(...new THREE.QuadraticBezierCurve(from, here, to).getPoints(9));
  });
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(line, segments), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// Presses vertical ribs into a turned part, as on a bottle cap.
function ribbed(mesh: THREE.Mesh, count: number, depth: number, from: number, to: number) {
  const p = mesh.geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (y < from || y > to || r < 0.2) continue;
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const k = 1 - (depth / r) * (0.5 + 0.5 * Math.cos(a * count));
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  mesh.geometry.computeVertexNormals();
  return mesh;
}

function wrapped(radius: number, y: number, width: number, height: number, name: string, detail?: string) {
  const angle = width / radius;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 48, 1, true, -angle / 2, angle),
    new THREE.MeshStandardMaterial({ map: label(width, height, name, detail), roughness: 0.82, transparent: true }));
  mesh.renderOrder = 1; // Drawn after the glass, so the glass does not show a second, bent copy of it.
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

export function createProducts() {
  const lines = brushed();
  const smudge = smudges();
  const metal = (color: string, options: MaterialOptions = {}) => new THREE.MeshPhysicalMaterial({
    color, metalness: 1, roughness: 0.42, bumpMap: lines, bumpScale: 0.1, roughnessMap: smudge, ...options });
  const plastic = (color: string, options: MaterialOptions = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, roughnessMap: smudge, ...options });
  // Glass this smooth would show every averaged light as its own white dot, so it reflects
  // only the room and its window, not the lights themselves.
  const noDots = 'reflectedLight.directSpecular *= 0.;';
  const glass = (options: MaterialOptions) => {
    const material = new THREE.MeshPhysicalMaterial({
      color: '#fff', roughness: 0.02, transmission: 1, ior: 1.47, thickness: 0.5, specularIntensity: 1, ...options });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${noDots}`);
    };
    return material;
  };
  // Clear glass around a liquid: see-through in the middle, denser where the wall is seen edge-on.
  const shell = () => {
    const material = new THREE.MeshPhysicalMaterial({ color: '#79827d', roughness: 0.03, transparent: true, depthWrite: false });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${noDots}`)
        .replace('#include <opaque_fragment>', `
          float edge = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.);
          diffuseColor.a = clamp(.05 + edge * .8 + dot(totalSpecular, vec3(.33)), 0., 1.);
          #include <opaque_fragment>`);
    };
    return material;
  };
  const see = (mesh: THREE.Mesh) => { mesh.userData.glass = true; mesh.receiveShadow = false; return mesh; }; // Glass is treated differently for shadows.
  const pack = (...parts: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...parts); return g; };

  function wash() {
    const pump = plastic('#e9e7e0', { roughness: 0.5 });
    const head = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.17, 0.5, 5, 0.075), pump);
    head.position.set(0, 3.27, 0.02);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.5, 24), pump);
    spout.rotation.x = Math.PI / 2 + 0.16;
    spout.position.set(0, 3.25, 0.45);
    head.castShadow = spout.castShadow = true;
    const top = pack(head, spout);
    top.rotation.y = -1.15; // The nozzle points to the side, so its shape can be read.
    return pack(
      turned([[0, 0.03], [0.66, 0.03], [0.68, 0], [0.76, 0, 0.09], [0.76, 2.12, 0.3], [0.36, 2.36, 0.12], [0.33, 2.46], [0, 2.46]],
        plastic('#99a18f', { roughness: 0.62, sheen: 0.3, sheenRoughness: 0.6, sheenColor: '#dfe5d6' })),
      ribbed(turned([[0, 2.45], [0.36, 2.45, 0.015], [0.36, 2.78, 0.03], [0.17, 2.8, 0.03], [0.15, 2.92, 0.02], [0.085, 2.92], [0.085, 3.22], [0, 3.22]], pump, 240), 48, 0.02, 2.44, 2.79),
      top, wrapped(0.766, 1.12, 1.02, 1.2, 'Green Tea\nFace Wash'));
  }

  function serum() {
    const rubber = new THREE.MeshStandardMaterial({ color: '#191a19', roughness: 0.72, roughnessMap: smudge });
    const amber = glass({ color: '#ffe3b8', attenuationColor: new THREE.Color('#cf8f48'), attenuationDistance: 0.85, thickness: 0.7 });
    return pack(
      see(turned([[0, 0.06], [0.5, 0.05, 0.1], [0.6, 0, 0.03], [0.69, 0, 0.1], [0.69, 1.78, 0.34], [0.29, 1.98, 0.08], [0.29, 2.14], [0.22, 2.14], [0.22, 1.95, 0.1], [0.61, 1.7, 0.28], [0.61, 0.22, 0.13], [0, 0.17]], amber)),
      ribbed(turned([[0.2, 2.03], [0.35, 2.03, 0.015], [0.35, 2.42, 0.05], [0.2, 2.46]], rubber, 320), 40, 0.034, 2.02, 2.41),
      turned([[0.17, 2.44], [0.2, 2.46, 0.02], [0.185, 2.62, 0.05], [0.2, 2.92, 0.17], [0.1, 3.1, 0.1], [0, 3.11]], rubber),
      turned([[0.055, 2.3], [0.055, 0.62, 0.05], [0.022, 0.42], [0, 0.42]], new THREE.MeshStandardMaterial({ color: '#7a4a20', roughness: 0.25 }), 24),
      wrapped(0.697, 0.86, 0.96, 1.0, 'Vitamin C Serum', '30 ml'));
  }

  function toner() {
    const steel = metal('#c9c8c4', { roughness: 0.36 });
    return pack(
      see(turned([[0, 0.13], [0.535, 0.13, 0.1], [0.535, 2.04, 0.16], [0.45, 2.24, 0.02], [0, 2.24]],
        glass({ color: '#fff1ee', attenuationColor: new THREE.Color('#f6cdc6'), attenuationDistance: 1.45, thickness: 1.1, ior: 1.36 }))),
      see(turned([[0, 0.05], [0.42, 0.04, 0.1], [0.5, 0, 0.03], [0.58, 0, 0.09], [0.58, 2.36, 0.34], [0.23, 2.6, 0.08], [0.23, 2.74]], shell())),
      turned([[0, 2.62], [0.29, 2.62, 0.02], [0.29, 3.2, 0.035], [0, 3.21]], steel),
      wrapped(0.586, 1.1, 0.96, 1.2, 'Rose Toner'));
  }

  // The tube's skin: round at the cap, pressed flat at the crimp, dented by handling.
  function tubePoint(u: number, v: number, lift = 0): [number, number, number] {
    const flat = v ** 1.25;
    const angle = u * Math.PI * 2;
    const shoulder = Math.min(1, 0.8 + v * 5);
    const crease = v ** 10 * 0.014 * (Math.sin(angle * 7 + v * 9) + 0.6 * Math.sin(angle * 13 - v * 21));
    const dent = -0.022 * Math.exp(-((u - 0.11) ** 2 / 0.004 + (v - 0.84) ** 2 / 0.006)) - 0.014 * Math.exp(-((u + 0.13) ** 2 / 0.003 + (v - 0.86) ** 2 / 0.003));
    const wide = (0.66 + 0.15 * flat) * shoulder + lift;
    const deep = (0.66 * (1 - flat) + 0.02) * shoulder + crease + dent * (Math.cos(angle) > 0 ? 1 : 0) + lift;
    return [Math.sin(angle) * wide, 0.6 + v * 2.62, Math.cos(angle) * deep];
  }
  function skin(u0: number, u1: number, v0: number, v1: number, lift: number, material: THREE.Material, across: number, up: number) {
    const positions: number[] = [], uv: number[] = [], index: number[] = [];
    for (let j = 0; j <= up; j++) for (let i = 0; i <= across; i++) {
      positions.push(...tubePoint(u0 + ((u1 - u0) * i) / across, v0 + ((v1 - v0) * j) / up, lift));
      uv.push(i / across, j / up);
    }
    for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  function sunscreen() {
    const aluminium = metal('#b9b9b4', { roughness: 0.5, side: THREE.DoubleSide, bumpScale: 0.05 });
    const crimp = new THREE.Mesh(new RoundedBoxGeometry(1.63, 0.2, 0.05, 3, 0.02), aluminium);
    crimp.position.y = 3.28;
    const fold = new THREE.Mesh(new RoundedBoxGeometry(1.635, 0.035, 0.066, 2, 0.015), aluminium);
    fold.position.y = 3.2;
    crimp.castShadow = true;
    return pack(
      skin(-0.5, 0.5, 0, 1, 0, aluminium, 120, 80), crimp, fold,
      ribbed(turned([[0, 0], [0.55, 0, 0.04], [0.55, 0.56, 0.05], [0.5, 0.6], [0, 0.6]], plastic('#232523', { roughness: 0.55 }), 300), 56, 0.026, 0.02, 0.58),
      skin(-0.13, 0.13, 0.12, 0.6, 0.006, new THREE.MeshStandardMaterial({ map: label(1.09, 1.26, 'Hydrating\nSunscreen', 'SPF 50'), roughness: 0.82 }), 40, 30));
  }

  // Thick cream with the mark of a finger drawn round through it.
  function cream() {
    const rings = 60, around = 160, R = 0.79;
    const positions: number[] = [], index: number[] = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= around; j++) {
      const r = i / rings;
      const a = (j / around) * Math.PI * 2;
      const turn = (a / (Math.PI * 2) + r * 1.55 + 0.1) % 1;
      const ridge = Math.exp(-(((turn - 0.5) / 0.16) ** 2)); // One soft spiral ridge.
      const inside = Math.sin(Math.min(1, r * 1.04) * Math.PI) ** 0.7;
      const h = 0.05 + ridge * 0.17 * inside + 0.2 * Math.exp(-((r / 0.16) ** 2)) - 0.03 * Math.sin(a * 3 + r * 8) * inside;
      const lean = 0.07 * Math.exp(-((r / 0.13) ** 2));
      positions.push(Math.sin(a) * r * R + lean, h, Math.cos(a) * r * R);
      if (i < rings && j < around) { const k = i * (around + 1) + j; index.push(k, k + around + 1, k + 1, k + around + 1, k + around + 2, k + 1); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color: '#efe7d8', roughness: 0.38, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.y = 1.04;
    return mesh;
  }
  function night({ open = false } = {}) {
    const milk = new THREE.MeshPhysicalMaterial({ color: '#dedbd2', roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.12, roughnessMap: smudge });
    const brass = metal('#b08a4c', { roughness: 0.4, side: THREE.DoubleSide });
    const lid = turned([[0.96, 0], [1.05, 0, 0.02], [1.05, 0.46, 0.045], [0, 0.475]], brass);
    const inner = turned([[0.96, 0.0], [0.96, 0.4], [0, 0.4]], brass);
    const cap = pack(lid, inner);
    if (open) { cap.position.set(1.95, 0.0, 0.5); cap.rotation.y = 1; } else cap.position.y = 1.02;
    return pack(
      turned([[0, 0.05], [0.88, 0.04], [0.92, 0, 0.03], [1.06, 0, 0.13], [1.06, 0.98, 0.1], [0.92, 1.0, 0.02], [0.92, 1.16, 0.03], [0.82, 1.16, 0.03], [0.82, 0.5]], milk),
      wrapped(1.067, 0.53, 1.18, 0.62, 'Night Repair Cream'), cap, ...(open ? [cream()] : []));
  }
  return { wash, serum, sunscreen, toner, night };
}
