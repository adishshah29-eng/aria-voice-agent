// Types used by both the server and the browser.

import type { Settings } from './settings.ts';

export interface HealthResponse {
  ok: boolean;
  // Whether each provider has a key set. Never the key itself.
  providers: { gemini: boolean; deepgram: boolean; sarvam: boolean };
}

export type OrderStatus = 'Processing' | 'Shipped' | 'Out for Delivery' | 'Delivered' | 'Cancelled';

export interface Order {
  id: string;
  customer: string;
  phoneLast4: string;
  items: string;
  price: number; // Rupees
  payment: 'Prepaid' | 'Cash on Delivery';
  status: OrderStatus;
  courier: string | null;
  trackingId: string | null;
  timing: string;
  daysSinceDelivery: number | null;
}

// What a human agent sees when Aria hands over a call.
export interface Handoff {
  customer: string;
  orderId: string | null;
  reason: string;
  summary: string;
}

// Audio is 16-bit mono in both directions, sent as binary messages.
export const MIC_SAMPLE_RATE = 16000; // browser to server
export const VOICE_SAMPLE_RATE = 24000; // server to browser

export type CallStatus = 'listening' | 'thinking' | 'speaking';

// Messages the browser sends as JSON.
export type ClientMessage =
  // Sent when the call opens and whenever the control panel changes.
  | { type: 'settings'; settings: Settings }
  | { type: 'end' }
  // The customer has now heard all of this reply.
  | { type: 'played'; reply: number };

export type ServerMessage =
  | { type: 'ready' }
  | { type: 'status'; status: CallStatus }
  // One customer turn. The text keeps updating until `final` is true.
  | { type: 'customer'; turn: number; text: string; final: boolean }
  // One of Aria's replies. The text grows as she speaks each sentence.
  // `responseMs` runs from the customer's last word to Aria's first audio.
  | { type: 'aria'; reply: number; text: string; responseMs: number | null; interrupted: boolean }
  // All audio for this reply has been sent. The browser answers with `played`.
  | { type: 'reply-sent'; reply: number }
  // An order has changed, so the page should show all of them again.
  | { type: 'orders'; orders: Order[] }
  | { type: 'handoff'; handoff: Handoff }
  // The customer interrupted: stop playing immediately.
  | { type: 'stop-audio' }
  // Aria ended the call herself.
  | { type: 'ended'; message: string }
  | { type: 'error'; message: string };
