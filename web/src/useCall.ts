import { useEffect, useRef, useState } from 'react';
import type { ClientMessage, ServerMessage } from '../../shared/types.ts';
import { microphoneErrorMessage, openMicrophone, type Microphone } from './microphone.ts';

export type CallStatus = 'idle' | 'connecting' | 'listening';

export interface TranscriptLine {
  turn: number;
  text: string;
  final: boolean;
  time: string;
}

interface ActiveCall {
  microphone?: Microphone;
  socket?: WebSocket;
}

// Owns one call at a time: the microphone, the server connection and the transcript.
export function useCall() {
  const [status, setStatus] = useState<CallStatus>('idle');
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The current call. Events from any older call are ignored.
  const active = useRef<ActiveCall | null>(null);

  function finish(message?: string) {
    const call = active.current;
    active.current = null;
    call?.microphone?.stop();
    call?.socket?.close();
    setStatus('idle');
    if (message) setError(message);
  }

  async function start() {
    if (active.current) return;
    const call: ActiveCall = {};
    active.current = call;
    setStatus('connecting');
    setLines([]);
    setError(null);

    let ready = false;
    try {
      const microphone = await openMicrophone((pcm) => {
        if (ready && call.socket?.readyState === WebSocket.OPEN) call.socket.send(pcm);
      });
      // The customer may have pressed End Call while the permission box was open.
      if (active.current !== call) return microphone.stop();
      call.microphone = microphone;
    } catch (cause) {
      if (active.current === call) finish(microphoneErrorMessage(cause));
      return;
    }

    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${location.host}/ws/call`);
    call.socket = socket;

    socket.onmessage = (event: MessageEvent<string>) => {
      if (active.current !== call) return;
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === 'ready') {
        ready = true;
        setStatus('listening');
      } else if (message.type === 'customer') {
        setLines((current) => updateLines(current, message.turn, message.text, message.final));
      } else {
        finish(message.message);
      }
    };
    socket.onclose = () => {
      if (active.current === call) finish('The call was disconnected. Please start it again.');
    };
  }

  function end() {
    const socket = active.current?.socket;
    const message: ClientMessage = { type: 'end' };
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    finish();
  }

  // Release the microphone if the page component goes away.
  useEffect(
    () => () => {
      active.current?.microphone?.stop();
      active.current?.socket?.close();
      active.current = null;
    },
    [],
  );

  return { status, lines, error, start, end };
}

// Updates the line for this turn, or adds one if the turn is new.
function updateLines(lines: TranscriptLine[], turn: number, text: string, final: boolean) {
  const existing = lines.find((line) => line.turn === turn);
  if (existing) return lines.map((line) => (line === existing ? { ...line, text, final } : line));
  return [...lines, { turn, text, final, time: new Date().toLocaleTimeString() }];
}
