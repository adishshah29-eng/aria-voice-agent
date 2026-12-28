import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stopIfStalled } from './stall.ts';

async function* stream(pauses: number[]) {
  for (const pause of pauses) {
    await new Promise((resolve) => setTimeout(resolve, pause));
    yield pause;
  }
}

test('passes a healthy stream through unchanged', async () => {
  const received: number[] = [];
  for await (const item of stopIfStalled(stream([1, 5, 1]), 'Test', 500)) received.push(item);
  assert.deepEqual(received, [1, 5, 1]);
});

test('gives up when a stream stops halfway', async () => {
  const received: number[] = [];
  await assert.rejects(async () => {
    for await (const item of stopIfStalled(stream([1, 400]), 'Test', 50)) received.push(item);
  }, /Test stopped halfway/);
  assert.deepEqual(received, [1]);
});
