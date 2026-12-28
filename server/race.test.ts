import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstAnswer } from './race.ts';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('the first answer wins and slower tries are stopped', async () => {
  let slowOne: AbortSignal | undefined;
  let winner: AbortSignal | undefined;
  const answer = await firstAnswer(
    [
      { afterMs: 0, run: (signal) => ((slowOne = signal), new Promise(() => {})) },
      { afterMs: 20, run: async (signal) => ((winner = signal), 'second') },
    ],
    1000,
  );
  assert.equal(answer, 'second');
  assert.equal(slowOne?.aborted, true);
  assert.equal(winner?.aborted, false, 'its answer is still being read');
});

test('a failure starts the next try at once', async () => {
  const startedAt = Date.now();
  const fail = () => Promise.reject(new Error('busy'));
  const answer = await firstAnswer([{ afterMs: 0, run: fail }, { afterMs: 5000, run: fail }, { afterMs: 9000, run: async () => 'third' }], 9999);
  assert.equal(answer, 'third');
  assert.ok(Date.now() - startedAt < 1000);
});

test('does not start tries that are not needed', async () => {
  let started = 0;
  await firstAnswer([{ afterMs: 0, run: async () => 'quick' }, { afterMs: 20, run: async () => String(started++) }], 1000);
  await wait(40);
  assert.equal(started, 0);
});

test('fails when every try fails, or when time runs out', async () => {
  await assert.rejects(firstAnswer([{ afterMs: 0, run: () => Promise.reject(new Error('busy')) }], 1000), /busy/);
  await assert.rejects(firstAnswer([{ afterMs: 0, run: () => new Promise(() => {}) }], 20), /No answer in time/);
});
