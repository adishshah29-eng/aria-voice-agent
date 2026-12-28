// Types used by both the server and the browser.

export interface HealthResponse {
  ok: boolean;
  // Whether each provider has a key set. Never the key itself.
  providers: { gemini: boolean; deepgram: boolean; sarvam: boolean };
}

// The microphone audio format sent from the browser to the server.
export const MIC_SAMPLE_RATE = 16000;

// Messages the browser sends as JSON. Microphone audio is sent as binary instead.
export type ClientMessage = { type: 'end' };

export type ServerMessage =
  | { type: 'ready' }
  // One customer turn. The text keeps updating until `final` is true.
  | { type: 'customer'; turn: number; text: string; final: boolean }
  | { type: 'error'; message: string };
