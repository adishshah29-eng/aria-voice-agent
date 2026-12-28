import { WebSocket } from 'ws';
import { MIC_SAMPLE_RATE } from '../shared/types.ts';

const CONNECT_TIMEOUT_MS = 8000;

interface TranscriberEvents {
  onReady: () => void;
  onTurn: (turn: number, text: string, final: boolean) => void;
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

  socket.on('open', () => {
    if (!finished) events.onReady();
  });
  socket.on('message', (data) => {
    if (finished) return;
    const message = JSON.parse(data.toString());
    if (message.type === 'TurnInfo' && message.transcript) {
      events.onTurn(message.turn_index, message.transcript, message.event === 'EndOfTurn');
    } else if (message.type === 'Error') {
      fail(`${message.code}: ${message.description}`);
    }
  });
  socket.on('error', (error) => fail(error.message));
  socket.on('close', (code) => fail(`connection closed (${code})`));

  return {
    sendAudio: (pcm) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(pcm);
    },
    close: () => {
      finished = true;
      socket.close();
    },
  };
}
