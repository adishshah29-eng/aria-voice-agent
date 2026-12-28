// The control panel's settings, used by both the page and the server.

// All three speak natural Hindi and English. They are female because Aria
// uses feminine Hindi for herself ("मैं देखती हूँ").
export const VOICES = [
  { id: 'simran_enhi_customer', name: 'Simran' },
  { id: 'ishita_enhi_customer', name: 'Ishita' },
  { id: 'shalini_enhi_customer', name: 'Shalini' },
] as const;

export const TONES = [
  { id: 'friendly', name: 'Friendly' },
  { id: 'formal', name: 'Formal' },
  { id: 'empathetic', name: 'Empathetic' },
] as const;

export const LANGUAGES = [
  { id: 'auto', name: 'Auto-detect' },
  { id: 'english', name: 'English' },
  { id: 'hindi', name: 'Hindi' },
  { id: 'hinglish', name: 'Hinglish' },
] as const;

export const REPLY_LENGTHS = [
  { id: 'short', name: 'Short' },
  { id: 'detailed', name: 'Detailed' },
] as const;

export const SPEED = { min: 0.7, max: 1.3, step: 0.05 };
export const MAX_INSTRUCTIONS = 500;

export interface Settings {
  speed: number;
  tone: (typeof TONES)[number]['id'];
  voice: (typeof VOICES)[number]['id'];
  language: (typeof LANGUAGES)[number]['id'];
  replyLength: (typeof REPLY_LENGTHS)[number]['id'];
  instructions: string;
}

export const DEFAULT_SETTINGS: Settings = {
  speed: 1,
  tone: 'friendly',
  voice: 'simran_enhi_customer',
  language: 'auto',
  replyLength: 'short',
  instructions: '',
};

// Settings arrive from the browser or from saved storage, so nothing about them
// is trusted. Anything missing or invalid becomes the default.
export function cleanSettings(value: unknown): Settings {
  const input = (value ?? {}) as Record<keyof Settings, unknown>;
  const pick = <Id extends string>(options: readonly { id: Id }[], chosen: unknown, fallback: Id) =>
    options.find((option) => option.id === chosen)?.id ?? fallback;
  return {
    speed: cleanSpeed(input.speed),
    tone: pick(TONES, input.tone, DEFAULT_SETTINGS.tone),
    voice: pick(VOICES, input.voice, DEFAULT_SETTINGS.voice),
    language: pick(LANGUAGES, input.language, DEFAULT_SETTINGS.language),
    replyLength: pick(REPLY_LENGTHS, input.replyLength, DEFAULT_SETTINGS.replyLength),
    instructions: typeof input.instructions === 'string' ? input.instructions.slice(0, MAX_INSTRUCTIONS) : '',
  };
}

function cleanSpeed(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SETTINGS.speed;
  const inRange = Math.min(SPEED.max, Math.max(SPEED.min, value));
  return Math.round(inRange * 20) / 20; // The nearest 0.05.
}
