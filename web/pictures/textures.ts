// Plaster, stone, brushed metal and paper, all painted in code (no image files).
import * as THREE from 'three';

let seed = 7;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// Cloud-like noise that repeats without a seam. fx and fy are how many blobs fit across.
function clouds(size: number, fx: number, fy: number, octaves: number, gain = 0.5) {
  const out = new Float32Array(size * size);
  let strength = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const w = Math.min(size, fx << o);
    const h = Math.min(size, fy << o);
    const grid = Float32Array.from({ length: w * h }, random);
    for (let y = 0; y < size; y++) {
      const v = (y / size) * h;
      const y0 = Math.floor(v);
      let ty = v - y0; ty = ty * ty * (3 - 2 * ty);
      const a = (y0 % h) * w;
      const b = ((y0 + 1) % h) * w;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * w;
        const x0 = Math.floor(u);
        let tx = u - x0; tx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % w;
        const top = grid[a + x0]! + (grid[a + x1]! - grid[a + x0]!) * tx;
        const low = grid[b + x0]! + (grid[b + x1]! - grid[b + x0]!) * tx;
        out[y * size + x]! += (top + (low - top) * ty) * strength;
      }
    }
    total += strength;
    strength *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}

const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Turns one number (or three) per pixel into a repeating texture.
function toTexture(size: number, pixel: (index: number) => number | number[], color = false) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const p = pixel(i);
    const [r = 0, g = 0, b = 0] = typeof p === 'number' ? [p, p, p] : p;
    data[i * 4] = r * 255; data[i * 4 + 1] = g * 255; data[i * 4 + 2] = b * 255; data[i * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function plaster(size = 1024) {
  const blotch = clouds(size, 2, 2, 4, 0.55);
  const trowel = clouds(size, 3, 9, 5, 0.55); // Wider than tall, like sweeps of a trowel.
  const grain = clouds(size, 90, 90, 3, 0.7);
  return {
    map: toTexture(size, (i) => {
      const v = 0.9 + (blotch[i]! - 0.5) * 0.2 + (trowel[i]! - 0.5) * 0.1 + (grain[i]! - 0.5) * 0.035;
      return [v, v * 0.995, v * 0.985];
    }, true),
    bump: toTexture(size, (i) => 0.5 + (trowel[i]! - 0.5) * 0.8 + step(0.55, 0.6, trowel[i]!) * 0.07 + (grain[i]! - 0.5) * 0.14),
  };
}

export function stone(size = 1024) {
  const base = clouds(size, 3, 4, 6, 0.58);
  const warp = clouds(size, 2, 5, 5, 0.5);
  const fine = clouds(size, 128, 128, 3, 0.8);
  const spots = clouds(size, 170, 170, 2, 0.4);
  const vein = (i: number) => 1 - step(0, 0.018, Math.abs(warp[i]! - 0.5)); // Thin lines where the noise crosses the middle.
  const pit = (i: number) => step(0.82, 0.92, spots[i]!);
  return {
    map: toTexture(size, (i) => {
      const v = 0.86 + (base[i]! - 0.5) * 0.36 + (fine[i]! - 0.5) * 0.14 + vein(i) * 0.03 - pit(i) * 0.14;
      const warm = (warp[i]! - 0.5) * 0.1;
      return [Math.min(1, v + warm * 0.5), Math.min(1, v), Math.min(1, v - warm)].map((c) => Math.max(0, c));
    }, true),
    bump: toTexture(size, (i) => 0.6 + (fine[i]! - 0.5) * 0.12 - pit(i) * 0.4),
    rough: toTexture(size, (i) => Math.min(1, 0.52 + (base[i]! - 0.5) * 0.3 + pit(i) * 0.3 + (fine[i]! - 0.5) * 0.12)),
  };
}

// Fine lines in one direction, for brushed metal.
export function brushed(size = 512) {
  const lines = clouds(size, 2, 200, 2, 0.7);
  return toTexture(size, (i) => 0.5 + (lines[i]! - 0.5) * 0.9);
}

// Slight unevenness and fingerprints on smooth surfaces.
export function smudges(size = 512) {
  const soft = clouds(size, 4, 4, 5, 0.6);
  return toTexture(size, (i) => 0.62 + (soft[i]! - 0.5) * 0.7);
}

// A small paper label. Width and height are in scene units.
export function label(width: number, height: number, name: string, detail?: string) {
  const canvas = document.createElement('canvas');
  const W = (canvas.width = 1024);
  const H = (canvas.height = Math.round((1024 * height) / width));
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#f1efe8';
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 5000; i++) { // Paper fibres.
    c.fillStyle = `rgba(90,80,60,${random() * 0.05})`;
    c.fillRect(random() * W, random() * H, 1 + random() * 5, 1);
  }
  const unit = 1024 / width; // Pixels in one scene unit, so type is the same size on every pack.
  const x = unit * 0.12;
  c.fillStyle = '#17211b';
  c.textBaseline = 'alphabetic';
  // Set at 12px and scaled up: the font then keeps the sturdier hairlines it has for small print.
  c.save();
  c.translate(x, unit * (height < 0.8 ? 0.31 : 0.36));
  c.scale((unit * 0.3) / 12, (unit * 0.3) / 12);
  c.font = "560 12px 'Bodoni Moda Variable'";
  c.fillText('Aura', 0, 0);
  c.strokeStyle = '#17211b';
  c.lineWidth = 0.2;
  c.strokeText('Aura', 0, 0);
  c.restore();
  const small = unit * 0.098;
  c.font = `600 ${small}px 'Figtree Variable'`;
  const lines = name.split('\n');
  lines.forEach((line, i) => c.fillText(line, x, H - unit * 0.13 - (lines.length - 1 - i + (detail ? 1.5 : 0)) * small * 1.28));
  if (detail) {
    c.font = `600 ${small * 0.92}px 'Figtree Variable'`;
    c.fillText(detail, x, H - unit * 0.13);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

// Soft round spot used for contact shadows and for light thrown by coloured glass.
export function spot(draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
