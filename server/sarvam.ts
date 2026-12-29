import { VOICE_SAMPLE_RATE } from '../shared/types.ts';
import type { Settings } from '../shared/settings.ts';
import { speechLanguage } from './persona.ts';
import { firstAnswer } from './race.ts';

export type SpeechStyle = Pick<Settings, 'voice' | 'speed'>;

// Speech normally starts within half a second. Now and then a request gets no
// answer at all, so the same sentence is asked for again and the first answer wins.
const ASK_AT_MS = [0, 1500, 3500];
const GIVE_UP_AFTER_MS = 8000;

// Opens the connection early so the first sentence is not slowed down by it.
export function warmUpSarvam() {
  fetch('https://api.sarvam.ai/')
    .then((response) => response.arrayBuffer())
    .catch(() => {}); // A real problem will show up on the first sentence.
}

// Short phrases such as "Sure!" come up again and again, so their audio is kept
// and reused. That saves about 0.3 seconds and some of our Sarvam credit.
const REMEMBER_UP_TO = 40; // characters
const MAX_REMEMBERED = 300;
const remembered = new Map<string, Uint8Array[]>();

// Speaks one sentence. The audio streams in as it is generated.
export async function synthesize(text: string, style: SpeechStyle, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>> {
  if (text.length > REMEMBER_UP_TO) return askSarvam(text, style, signal);
  const key = `${style.voice} ${style.speed} ${text}`;
  const known = remembered.get(key);
  return known ? replay(known) : keep(key, await askSarvam(text, style, signal));
}

async function* replay(chunks: Uint8Array[]) {
  yield* chunks;
}

async function* keep(key: string, audio: AsyncIterable<Uint8Array>) {
  const chunks: Uint8Array[] = [];
  for await (const chunk of audio) {
    chunks.push(chunk);
    yield chunk;
  }
  // Only reached if all of the audio arrived.
  if (chunks.length === 0) return;
  if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
  remembered.set(key, chunks);
}

// Prepares lines we know Aria will need, so they can start instantly.
export function rememberSpeech(lines: string[], style: SpeechStyle) {
  for (const line of lines) {
    void (async () => {
      for await (const _ of await synthesize(line, style, AbortSignal.timeout(10_000)));
    })().catch(() => {}); // It will simply be made when it is needed.
  }
}

function askSarvam(text: string, style: SpeechStyle, signal: AbortSignal) {
  const run = (stop: AbortSignal) => requestSpeech(text, style, AbortSignal.any([signal, stop]));
  return firstAnswer(ASK_AT_MS.map((afterMs) => ({ afterMs, run })), GIVE_UP_AFTER_MS);
}

async function requestSpeech(
  text: string,
  { voice, speed }: SpeechStyle,
  signal: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const response = await fetch('https://api.sarvam.ai/text-to-speech/stream', {
    method: 'POST',
    headers: {
      'api-subscription-key': process.env.SARVAM_API_KEY ?? '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text,
      language_code: speechLanguage(text),
      model: 'bulbul:v4-flash',
      speaker: voice,
      pace: speed, // Changes the speed without changing the pitch.
      speech_sample_rate: VOICE_SAMPLE_RATE,
      output_audio_codec: 'linear16',
    }),
    signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(`Sarvam ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
  return response.body;
}
