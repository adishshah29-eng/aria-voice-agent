import { WebSocket } from 'ws';
import type { ClientMessage, ServerMessage } from '../shared/types.ts';
import { openTranscriber } from './deepgram.ts';

// Runs one call: one browser connection from Start Call to End Call.
export function handleCall(browser: WebSocket) {
  const send = (message: ServerMessage) => {
    if (browser.readyState === WebSocket.OPEN) browser.send(JSON.stringify(message));
  };

  const transcriber = openTranscriber({
    onReady: () => send({ type: 'ready' }),
    onTurn: (turn, text, final) => send({ type: 'customer', turn, text, final }),
    onError: (reason) => {
      console.error('Deepgram error:', reason);
      send({ type: 'error', message: 'Speech recognition is unavailable right now. Please try again shortly.' });
      browser.close();
    },
  });

  browser.on('message', (data, isBinary) => {
    if (isBinary) {
      transcriber.sendAudio(data as Buffer);
      return;
    }
    let message: ClientMessage;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return; // Ignore anything that is not valid JSON.
    }
    if (message.type === 'end') browser.close();
  });
  browser.on('error', (error) => console.error('Browser connection error:', error.message));
  browser.on('close', () => transcriber.close());
}
