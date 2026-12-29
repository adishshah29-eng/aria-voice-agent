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

// One line of a saved call: something said, or a tool Aria used.
export type TranscriptEntry =
  | { time: string; speaker: 'customer'; text: string }
  | { time: string; speaker: 'aria'; text: string; responseMs: number | null; interrupted: boolean }
  | { time: string; speaker: 'tool'; tool: string; result: Record<string, unknown> };

// The record of a call. The field names follow the brief.
export interface CallRecord {
  call_id: string;
  customer_intent: string;
  order_id: string | null;
  customer_verified: boolean;
  resolution_status: string;
  tools_used: string[];
  handed_off_to_human: boolean;
  language: 'English' | 'Hindi' | 'Hinglish' | 'Unknown';
  customer_sentiment: string;
  voice_settings: { speed: number; tone: string; reply_length: string };
  call_summary: string;
}

// Something Aria got wrong, with her own words as evidence.
export interface Mistake {
  type: 'accuracy' | 'policy' | 'help' | 'smooth';
  serious: boolean;
  entry: number; // Which transcript entry it was in.
  quote: string;
  reason: string;
  marksLost: number;
}

// How many marks each part of the quality score is worth.
export const MARKS = { accuracy: 30, policy: 30, help: 25, smooth: 15 } as const;

export interface QualityScore {
  total: number;
  accuracy: number;
  policy: number;
  // Missing on calls scored before these two were added, when accuracy and
  // policy were worth 50 each.
  help?: number;
  smooth?: number;
  // Set if a big problem kept the total down, whatever the marks add up to.
  limit?: { max: number; reason: string } | null;
  mistakes: Mistake[];
}

export type Grade = 'Good' | 'Needs work' | 'Poor';
export const gradeOf = (total: number): Grade => (total >= 85 ? 'Good' : total >= 60 ? 'Needs work' : 'Poor');

export interface CallDetails {
  startedAt: string;
  endedAt: string;
  // The summary is written after the call ends, so it arrives a little later.
  summaryState: 'pending' | 'ready' | 'failed';
  record: CallRecord;
  quality?: QualityScore | null; // Empty if the call could not be scored.
  transcript: TranscriptEntry[];
}

export type CallListItem = Omit<CallDetails, 'transcript'> & { id: number };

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
  // Sent every few seconds, so the page notices if the connection is lost.
  | { type: 'alive' }
  // The number this call will be saved under.
  | { type: 'call-id'; callId: number }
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
  // Aria has just used a tool, so the page can show it as it happens.
  | { type: 'tool'; tool: string; result: Record<string, unknown> }
  | { type: 'handoff'; handoff: Handoff }
  // The customer interrupted: stop playing immediately.
  | { type: 'stop-audio' }
  // Aria ended the call herself.
  | { type: 'ended'; message: string }
  | { type: 'error'; message: string };
