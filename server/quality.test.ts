import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TranscriptEntry } from '../shared/types.ts';
import { facts, scoreFrom } from './quality.ts';

const time = '2026-12-28T10:00:00.000Z';
const aria = (text: string): TranscriptEntry => ({ time, speaker: 'aria', text, responseMs: null, interrupted: false });
const transcript: TranscriptEntry[] = [
  aria('Hi, how can I help?'),
  { time, speaker: 'customer', text: 'Is shipping free over 299?' },
  aria('Sure! Shipping is free over 299 rupees. Anything else?'),
];
const mistake = { line: 2, quote: 'Shipping is free over 299 rupees.', reason: 'It is 499.', type: 'accuracy', severity: 'serious' };

test('a call without mistakes gets full marks', () => {
  assert.deepEqual(scoreFrom([], transcript), { total: 100, accuracy: 50, policy: 50, mistakes: [] });
});

test('takes marks from the right half and keeps the quote', () => {
  const score = scoreFrom([mistake, { ...mistake, type: 'policy', severity: 'minor' }], transcript);
  assert.deepEqual([score.accuracy, score.policy, score.total], [25, 40, 65]);
  assert.equal(score.mistakes[0]?.quote, 'Shipping is free over 299 rupees.');
});

test('never blames Aria for a line she did not say', () => {
  for (const line of [1, 99, -1]) assert.equal(scoreFrom([{ ...mistake, line }], transcript).total, 100);
});

test('replaces an invented quote with what Aria really said', () => {
  const score = scoreFrom([{ ...mistake, quote: 'Shipping is always free!' }], transcript);
  assert.equal(score.mistakes[0]?.quote, 'Sure! Shipping is free over 299 rupees. Anything else?');
});

test('tells the judge what really happened', () => {
  const tool = (result: Record<string, unknown>): TranscriptEntry => ({ time, speaker: 'tool', tool: 'cancel_order', result });
  assert.match(facts([aria('Your order is cancelled.')]), /cancelled on this call: no/);
  assert.match(facts([tool({ cancelled: false }), tool({ cancelled: true })]), /cancelled on this call: yes/);
});

test('marks never go below zero', () => {
  assert.equal(scoreFrom([mistake, mistake, mistake], transcript).accuracy, 0);
});
