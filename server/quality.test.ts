import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TranscriptEntry } from '../shared/types.ts';
import { facts, roughMoments, scoreFrom } from './quality.ts';

const time = '2026-12-28T10:00:00.000Z';
const aria = (text: string, responseMs: number | null = 900): TranscriptEntry => ({ time, speaker: 'aria', text, responseMs, interrupted: false });
const customer = (text: string): TranscriptEntry => ({ time, speaker: 'customer', text });
const transcript = [
  aria('Hi, how can I help?', null),
  customer('Is shipping free over 299?'),
  aria('Sure! Shipping is free over 299 rupees. Anything else?'),
  customer('And how long does it take?'),
  aria('It takes 3 to 5 business days.'),
];
const mistake = { line: 2, quote: 'Shipping is free over 299 rupees.', reason: 'It is 499.', type: 'accuracy', severity: 'serious' };
const request = (outcome: string, line = 2) => ({ wanted: 'shipping cost', outcome, line, reason: 'Because.' });
const helped = { requests: [request('answered')], problems: [] };
const score = (found = [] as (typeof mistake)[], view: Parameters<typeof scoreFrom>[1] = helped, call = transcript) => scoreFrom(found, view, call);

test('a good call gets full marks', () => {
  assert.deepEqual(score(), { total: 100, accuracy: 30, policy: 30, help: 25, smooth: 15, limit: null, mistakes: [] });
});

test('one serious mistake keeps the whole call at 50 or less', () => {
  const result = score([mistake])!;
  assert.deepEqual([result.accuracy, result.total, result.limit?.max], [0, 50, 50]);
  assert.equal(result.mistakes[0]?.quote, 'Shipping is free over 299 rupees.');
});

test('a small mistake only costs its own marks', () => {
  assert.equal(score([{ ...mistake, type: 'policy', severity: 'minor' }])!.total, 90);
});

test('a customer who got no help means 40 or less, even if everything said was true', () => {
  assert.equal(score([], { requests: [request('not_answered')], problems: [] })!.total, 40);
});

test('the more big problems, the lower the score', () => {
  const noHelp = { requests: [request('not_answered')], problems: [] };
  const second = { ...mistake, line: 4, quote: '', type: 'policy' };
  assert.equal(score([mistake], noHelp)!.total, 30);
  assert.equal(score([mistake, second])!.total, 30);
  assert.equal(score([mistake, second], noHelp)!.total, 10);
});

test('one of two requests failing means 70 or less', () => {
  assert.equal(score([], { requests: [request('answered'), request('not_answered', 4)], problems: [] })!.total, 70);
});

test('a failed request counts even if the reviewer points at the wrong line', () => {
  const result = score([], { requests: [request('not_answered', 99)], problems: [] })!;
  assert.deepEqual([result.help, result.mistakes[0]?.entry], [0, 4]);
});

test('misunderstanding the customer costs help marks', () => {
  const problems = [{ kind: 'misunderstood', line: 4, quote: 'It takes 3 to 5 business days.', reason: 'They asked about cost.' }];
  assert.equal(score([], { ...helped, problems })!.help, 15);
});

test('does not score a customer who left before Aria could help', () => {
  assert.equal(score([], { requests: [request('customer_left')], problems: [] }), null);
  assert.equal(score([], { requests: [], problems: [] }), null);
});

test('never blames Aria for a line she did not say', () => {
  for (const line of [1, 99, -1]) assert.equal(score([{ ...mistake, line }])!.total, 100);
});

test('replaces an invented quote with what Aria really said', () => {
  assert.equal(score([{ ...mistake, quote: 'Shipping is always free!' }])!.mistakes[0]?.quote, 'Sure! Shipping is free over 299 rupees. Anything else?');
});

test('tells the reviewers what really happened', () => {
  const tool = (result: Record<string, unknown>): TranscriptEntry => ({ time, speaker: 'tool', tool: 'cancel_order', result });
  assert.match(facts([aria('Your order is cancelled.')]), /cancelled on this call: no/);
  assert.match(facts([tool({ cancelled: false }), tool({ cancelled: true })]), /cancelled on this call: yes/);
});

test('notices slow replies, technical problems and repeated sentences', () => {
  const asks = 'Could you please give me your order ID now?';
  assert.deepEqual(roughMoments([aria('Hello.', 2500), aria('Hello.', 4500)]).map(({ lost }) => lost), [2, 5]);
  assert.equal(roughMoments([aria("Okay. Sorry, I'm having a small technical problem. Could you please say that again?")])[0]?.lost, 10);
  assert.equal(roughMoments([aria(asks), customer('Where is it?'), aria(asks)])[0]?.lost, 5);
  assert.deepEqual(roughMoments([aria(asks), customer('Can you repeat that?'), aria(asks)]), []);
});

test('marks never go below zero', () => {
  const call = [0, 1, 2, 3].map(() => aria('Hello.', 5000));
  assert.equal(score([], helped, call)!.smooth, 0);
});
