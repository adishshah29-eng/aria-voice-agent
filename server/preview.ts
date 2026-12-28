import { VOICE_SAMPLE_RATE } from '../shared/types.ts';
import { synthesize, type SpeechStyle } from './sarvam.ts';

const PREVIEW_TEXT = 'Hi, मैं Aria हूँ। मैं आपके order में आपकी help कर सकती हूँ।';

// Each voice and speed is made once and then reused, so repeated clicks cost nothing.
const previews = new Map<string, Promise<Buffer>>();

export function previewVoice(style: SpeechStyle): Promise<Buffer> {
  const key = `${style.voice} ${style.speed}`;
  let preview = previews.get(key);
  if (!preview) {
    preview = makePreview(style);
    previews.set(key, preview);
    preview.catch(() => previews.delete(key)); // Let the next click try again.
  }
  return preview;
}

async function makePreview(style: SpeechStyle) {
  const audio = await synthesize(PREVIEW_TEXT, style, AbortSignal.timeout(10_000));
  const chunks: Uint8Array[] = [];
  for await (const chunk of audio) chunks.push(chunk);
  const pcm = Buffer.concat(chunks);
  if (pcm.length === 0) throw new Error('Sarvam sent no audio');
  return Buffer.concat([wavHeader(pcm.length), pcm]);
}

// Browsers can play raw samples as a normal sound file once they have this header.
function wavHeader(audioBytes: number) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + audioBytes, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); // Size of the format section below
  header.writeUInt16LE(1, 20); // Plain uncompressed samples
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(VOICE_SAMPLE_RATE, 24);
  header.writeUInt32LE(VOICE_SAMPLE_RATE * 2, 28); // Bytes per second
  header.writeUInt16LE(2, 32); // Bytes per sample
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write('data', 36);
  header.writeUInt32LE(audioBytes, 40);
  return header;
}
