// A small turntable for the price list: one product at a time on a see-through background.
import * as THREE from 'three';
import { TURN_SIZE, type Turning } from '../src/home/turn.ts';
import { createProducts } from './products.ts';
import { createReflections } from './room.ts';

const SHARPER = 3; // Draws this much larger, then shrinks it, for clean edges.
const FLOOR = 0.8; // How far below the middle the product stands, as a share of half the height.
const { width, height } = TURN_SIZE;

export function openTurntable() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width * SHARPER, height * SHARPER, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new THREE.Scene();
  scene.environment = createReflections(renderer);
  scene.environmentIntensity = 0.6;
  const paper = new THREE.Color('#f1efe8'); // Glass must show the page behind it.
  const black = new THREE.Color('#000');
  const camera = new THREE.PerspectiveCamera(20, width / height, 1, 90);
  const white = new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.DoubleSide, toneMapped: false });

  const key = new THREE.DirectionalLight('#fff1e0', 4.2);
  key.position.set(-6, 9, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 6;
  key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -4, near: 1, far: 30 });
  const side = new THREE.DirectionalLight('#ffdcb4', 1.6);
  side.position.set(8, 4, 5);
  scene.add(key, side);

  const make = createProducts();
  const at = (thing: THREE.Object3D, x: number, z: number) => {
    thing.position.set(x, 0, z);
    return thing;
  };
  const sets: Record<Turning, THREE.Object3D[]> = {
    wash: [make.wash()],
    serum: [make.serum()],
    sunscreen: [make.sunscreen()],
    toner: [make.toner()],
    cream: [at(make.night({ open: true }), -0.95, 0)],
    gift: [at(make.wash(), -1.55, -0.7), at(make.sunscreen(), 0, -1.1), at(make.toner(), 1.55, -0.6), at(make.serum(), -0.85, 0.75), at(make.night(), 1.1, 0.9)],
  };
  const tables = new Map<Turning, THREE.Group>();
  for (const name of Object.keys(sets) as Turning[]) {
    const table = new THREE.Group();
    table.add(...sets[name]);
    table.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.userData.glass) o.castShadow = false;
      if (o.material.metalness === 1) {
        o.material.envMap = scene.environment;
        o.material.envMapIntensity = 1.35;
      }
    });
    scene.add(table);
    tables.set(name, table);
  }

  const small = () => new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const colours = small();
  const shape = small();

  function draw(into: OffscreenCanvasRenderingContext2D) {
    renderer.render(scene, camera);
    into.imageSmoothingQuality = 'high';
    into.drawImage(renderer.domElement, 0, 0, width, height);
    return into.getImageData(0, 0, width, height);
  }

  // Films one product at one angle. Drawing it again in plain white gives its exact outline.
  function take(name: Turning, angle: number) {
    const table = tables.get(name)!;
    tables.forEach((other) => { other.visible = other === table; });
    table.rotation.y = 0;
    const box = new THREE.Box3().setFromObject(table);
    const reach = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
    const half = Math.max(box.max.y / (0.9 + FLOOR), (reach * (name === 'cream' ? 0.86 : 1.06) * height) / width);
    const distance = half / Math.tan((camera.fov * Math.PI) / 360) + reach * 0.5;
    const middle = half * FLOOR;
    camera.position.set(0, middle + distance * (name === 'cream' ? 0.36 : 0.13), distance);
    camera.lookAt(0, middle, 0);
    table.rotation.y = (angle * Math.PI) / 180;

    scene.background = paper;
    scene.overrideMaterial = null;
    const picture = draw(colours);
    scene.background = black;
    scene.overrideMaterial = white;
    const outline = draw(shape);
    for (let i = 0; i < picture.data.length; i += 4) picture.data[i + 3] = outline.data[i]!;
    colours.putImageData(picture, 0, 0);
    return colours.canvas.convertToBlob({ type: 'image/webp', quality: 0.84 });
  }

  return { take };
}
