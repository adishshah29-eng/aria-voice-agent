import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS } from '../shared/settings.ts';
import type { TranscriptEntry } from '../shared/types.ts';
import { buildRecord, languageSpoken } from './records.ts';

const time = '2026-12-28T10:00:00.000Z';
const said = (text: string): TranscriptEntry => ({ time, speaker: 'customer', text });
const used = (tool: string): TranscriptEntry => ({ time, speaker: 'tool', tool, result: {} });
const summary = {
  customer_intent: 'CANCEL_ORDER',
  resolution_status: 'RESOLVED',
  customer_sentiment: 'NEUTRAL',
  call_summary: 'The customer cancelled their order.',
};
const call = (transcript: TranscriptEntry[]) => ({
  startedAt: 0,
  transcript,
  orderId: 'ORD-103',
  verified: true,
  settings: { ...DEFAULT_SETTINGS, speed: 1.2 },
});

test('builds the record in the format from the brief', () => {
  const transcript = [said('मेरा order cancel कर दो'), used('get_order_details'), used('cancel_order'), used('cancel_order')];
  assert.deepEqual(buildRecord(7, call(transcript), summary), {
    call_id: 'CALL-0007',
    customer_intent: 'CANCEL_ORDER',
    order_id: 'ORD-103',
    customer_verified: true,
    resolution_status: 'RESOLVED',
    tools_used: ['get_order_details', 'cancel_order'],
    handed_off_to_human: false,
    language: 'Hinglish',
    customer_sentiment: 'NEUTRAL',
    voice_settings: { speed: 1.2, tone: 'friendly', reply_length: 'short' },
    call_summary: 'The customer cancelled their order.',
  });
});

test('a transfer counts as handed off, whatever the summary says', () => {
  const record = buildRecord(1, call([said('hi'), used('transfer_to_human')]), summary);
  assert.deepEqual([record.handed_off_to_human, record.resolution_status], [true, 'HANDED_OFF']);
});

test('keeps the facts when the summary fails', () => {
  const record = buildRecord(1, call([said('hi')]), null);
  assert.deepEqual([record.order_id, record.customer_intent], ['ORD-103', 'UNKNOWN']);
});

test('tells English, Hindi and Hinglish apart', () => {
  assert.equal(languageSpoken([said('Hi this is आदेश, where is my order please, it was due today')]), 'English');
  assert.equal(languageSpoken([said('मुझे पैसे वापस चाहिए')]), 'Hindi');
  assert.equal(languageSpoken([said('मेरा order कहाँ है')]), 'Hinglish');
  assert.equal(languageSpoken([]), 'Unknown');
});
