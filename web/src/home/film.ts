import { clamp, FORMATS, FRAME_COUNT, FRAMES_PER_STOP, LAST, TAN, viewAt, type Format } from './journey.ts';

const PLAIN = 2; // Frames this close together are joined by moving them, not just by fading.
const READY = 9; // How many frames to keep unpacked on each side of the current one.
const UNPACKS = 4; // How many frames to unpack at once. More would hold up the scrolling.
const DOWNLOADS = 8; // How many frames to fetch at once.
const LABELS = 0.55; // How far in front of the shelf's middle line the labels are, in scene units.

const lastFrame = FRAME_COUNT - 1;
const isStop = (frame: number) => frame % FRAMES_PER_STOP === 0;

// Rough first, then fine, so scrolling works long before every frame has arrived.
function downloadOrder() {
  const order = new Set<number>();
  for (const step of [FRAMES_PER_STOP, 12, 4, 2, 1]) {
    for (let frame = 0; frame <= lastFrame; frame += step) order.add(frame);
  }
  return [...order];
}

// Plays the filmed journey on a canvas. Between two frames it slides and scales both of them
// along the camera's known path and mixes them, so slow scrolling never shows steps.
export function createFilm(canvas: HTMLCanvasElement, format: Format) {
  const context = canvas.getContext('2d', { alpha: false })!;
  const { width, height, middle } = FORMATS[format];
  const packed = new Map<number, Blob>();
  const ready = new Map<number, ImageBitmap>();
  const unpacking = new Set<number>();
  const stopped = new AbortController();
  let position = 0;
  let drawing = 0;

  // Unpacking a picture takes a few milliseconds, so the browser does it ahead of time, off the main thread.
  async function unpack(frame: number) {
    const file = packed.get(frame);
    if (!file || ready.has(frame) || unpacking.has(frame) || unpacking.size >= UNPACKS) return;
    unpacking.add(frame);
    const picture = await createImageBitmap(file).catch(() => null);
    unpacking.delete(frame);
    if (!picture) return;
    if (stopped.signal.aborted) return picture.close();
    ready.set(frame, picture);
    const near = Math.abs(frame - position * FRAMES_PER_STOP) <= PLAIN + 1;
    if (near || isStop(frame)) draw();
    keepNearbyReady(); // Carries on with the next closest frame.
  }

  function keepNearbyReady() {
    const now = Math.round(position * FRAMES_PER_STOP);
    for (let away = 0; away <= READY; away++) {
      void unpack(now + away);
      if (away) void unpack(now - away);
    }
    // Once those are done, the stops are unpacked too.
    for (let stop = 0; stop <= lastFrame; stop += FRAMES_PER_STOP) void unpack(stop);
    // Unpacked pictures are large, so far ones are dropped. Stops stay, as something to show after a jump.
    for (const [frame, picture] of ready) {
      if (isStop(frame) || Math.abs(frame - now) <= READY + 3) continue;
      picture.close();
      ready.delete(frame);
    }
  }

  function nearest(from: number, step: 1 | -1) {
    for (let frame = from; frame >= 0 && frame <= lastFrame; frame += step) if (ready.has(frame)) return frame;
    return null;
  }

  // Draws one frame as the camera would see it from position p.
  function place(frame: number, p: number, move: boolean) {
    const picture = ready.get(frame)!;
    const cover = Math.max(canvas.width / width, canvas.height / height);
    let scale = 1;
    let slideX = 0;
    let slideY = 0;
    if (move) {
      const then = viewAt(frame / FRAMES_PER_STOP, format);
      const now = viewAt(p, format);
      const across = (view: typeof now) => (view.distance - LABELS) * TAN * (width / height);
      scale = (then.distance - LABELS) / (now.distance - LABELS);
      // Where the filmed camera's centre appears to the current camera, from -1 (left) to 1 (right).
      const centre = (then.x - now.x) / across(now) - now.shiftX * 2 + then.shiftX * 2 * scale;
      const down = -(then.y - now.y) / (across(now) * (height / width)) - now.shiftY * 2 + then.shiftY * 2 * scale;
      slideX = (centre * width) / 2;
      slideY = (down * height) / 2;
    }
    // Fits the width, then trims the top and bottom so the product keeps its place on the screen.
    const left = (canvas.width - width * cover) / 2;
    const top = (canvas.height - height * cover) * middle;
    const w = width * scale;
    const h = height * scale;
    context.drawImage(
      picture,
      left + ((width - w) / 2 + slideX) * cover,
      top + ((height - h) / 2 + slideY) * cover,
      w * cover,
      h * cover,
    );
  }

  function paint() {
    drawing = 0;
    const exact = position * FRAMES_PER_STOP;
    const before = nearest(Math.floor(exact), -1) ?? nearest(0, 1);
    if (before === null) return;
    const after = nearest(Math.ceil(exact), 1) ?? before;
    context.globalAlpha = 1;
    if (after - before <= PLAIN) {
      const share = after === before ? 0 : clamp((exact - before) / (after - before));
      const move = Math.abs(exact - before) <= PLAIN;
      place(before, position, move);
      if (share > 0) {
        // The second frame fills the edge the first one slid away from, and the other way round.
        place(after, position, true);
        context.globalAlpha = 1 - share;
        place(before, position, true);
      }
    } else {
      // The frames in between are not here yet, so show the closest one as it is.
      const closest = exact - before < after - exact ? before : after;
      place(closest, position, Math.abs(exact - closest) <= PLAIN);
    }
    document.documentElement.classList.add('scene-ready');
  }

  function draw() {
    drawing ||= requestAnimationFrame(paint);
  }

  function resize() {
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * density);
    canvas.height = Math.round(canvas.clientHeight * density);
    draw();
  }

  async function download() {
    const waiting = downloadOrder();
    const fetchNext = async () => {
      const frame = waiting.shift();
      if (frame === undefined) return;
      try {
        const answer = await fetch(`/pictures/${format}/${String(frame).padStart(3, '0')}.webp`, { signal: stopped.signal });
        if (!answer.ok) throw new Error(`Picture ${frame} answered ${answer.status}`);
        packed.set(frame, await answer.blob());
        keepNearbyReady();
      } catch (error) {
        // One missing frame is filled in by its neighbours.
        if (!stopped.signal.aborted) console.warn(error);
      }
    };
    const fetchRest = async () => {
      while (waiting.length && !stopped.signal.aborted) await fetchNext();
    };
    await fetchNext(); // The opening picture comes first, on its own.
    await Promise.all(Array.from({ length: DOWNLOADS }, fetchRest));
  }

  const watcher = new ResizeObserver(resize);
  watcher.observe(canvas);
  void download();

  return {
    show(p: number) {
      position = clamp(p, 0, LAST);
      keepNearbyReady();
      draw();
    },
    destroy() {
      stopped.abort();
      watcher.disconnect();
      cancelAnimationFrame(drawing);
      ready.forEach((picture) => picture.close());
      ready.clear();
    },
  };
}
