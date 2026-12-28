import { clamp } from './journey.ts';
import { TURN_ANGLE, TURN_FRAMES, TURNING, type Turning } from './turn.ts';

const DOWNLOADS = 6;

// Shows the products of the price list turning, from frames filmed on a turntable.
export function createTurner(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')!;
  const packed = new Map<string, Blob>();
  const ready = new Map<Turning, (ImageBitmap | undefined)[]>();
  const stopped = new AbortController();
  let shown: Turning | null = null;
  let turn = 0;
  let drawing = 0;

  async function unpack(name: Turning, frame: number) {
    const file = packed.get(`${name}-${frame}`);
    const frames = ready.get(name);
    if (!file || !frames || frames[frame]) return;
    const picture = await createImageBitmap(file).catch(() => undefined);
    if (!picture) return;
    // The pointer may have moved on to another product in the meantime.
    if (ready.get(name) !== frames || frames[frame]) return picture.close();
    frames[frame] = picture;
    draw();
  }

  function drop(name: Turning) {
    ready.get(name)?.forEach((picture) => picture?.close());
    ready.delete(name);
  }

  function paint() {
    drawing = 0;
    const frames = shown && ready.get(shown);
    if (!frames) return;
    const exact = ((clamp(turn, -TURN_ANGLE, TURN_ANGLE) + TURN_ANGLE) / (2 * TURN_ANGLE)) * (TURN_FRAMES - 1);
    const before = Math.floor(exact);
    const share = exact - before;
    const first = frames[before];
    const second = frames[Math.min(TURN_FRAMES - 1, before + 1)];
    const closest = first ?? second ?? frames.find(Boolean);
    if (!closest) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    // Mixes the two nearest frames, so slow turning has no steps.
    context.globalCompositeOperation = 'lighter';
    const both = first && second;
    context.globalAlpha = both ? 1 - share : 1;
    context.drawImage(both ? first : closest, 0, 0, canvas.width, canvas.height);
    if (both) {
      context.globalAlpha = share;
      context.drawImage(second, 0, 0, canvas.width, canvas.height);
    }
  }

  function draw() {
    drawing ||= requestAnimationFrame(paint);
  }

  return {
    // Downloads every product, a few frames at a time. The front view of each comes first.
    async load() {
      const front = (TURN_FRAMES - 1) / 2;
      const order = Array.from({ length: TURN_FRAMES }, (_, i) => i).sort((a, b) => Math.abs(a - front) - Math.abs(b - front));
      const waiting = order.flatMap((frame) => TURNING.map((name) => ({ name, frame })));
      const fetchRest = async () => {
        for (let next = waiting.shift(); next && !stopped.signal.aborted; next = waiting.shift()) {
          const { name, frame } = next;
          try {
            const answer = await fetch(`/pictures/spin/${name}-${frame}.webp`, { signal: stopped.signal });
            if (!answer.ok) throw new Error(`${name} ${frame} answered ${answer.status}`);
            packed.set(`${name}-${frame}`, await answer.blob());
            void unpack(name, frame);
          } catch (error) {
            if (!stopped.signal.aborted) console.warn(error);
          }
        }
      };
      await Promise.all(Array.from({ length: DOWNLOADS }, fetchRest));
    },
    choose(name: Turning) {
      if (name === shown) return;
      if (shown) drop(shown);
      shown = name;
      ready.set(name, []);
      for (let frame = 0; frame < TURN_FRAMES; frame++) void unpack(name, frame);
    },
    turnTo(degrees: number) {
      turn = degrees;
      draw();
    },
    destroy() {
      stopped.abort();
      cancelAnimationFrame(drawing);
      TURNING.forEach(drop);
    },
  };
}
