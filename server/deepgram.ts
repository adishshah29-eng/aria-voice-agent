import { WebSocket } from 'ws';
import { MIC_SAMPLE_RATE } from '../shared/types.ts';

const CONNECT_TIMEOUT_MS = 8000;

interface TranscriberEvents {
  onReady: () => void;
  // The customer started talking. Background noise does not trigger this.
  onSpeechStart: () => void;
  // `silenceMs` is how long ago the customer said their last word.
  onTurn: (turn: number, text: string, final: boolean, silenceMs: number) => void;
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
    // Lower replies sooner but cuts in more often.
    eot_threshold: '0.5',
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

  socket.on('open', () => {
    if (!finished) events.onReady();
  });
  socket.on('message', (data) => {
    if (finished) return;
    const message = JSON.parse(data.toString());
    if (message.type === 'TurnInfo' && message.transcript) {
      // Deepgram's own StartOfTurn event can arrive before there are any words,
      // so the first words of a turn are what count as the customer speaking.
      if (message.turn_index !== speakingTurn) {
        speakingTurn = message.turn_index;
        events.onSpeechStart();
      }
      // Word times count from the start of the audio, so compare them with how much we have sent.
      const sentSeconds = audioBytes / 2 / MIC_SAMPLE_RATE;
      const lastWordEnd = message.words?.at(-1)?.end ?? sentSeconds;
      const silenceMs = Math.max(0, Math.round((sentSeconds - lastWordEnd) * 1000));
      events.onTurn(message.turn_index, message.transcript, message.event === 'EndOfTurn', silenceMs);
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
