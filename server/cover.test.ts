import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverSlowStart } from './cover.ts';

async function* reply(waitMs: number, ...pieces: string[]) {
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  yield* pieces;
}

async function listen(text: AsyncIterable<string>) {
  let heard = '';
  for await (const piece of text) heard += piece;
  return heard;
}

test('says nothing extra when the answer is quick', async () => {
  assert.equal(await listen(coverSlowStart(reply(1, 'Sure! ', 'It is free.'), 'One moment.', 300)), 'Sure! It is free.');
});

test('fills the silence when the answer is slow, even if a space came first', async () => {
  assert.equal(await listen(coverSlowStart(reply(80, 'It is free.'), 'One moment.', 20)), 'One moment. It is free.');
  async function* spaceThenAnswer() {
    yield ' ';
    yield* reply(80, 'Done.');
  }
  assert.equal(await listen(coverSlowStart(spaceThenAnswer(), 'One moment.', 20)), 'One moment. Done.');
});

test('passes on a failure', async () => {
  async function* broken(): AsyncGenerator<string> {
    throw new Error('Gemini is down');
  }
  await assert.rejects(() => listen(coverSlowStart(broken(), 'One moment.', 20)), /Gemini is down/);
});
