// The place: a stone shelf, a lime-plaster wall and the light of a carved window.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { plaster, spot, stone } from './textures.ts';

const WALL_Z = -3.1;
const EDGE_Z = 2.5;

export function createRoom(scene: THREE.Scene) {
  const lime = plaster();
  for (const t of [lime.map, lime.bump]) t.repeat.set(14, 2.4);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(190, 32),
    new THREE.MeshStandardMaterial({ color: '#d2cdbf', map: lime.map, bumpMap: lime.bump, bumpScale: 2.2, roughness: 0.96 }));
  wall.position.set(48, 10, WALL_Z);

  const slab = stone();
  for (const t of [slab.map, slab.bump, slab.rough]) t.repeat.set(1 / 10, 1 / 10);
  const rock = new THREE.MeshStandardMaterial({ color: '#dcd7cb', map: slab.map, bumpMap: slab.bump, bumpScale: 0.7, roughnessMap: slab.rough, roughness: 1 });
  // The outline of the shelf: flat top, softly rounded front edge, deep front face.
  const outline: [number, number][] = [[WALL_Z, 0], [EDGE_Z - 0.16, 0]];
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; outline.push([EDGE_Z - 0.16 + Math.sin(a) * 0.16, -0.16 + Math.cos(a) * 0.16]); }
  outline.push([EDGE_Z, -30]);
  const positions: number[] = [], uv: number[] = [], index: number[] = [];
  let along = 0;
  outline.forEach(([z, y], i) => {
    const before = outline[i - 1];
    if (before) along += Math.hypot(z - before[0], y - before[1]);
    for (const x of [-47, 143]) { positions.push(x, y, z); uv.push(x, along); }
    if (i) { const k = i * 2; index.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const shelf = new THREE.Mesh(geometry, rock);
  wall.receiveShadow = shelf.receiveShadow = true;
  scene.add(wall, shelf);
  return { rock };
}

// A loose block of the same stone, with its pattern at the same scale as the shelf's.
export function createBlock(width: number, height: number, depth: number, rock: THREE.Material) {
  const block = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 3, 0.03), rock);
  const position = block.geometry.getAttribute('position');
  const normal = block.geometry.getAttribute('normal');
  const uv = block.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const flat = Math.abs(normal.getY(i)) > 0.7;
    const side = Math.abs(normal.getX(i)) > 0.7;
    uv.setXY(i, (side ? position.getZ(i) : position.getX(i)) + 3, (flat ? position.getZ(i) : position.getY(i)) + 5);
  }
  block.castShadow = block.receiveShadow = true;
  return block;
}

// The jaali: an arch filled with a pattern of eight-pointed stars, cut from a solid sheet.
// It is never seen itself, only the light that comes through it.
export function createJaali() {
  const sheet = new THREE.Shape([new THREE.Vector2(-34, -30), new THREE.Vector2(34, -30), new THREE.Vector2(34, 30), new THREE.Vector2(-34, 30)]);
  const W = 2.45, SPRING = 1.0, FOOT = -3.3, TIP = 3.9;
  // A pointed Indian arch: straight sides, then two curves that meet at the tip.
  const half = (y: number) => (y < FOOT || y > TIP ? 0 : y < SPRING ? W : W * Math.sqrt(1 - ((y - SPRING) / (TIP - SPRING)) ** 1.7));
  const pitch = 0.88;
  const hole = (points: [number, number][]) => {
    // Cells on the border are trimmed to the outline, which is what makes the arch readable.
    const cut = points.map(([x, y]) => new THREE.Vector2(Math.min(half(y), Math.max(-half(y), x)), y));
    if (Math.abs(THREE.ShapeUtils.area(cut)) > 0.05) sheet.holes.push(new THREE.Path(cut));
  };
  for (let i = -3; i <= 3; i++) for (let j = -4; j <= 4; j++) {
    const cx = i * pitch, cy = j * pitch + 0.45;
    hole(Array.from({ length: 16 }, (_, k) => { const a = (k / 16) * Math.PI * 2; const r = k % 2 ? 0.27 : 0.375; return [cx + Math.sin(a) * r, cy + Math.cos(a) * r]; }));
    const x = cx + pitch / 2, y = cy + pitch / 2; // A small diamond between four stars.
    hole([[x, y - 0.2], [x + 0.2, y], [x, y + 0.2], [x - 0.2, y]]);
  }
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(sheet), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// What shiny things reflect: a dim room, one tall panelled window and a pale card opposite.
export function createReflections(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  const add = (w: number, h: number, x: number, y: number, z: number, turn: number, color: string, power: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    room.add(mesh);
  };
  room.add(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), new THREE.MeshBasicMaterial({ color: '#4b4841', side: THREE.BackSide })));
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) add(1.7, 1.75, -8 + i * 1.05, -1.2 + j * 1.95, 3.2 + i * 1.75, Math.PI / 2 - 0.55, '#fff6e8', 13);
  add(3.6, 9, 9.5, 1, 2, -Math.PI / 2, '#e9e4d8', 1.5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({ color: '#8f8a7e' }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3;
  room.add(floor);
  const ceiling = floor.clone();
  ceiling.material = new THREE.MeshBasicMaterial({ color: '#b9ae9b', side: THREE.DoubleSide });
  ceiling.position.y = 6.9;
  room.add(ceiling);
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromScene(room, 0.012).texture;
  maker.dispose();
  return map;
}

// Light that passes through coloured glass and lands on the stone beside it.
export function createGlow(color: string, length: number) {
  const map = spot((c) => {
    const fade = c.createRadialGradient(128, 70, 6, 128, 96, 128);
    fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(0.35, 'rgba(255,255,255,.42)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = fade; c.fillRect(0, 0, 256, 256);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.35, length).translate(0, -length / 2 + 0.2, 0),
    new THREE.MeshBasicMaterial({ color, map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.006;
  return mesh;
}

// The soft dark line where something heavy touches the stone.
export function createContact(radius: number) {
  const map = spot((c) => {
    const fade = c.createRadialGradient(128, 128, 60, 128, 128, 128);
    fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.45, 'rgba(0,0,0,.5)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fade; c.fillRect(0, 0, 256, 256);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.9, radius * 2.9), new THREE.MeshBasicMaterial({ map, color: '#0d0b08', transparent: true, opacity: 0.6, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.004;
  return mesh;
}

export function createDrops(count = 46) {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshPhysicalMaterial({
    color: '#fff', roughness: 0, transmission: 1, thickness: 0.25, ior: 1.33 }), count);
  const m = new THREE.Matrix4();
  let s = 11;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2, d = 0.95 + r() ** 1.6 * 1.7, size = 0.04 + r() ** 3 * 0.12;
    m.makeScale(size * (0.9 + r() * 0.4), size * 0.42, size).setPosition(Math.sin(a) * d * 1.1, size * 0.08, Math.abs(Math.cos(a)) * d * 0.85);
    mesh.setMatrixAt(i, m);
  }
  return mesh;
}
