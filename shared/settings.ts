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

// Ready-made instructions. The manager can switch on as many as they like.
export const TEMPLATES = [
  { id: 'offer', name: 'Diwali offer: 10% off', text: 'We have a Diwali offer: 10% off with code GLOW10. Mention it once during the call, after answering the customer.' },
  { id: 'upset', name: 'Calm upset callers', text: 'If the customer sounds upset or has a problem, say sorry first, then help.' },
  { id: 'simple', name: 'Simple words', text: 'Use very simple words and short sentences, as if the customer is new to online shopping.' },
  { id: 'name', name: 'Ask their name', text: "Early in the call, ask for the customer's name. Once you know it, use it now and then." },
  { id: 'item', name: 'Name the item', text: 'When you talk about an order, name the item in it, so the customer knows it is the right order.' },
] as const;

export const SPEED = { min: 0.7, max: 1.3, step: 0.05 };
export const MAX_INSTRUCTIONS = 500;

export type TemplateId = (typeof TEMPLATES)[number]['id'];

export interface Settings {
  speed: number;
  tone: (typeof TONES)[number]['id'];
  voice: (typeof VOICES)[number]['id'];
  language: (typeof LANGUAGES)[number]['id'];
  replyLength: (typeof REPLY_LENGTHS)[number]['id'];
  templates: TemplateId[];
  instructions: string; // Typed by the manager, on top of the templates.
}

export const DEFAULT_SETTINGS: Settings = {
  speed: 1,
  tone: 'friendly',
  voice: 'simran_enhi_customer',
  language: 'auto',
  replyLength: 'short',
  templates: [],
  instructions: '',
};

// Everything the manager asked for: the chosen templates, then their own words.
export const allInstructions = ({ templates, instructions }: Settings) =>
  [...TEMPLATES.filter(({ id }) => templates.includes(id)).map(({ text }) => text), instructions.trim()].filter(Boolean).join('\n');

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
    templates: cleanTemplates(input.templates),
    instructions: typeof input.instructions === 'string' ? input.instructions.slice(0, MAX_INSTRUCTIONS) : '',
  };
}

function cleanTemplates(value: unknown) {
  const chosen: unknown[] = Array.isArray(value) ? value : [];
  return TEMPLATES.map(({ id }) => id).filter((id) => chosen.includes(id));
}

function cleanSpeed(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SETTINGS.speed;
  const inRange = Math.min(SPEED.max, Math.max(SPEED.min, value));
  return Math.round(inRange * 20) / 20; // The nearest 0.05.
}
