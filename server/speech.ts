import { synthesize, type SpeechStyle } from './sarvam.ts';
import { stopIfStalled } from './stall.ts';

const STALLED_AFTER_MS = 4000;

interface SpeechEvents {
  onFirstSentence: () => void; // The first sentence has been written.
  onSentence: (text: string) => void; // This sentence's audio is about to start.
  onAudio: (pcm: Buffer) => void;
}

// Speaks text while it is still being written, one sentence at a time.
// Each sentence is sent to Sarvam straight away, but played strictly in order.
export async function speak(
  text: AsyncIterable<string>,
  style: SpeechStyle,
  signal: AbortSignal,
  events: SpeechEvents,
) {
  let playing: Promise<void> | undefined;
  for await (const sentence of splitSentences(text)) {
    if (!playing) events.onFirstSentence();
    const speech = () => synthesize(sentence, style, signal);
    const audio = speech();
    audio.catch(() => {}); // Reported below, when it is this sentence's turn.
    playing = (playing ?? Promise.resolve()).then(async () => play(sentence, await audio, speech, signal, events));
    playing.catch(() => {});
  }
  await playing;
}

async function play(
  sentence: string,
  audio: ReadableStream<Uint8Array>,
  tryAgain: () => Promise<ReadableStream<Uint8Array>>,
  signal: AbortSignal,
  events: SpeechEvents,
) {
  events.onSentence(sentence);
  if (await sendAudio(audio, signal, events)) return;
  // Without this check, a sentence with no audio would be skipped silently.
  console.error('Sarvam sent no audio, trying once more:', sentence);
  await sendAudio(await tryAgain(), signal, events);
}

// Returns whether there was any audio.
async function sendAudio(audio: ReadableStream<Uint8Array>, signal: AbortSignal, events: SpeechEvents) {
  // Each sample is 2 bytes, but a network chunk can end halfway through one.
  let leftover = Buffer.alloc(0);
  let sent = false;
  for await (const chunk of stopIfStalled(audio, 'Sarvam', STALLED_AFTER_MS)) {
    signal.throwIfAborted();
    const bytes = Buffer.concat([leftover, chunk]);
    const whole = bytes.length - (bytes.length % 2);
    leftover = bytes.subarray(whole);
    if (whole === 0) continue;
    events.onAudio(bytes.subarray(0, whole));
    sent = true;
  }
  return sent;
}

export async function* splitSentences(text: AsyncIterable<string>) {
  let buffer = '';
  for await (const piece of text) {
    buffer += piece;
    // A sentence ends at . ! ? or the Hindi full stop, followed by a space.
    for (let match; (match = buffer.match(/^\s*(\S.*?[.!?।]+)\s+/s)); ) {
      yield match[1]!;
      buffer = buffer.slice(match[0].length);
    }
  }
  if (buffer.trim()) yield buffer.trim();
}
