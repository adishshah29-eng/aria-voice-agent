// Films every picture the website uses and sends each one to save.ts.
// Run `npm run dev` and `node web/pictures/save.ts`, then open /pictures/index.html.
// To film only some, add part of their name: ?only=landscape or ?only=talk
import '@fontsource-variable/bodoni-moda/standard.css';
import '@fontsource-variable/figtree';
import { FORMATS, FRAME_COUNT, FRAMES_PER_STOP, type Format } from '../src/home/journey.ts';
import { openStudio, type Shot } from './studio.ts';

const pictures: (Shot & { name: string; quality: number })[] = [];
for (const format of Object.keys(FORMATS) as Format[]) {
  const { width, height } = FORMATS[format];
  for (let i = 0; i < FRAME_COUNT; i++) {
    // The camera rests at each stop, so those frames are larger and finer.
    const resting = i % FRAMES_PER_STOP === 0;
    const scale = resting ? 1.3 : 1;
    pictures.push({
      name: `${format}/${String(i).padStart(3, '0')}`,
      p: i / FRAMES_PER_STOP,
      width: Math.round(width * scale),
      height: Math.round(height * scale),
      samples: resting ? 96 : 40,
      quality: resting ? 0.86 : 0.8,
    });
  }
}
for (const talk of ['shade', 'sun', 'drift'] as const) {
  pictures.push({ name: `talk/${talk}`, p: 0, width: 900, height: 1500, samples: 96, quality: 0.85, talk, zoom: 1.3 });
}
['wash', 'serum', 'sunscreen', 'toner', 'cream', 'gift'].forEach((name, i) => {
  const p = name === 'gift' ? 0 : i + 1;
  pictures.push({ name: `small/${name}`, p, width: 400, height: 480, samples: 64, quality: 0.8, centred: true, zoom: 2.1 });
});

const status = document.querySelector<HTMLElement>('#status')!;
const canvas = document.querySelector('canvas')!;
const only = new URLSearchParams(location.search).get('only') ?? '';
const wanted = pictures.filter((picture) => picture.name.includes(only));

const studio = await openStudio(canvas);
const started = performance.now();
for (const [i, { name, quality, ...shot }] of wanted.entries()) {
  await studio.take(shot);
  const body = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/webp', quality));
  await fetch(`http://localhost:3999/${name}`, { method: 'POST', body: await body.arrayBuffer() });
  status.textContent = `${i + 1} of ${wanted.length} in ${Math.round((performance.now() - started) / 1000)}s: ${name}`;
}
status.textContent += ' Done';
