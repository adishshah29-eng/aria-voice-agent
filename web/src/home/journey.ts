// The camera's journey along the shelf. The studio films it and the home page plays it,
// so both use these same numbers. p is the position: 0 is the first stop and 6 the last.

export const LAST = 6;
export const FRAMES_PER_STOP = 36;
export const FRAME_COUNT = LAST * FRAMES_PER_STOP + 1;

// Frames are taller than most screens. The page fits their width and trims the rest.
// `middle` is how far down the frame the product sits.
export const FORMATS = {
  landscape: { width: 1600, height: 1200, middle: 0.5 },
  portrait: { width: 720, height: 1560, middle: 0.265 },
};
export type Format = keyof typeof FORMATS;

// The time of day at each stop, in minutes after midnight.
const MINUTES = [360, 420, 450, 765, 1125, 1350, 1380];

// Where each stop is along the shelf, in scene units.
export const PLACES = [0, 11, 20, 29, 38, 49, 64];

const FIELD_OF_VIEW = 24;
export const TAN = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);

export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

// Height of each product's middle, and how much room it needs on either side.
const SUBJECTS = [
  { y: 1.72, half: 3.35 },
  { y: 1.72, half: 1.75 },
  { y: 1.62, half: 1.7 },
  { y: 1.72, half: 1.75 },
  { y: 1.9, half: 1.75 },
  { y: 0.98, half: 2.2 },
  { y: 1.72, half: 3.35 },
];

function stopView(stop: number, format: Format) {
  const { y, half } = SUBJECTS[stop]!;
  const x = PLACES[stop]!;
  const { width, height } = FORMATS[format];
  const aspect = width / height;
  const group = stop === 0 || stop === LAST;
  const cream = stop === 5; // Seen from higher up, to look into the jar.
  if (format === 'portrait') {
    const distance = (half * (group ? 1.3 : 1.47)) / (TAN * aspect);
    return { x, y, distance, rise: cream ? 0.31 : group ? 0.1 : 0.075, shiftX: 0, shiftY: 0.5 - FORMATS.portrait.middle };
  }
  // Leaves the left side free for words, and room above and below for wide, short screens.
  const across = group ? half / 0.47 : 4.3;
  const distance = across / (TAN * aspect);
  return { x, y: y + (cream ? 0.35 : 0.12), distance, rise: cream ? 0.31 : 0.075, shiftX: -0.24, shiftY: 0 };
}

// Where the camera is at any point. It rests a little at each stop and glides in between.
export function viewAt(p: number, format: Format) {
  const stop = Math.min(LAST, Math.floor(p));
  const t = ease((p - stop - 0.1) / 0.8);
  const from = stopView(stop, format);
  const to = stopView(Math.min(LAST, stop + 1), format);
  for (const key of ['x', 'y', 'distance', 'rise', 'shiftX', 'shiftY'] as const) from[key] = mix(from[key], to[key], t);
  return from;
}

export function minutesAt(p: number) {
  const stop = Math.min(LAST, Math.floor(p));
  return mix(MINUTES[stop]!, MINUTES[Math.min(LAST, stop + 1)]!, ease(p - stop));
}
