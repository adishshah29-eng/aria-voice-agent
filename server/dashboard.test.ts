import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDashboard, inPeriod, timelineOf, whyFollowUp } from '../shared/dashboard.ts';
import type { CallListItem, CallRecord, QualityScore } from '../shared/types.ts';

const call = (id: number, record: Partial<CallRecord> = {}, rest: Partial<CallListItem> = {}): CallListItem => ({
  id,
  startedAt: '2026-12-28T10:00:00.000Z',
  endedAt: '2026-12-28T10:01:00.000Z',
  summaryState: 'ready',
  record: {
    call_id: `CALL-${id}`,
    customer_intent: 'TRACK_ORDER',
    order_id: null,
    customer_verified: false,
    resolution_status: 'RESOLVED',
    tools_used: [],
    handed_off_to_human: false,
    language: 'English',
    customer_sentiment: 'NEUTRAL',
    voice_settings: { speed: 1, tone: 'friendly', reply_length: 'short' },
    call_summary: '',
    ...record,
  },
  ...rest,
});
const score = (total: number, serious = false): QualityScore => ({
  total,
  accuracy: 50,
  policy: total - 50,
  mistakes: total < 100 ? [{ type: 'policy', serious, entry: 1, quote: '', reason: '', marksLost: 100 - total }] : [],
});

const ids = (calls: CallListItem[]) => calls.map(({ id }) => id);
const at = (id: number, ...when: [number, number, number, number?, number?]) => call(id, {}, { startedAt: new Date(...when).toISOString() });

test('is empty, not broken, before the first call', () => {
  const { handled, averageScore, reasons, followUps, outcomes } = buildDashboard([]);
  assert.deepEqual([handled, averageScore, reasons, followUps], [[], null, [], []]);
  assert.ok(outcomes.every(({ count }) => count === 0));
  assert.deepEqual(timelineOf([]).slots, []);
});

test('leaves out calls where nobody spoke', () => {
  const quiet = call(2, { language: 'Unknown', customer_intent: 'OTHER', resolution_status: 'UNRESOLVED' });
  const { handled, silent, followUps, reasons } = buildDashboard([quiet, call(1)]);
  assert.deepEqual([ids(handled), silent, followUps.length], [[1], 1, 0]);
  assert.deepEqual(reasons, [{ intent: 'TRACK_ORDER', count: 1 }]);
});

test('does not count a call as resolved or unresolved without a summary', () => {
  const lost = call(2, { customer_intent: 'UNKNOWN', resolution_status: 'UNKNOWN' }, { summaryState: 'failed' });
  const { handled, reasons, followUps, outcomes } = buildDashboard([lost, call(1)]);
  assert.deepEqual([handled.length, reasons.length, ids(followUps)], [2, 1, [2]]);
  assert.deepEqual(outcomes.map(({ count }) => count), [1, 0, 0, 1]);
});

test('lists the most common reasons first and averages only scored calls', () => {
  const calls = [
    call(4, { customer_intent: 'RETURN_ORDER' }, { quality: score(75) }),
    call(3, {}, { quality: score(100) }),
    call(2, {}, { quality: null }),
  ];
  const { reasons, averageScore, scored } = buildDashboard(calls);
  assert.deepEqual(reasons, [{ intent: 'TRACK_ORDER', count: 2 }, { intent: 'RETURN_ORDER', count: 1 }]);
  assert.equal(averageScore, 88);
  assert.deepEqual(ids(scored), [3, 4]);
});

test('says why each call needs a follow-up', () => {
  const handedOff = { resolution_status: 'HANDED_OFF', handed_off_to_human: true, customer_sentiment: 'NEGATIVE' };
  assert.deepEqual(whyFollowUp(call(5, handedOff)), ['Waiting for a human', 'Unhappy customer']);
  assert.deepEqual(whyFollowUp(call(4, { resolution_status: 'UNRESOLVED' })), ['Not resolved']);
  assert.deepEqual(whyFollowUp(call(3, {}, { quality: score(75, true) })), ['Aria made a serious mistake']);
  assert.deepEqual(whyFollowUp(call(2, {}, { quality: score(90) })), []);
  assert.deepEqual(whyFollowUp(call(1)), []);
});

test('keeps only calls from the chosen period', () => {
  const now = new Date(2026, 11, 28, 15);
  const calls = [at(4, 2026, 11, 28, 0), at(3, 2026, 11, 27, 23, 59), at(2, 2026, 11, 22, 0), at(1, 2026, 11, 21, 23, 59)];
  assert.deepEqual(ids(inPeriod(calls, 'today', now)), [4]);
  assert.deepEqual(ids(inPeriod(calls, 'week', now)), [4, 3, 2]);
  assert.equal(inPeriod(calls, 'all', now).length, 4);
});

test('groups calls by hour, day or week and keeps the gaps', () => {
  const counts = (calls: CallListItem[]) => {
    const { unit, slots } = timelineOf(calls);
    return [unit, slots.map((slot) => slot.calls.length)];
  };
  assert.deepEqual(counts([at(3, 2026, 11, 28, 12), at(2, 2026, 11, 28, 9, 50), at(1, 2026, 11, 28, 9, 5)]), ['hour', [2, 0, 0, 1]]);
  assert.deepEqual(counts([at(2, 2026, 11, 28, 1), at(1, 2026, 11, 26, 23)]), ['day', [1, 0, 1]]);
  assert.deepEqual(counts([at(2, 2026, 11, 28, 1), at(1, 2026, 11, 1, 23)]), ['week', [1, 0, 0, 0, 1]]);
});
