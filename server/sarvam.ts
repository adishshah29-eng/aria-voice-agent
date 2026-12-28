import { VOICE_SAMPLE_RATE } from '../shared/types.ts';
import type { Settings } from '../shared/settings.ts';
import { speechLanguage } from './persona.ts';

export type SpeechStyle = Pick<Settings, 'voice' | 'speed'>;

const START_TIMEOUT_MS = 6000;

// Opens the connection early so the first sentence is not slowed down by it.
export function warmUpSarvam() {
  fetch('https://api.sarvam.ai/')
    .then((response) => response.arrayBuffer())
    .catch(() => {}); // A real problem will show up on the first sentence.
}

// Asks Sarvam to speak one sentence. The audio streams in as it is generated.
export async function synthesize(
  text: string,
  { voice, speed }: SpeechStyle,
  signal: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(new Error('Sarvam timed out')), START_TIMEOUT_MS);
  try {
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
      signal: AbortSignal.any([signal, timeout.signal]),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Sarvam ${response.status} ${(await response.text()).slice(0, 300)}`);
    }
    return response.body;
  } finally {
    clearTimeout(timer);
  }
}
