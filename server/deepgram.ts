import { WebSocket } from 'ws';
import { MIC_SAMPLE_RATE } from '../shared/types.ts';

const CONNECT_TIMEOUT_MS = 8000;
// How long a pause must be before we accept a message that is already complete.
const COMPLETE_AFTER_MS = 500;
const QUESTION_AFTER_MS = 1000;

interface TranscriberEvents {
  onReady: () => void;
  // The customer started talking. Background noise does not trigger this.
  onSpeechStart: () => void;
  // `silenceMs` is how long ago the customer said their last word.
  onTurn: (turn: number, text: string, final: boolean, silenceMs: number) => void;
  // Whether the customer has said all we need, such as 4 phone digits. Deepgram
  // waits about 1.6 seconds after numbers, in case more are coming.
  isComplete: (text: string) => boolean;
  // Whether this is a whole question. Deepgram can wait 2 seconds or more after one.
  isQuestion: (text: string) => boolean;
  onError: (reason: string) => void;
}

export interface Transcriber {
  sendAudio: (pcm: Buffer) => void;
  close: () => void;
}

// Opens a live speech-to-text connection. Deepgram Flux decides when the
// customer has finished a turn, so we do not need our own silence detection.
export function openTranscriber(events: TranscriberEvents): Transcriber {
  const params = new URLSearchParams({
    model: 'flux-general-multi',
    encoding: 'linear16',
    sample_rate: String(MIC_SAMPLE_RATE),
    // How sure Deepgram must be that the customer has finished (default 0.7).
    // Lower replies sooner, but at 0.5 it often cut in halfway through a sentence.
    eot_threshold: '0.7',
  });
  for (const language of ['en', 'hi']) params.append('language_hint', language);
  for (const term of ['Aria', 'Aura Skincare', 'ORD']) params.append('keyterm', term);

  const socket = new WebSocket(`wss://api.deepgram.com/v2/listen?${params}`, {
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` },
    handshakeTimeout: CONNECT_TIMEOUT_MS,
  });

  // Once finished, later events are ignored so an error is reported only once.
  let finished = false;
  const fail = (reason: string) => {
    if (finished) return;
    finished = true;
    socket.close();
    events.onError(reason);
  };

  let audioBytes = 0;
  let speakingTurn = -1;
  let completedText: string | null = null; // Set if we ended the current turn early.

  socket.on('open', () => {
    if (!finished) events.onReady();
  });
  socket.on('message', (data) => {
    if (finished) return;
    const message = JSON.parse(data.toString());
    if (message.type === 'TurnInfo' && message.transcript) {
      // Deepgram's own StartOfTurn event can arrive before there are any words,
      // so the first words of a turn are what count as the customer speaking.
      const words = message.transcript.toLowerCase().replace(/[.,!?।]/g, '').trim();
      if (message.turn_index !== speakingTurn) completedText = null;
      else if (words === completedText) return; // Already answered.
      if (message.turn_index !== speakingTurn || completedText !== null) {
        speakingTurn = message.turn_index;
        completedText = null; // They had more to say after all.
        events.onSpeechStart();
      }
      // Word times count from the start of the audio, so compare them with how much we have sent.
      const sentSeconds = audioBytes / 2 / MIC_SAMPLE_RATE;
      const lastWordEnd = message.words?.at(-1)?.end ?? sentSeconds;
      const silenceMs = Math.max(0, Math.round((sentSeconds - lastWordEnd) * 1000));
      const complete =
        (silenceMs >= COMPLETE_AFTER_MS && events.isComplete(message.transcript)) ||
        (silenceMs >= QUESTION_AFTER_MS && events.isQuestion(message.transcript));
      if (complete) completedText = words;
      events.onTurn(message.turn_index, message.transcript, complete || message.event === 'EndOfTurn', silenceMs);
    } else if (message.type === 'Error') {
      fail(`${message.code}: ${message.description}`);
    }
  });
  socket.on('error', (error) => fail(error.message));
  socket.on('close', (code) => fail(`connection closed (${code})`));

  return {
    sendAudio: (pcm) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      audioBytes += pcm.length;
      socket.send(pcm);
    },
    close: () => {
      finished = true;
      socket.close();
    },
  };
}
