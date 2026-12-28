import type { CallDetails, CallRecord, QualityScore, TranscriptEntry } from '../shared/types.ts';
import { allInstructions, type Settings } from '../shared/settings.ts';
import { scoreCall } from './quality.ts';
import { saveCall } from './store.ts';
import { summarizeCall, type CallSummary } from './summary.ts';

export interface FinishedCall {
  startedAt: number;
  transcript: TranscriptEntry[];
  orderId: string | null;
  verified: boolean;
  settings: Settings;
}

// Saves the call straight away, then adds the summary and score, so if those
// fail the call itself is never lost.
export async function recordCall(id: number, call: FinishedCall) {
  const base = { startedAt: new Date(call.startedAt).toISOString(), endedAt: new Date().toISOString() };
  const details = (
    summaryState: CallDetails['summaryState'],
    summary: CallSummary | null = null,
    quality: QualityScore | null = null,
  ): CallDetails => ({
    ...base,
    summaryState,
    record: buildRecord(id, call, summary),
    quality,
    transcript: call.transcript,
  });

  await saveCall(id, details('pending'));
  const orNull = (step: string) => (error: unknown) => {
    console.error(`CALL ${id} could not be ${step}:`, error);
    return null;
  };
  const [summary, quality] = await Promise.all([
    summarizeCall(call.transcript).catch(orNull('summarized')),
    scoreCall(call.transcript, allInstructions(call.settings)).catch(orNull('scored')),
  ]);
  await saveCall(id, details(summary ? 'ready' : 'failed', summary, quality));
}

// Facts come from our own code. Only the judgement calls come from Gemini.
export function buildRecord(id: number, call: FinishedCall, summary: CallSummary | null): CallRecord {
  const toolsUsed = [...new Set(call.transcript.flatMap((entry) => (entry.speaker === 'tool' ? [entry.tool] : [])))];
  const handedOff = toolsUsed.includes('transfer_to_human');
  return {
    call_id: `CALL-${String(id).padStart(4, '0')}`,
    customer_intent: summary?.customer_intent ?? 'UNKNOWN',
    order_id: call.orderId,
    customer_verified: call.verified,
    resolution_status: handedOff ? 'HANDED_OFF' : (summary?.resolution_status ?? 'UNKNOWN'),
    tools_used: toolsUsed,
    handed_off_to_human: handedOff,
    language: languageSpoken(call.transcript),
    customer_sentiment: summary?.customer_sentiment ?? 'UNKNOWN',
    voice_settings: {
      speed: call.settings.speed,
      tone: call.settings.tone,
      reply_length: call.settings.replyLength,
    },
    call_summary: summary?.call_summary ?? '',
  };
}

// Deepgram writes Hindi words in Devanagari and English words in Latin letters,
// so counting them shows which language the customer spoke.
export function languageSpoken(transcript: TranscriptEntry[]): CallRecord['language'] {
  const said = transcript.flatMap((entry) => (entry.speaker === 'customer' ? [entry.text] : [])).join(' ');
  const hindi = said.match(/[\u0900-\u097F]+/g)?.length ?? 0;
  const english = said.match(/[a-z]+/gi)?.length ?? 0;
  if (hindi + english === 0) return 'Unknown';
  const share = hindi / (hindi + english);
  // Allows a stray word, such as an Indian name in an English call.
  if (share < 0.1) return 'English';
  if (share > 0.9) return 'Hindi';
  return 'Hinglish';
}
