import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../../shared/settings.ts';
import type { CallStatus, ClientMessage, Handoff, Order, ServerMessage } from '../../shared/types.ts';
import { microphoneErrorMessage, openMicrophone, type Microphone } from './microphone.ts';
import { createPlayer, type Player } from './player.ts';
import { toolLabel } from './toolLabel.ts';

export type PageStatus = 'idle' | 'permission' | 'connecting' | CallStatus;

export interface TranscriptLine {
  id: string;
  speaker: 'customer' | 'aria' | 'tool';
  text: string;
  time: string;
  interim?: boolean; // The customer is still talking.
  interrupted?: boolean; // The customer cut Aria off here.
  responseMs?: number | null;
}

interface ActiveCall {
  player: Player;
  microphone?: Microphone;
  socket?: WebSocket;
  id?: number; // The number it will be saved under.
  watch?: number; // The timer that notices a lost connection.
}

// Waits for typing or dragging to pause before sending new settings.
const SETTINGS_DELAY_MS = 300;

// The server sends something every 4 seconds, so this long without a word means it is gone.
const LOST_AFTER_MS = 12_000;

// Owns one call at a time: the microphone, Aria's voice, the server connection and the transcript.
export function useCall(settings: Settings, onOrders: (orders: Order[]) => void, onSaved: (callId: number) => void) {
  const [status, setStatus] = useState<PageStatus>('idle');
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The current call. Events from any older call are ignored.
  const active = useRef<ActiveCall | null>(null);
  const latestSettings = useRef(settings);

  // Changes made during a call apply from Aria's next reply.
  useEffect(() => {
    latestSettings.current = settings;
    const timer = setTimeout(() => {
      const socket = active.current?.socket;
      if (socket) tell(socket, { type: 'settings', settings });
    }, SETTINGS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings]);

  function release() {
    const call = active.current;
    active.current = null;
    clearInterval(call?.watch);
    call?.microphone?.stop();
    call?.player.close();
    call?.socket?.close();
  }

  function finish(message?: string) {
    const id = active.current?.id;
    release();
    if (id !== undefined) onSaved(id);
    setStatus('idle');
    if (message) setError(message);
  }

  async function start() {
    if (active.current) return;
    // Browsers only allow sound that starts from a click, so the player is made here.
    const call: ActiveCall = { player: createPlayer() };
    active.current = call;
    setStatus('permission');
    setMuted(false);
    setLines([]);
    setHandoff(null);
    setNotice(null);
    setError(null);

    let ready = false;
    try {
      const microphone = await openMicrophone({
        onAudio: (pcm) => {
          if (ready && call.socket?.readyState === WebSocket.OPEN) call.socket.send(pcm);
        },
        onLost: () => {
          if (active.current === call) finish('Your microphone was disconnected. Check it, then start the call again.');
        },
        onMuted: (isMuted) => {
          if (active.current === call) setMuted(isMuted);
        },
      });
      // The customer may have pressed End Call while the permission box was open.
      if (active.current !== call) return microphone.stop();
      call.microphone = microphone;
    } catch (cause) {
      if (active.current === call) finish(microphoneErrorMessage(cause));
      return;
    }

    setStatus('connecting');
    const lost = () =>
      finish(
        ready
          ? 'The connection to Aria was lost. Check your internet, then start the call again.'
          : 'Aria could not be reached. Check your internet, then try again in a moment.',
      );
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${location.host}/ws/call`);
    socket.binaryType = 'arraybuffer';
    call.socket = socket;

    socket.onopen = () => tell(socket, { type: 'settings', settings: latestSettings.current });
    let lastMessageAt = Date.now();
    call.watch = window.setInterval(() => {
      if (active.current === call && Date.now() - lastMessageAt > LOST_AFTER_MS) lost();
    }, 1000);
    socket.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      if (active.current !== call) return;
      lastMessageAt = Date.now();
      if (typeof event.data !== 'string') {
        call.player.play(event.data);
        return;
      }
      const message = JSON.parse(event.data) as ServerMessage;
      switch (message.type) {
        case 'ready':
          ready = true;
          break;
        case 'call-id':
          call.id = message.callId;
          break;
        case 'status':
          setStatus(message.status);
          break;
        case 'customer': {
          const { turn, text, final } = message;
          setLines((current) => updateLines(current, { id: `customer-${turn}`, speaker: 'customer', text, interim: !final }));
          break;
        }
        case 'aria': {
          const { reply, text, responseMs, interrupted } = message;
          setLines((current) => updateLines(current, { id: `aria-${reply}`, speaker: 'aria', text, responseMs, interrupted }));
          break;
        }
        case 'tool': {
          const text = toolLabel(message.tool, message.result);
          setLines((current) => updateLines(current, { id: `tool-${current.length}`, speaker: 'tool', text }));
          break;
        }
        case 'orders':
          onOrders(message.orders);
          break;
        case 'handoff':
          setHandoff(message.handoff);
          break;
        case 'reply-sent':
          call.player.onceFinished(() => tell(socket, { type: 'played', reply: message.reply }));
          break;
        case 'stop-audio':
          call.player.stop();
          break;
        case 'ended':
          setNotice(message.message);
          finish();
          break;
        case 'error':
          finish(message.message);
          break;
      }
    };
    socket.onclose = () => {
      if (active.current === call) lost();
    };
  }

  function end() {
    const socket = active.current?.socket;
    if (socket) tell(socket, { type: 'end' });
    finish();
  }

  // Release the microphone if the page component goes away.
  useEffect(() => release, []);

  const voiceLevel = () => active.current?.player.level() ?? 0;

  return { status, lines, handoff, notice, muted, error, start, end, voiceLevel };
}

function tell(socket: WebSocket, message: ClientMessage) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

// Updates the line with this id, or adds it if it is new.
function updateLines(lines: TranscriptLine[], update: Omit<TranscriptLine, 'time'>): TranscriptLine[] {
  if (lines.some((line) => line.id === update.id)) {
    return lines.map((line) => (line.id === update.id ? { ...line, ...update } : line));
  }
  return [...lines, { ...update, time: new Date().toLocaleTimeString() }];
}
