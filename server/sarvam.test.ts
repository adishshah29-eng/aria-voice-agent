import assert from 'node:assert/strict';
import { test } from 'node:test';
import { synthesize } from './sarvam.ts';

const style = { voice: 'simran_enhi_customer', speed: 1 } as Parameters<typeof synthesize>[1];

test('asks again when the voice service never answers', async (t) => {
  let asked = 0;
  t.mock.method(globalThis, 'fetch', (_url: string, { signal }: RequestInit) => {
    asked++;
    if (asked > 1) return Promise.resolve(new Response('sound'));
    return new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)));
  });
  let heard = '';
  for await (const chunk of await synthesize('This sentence is longer than forty characters.', style, new AbortController().signal)) {
    heard += Buffer.from(chunk).toString();
  }
  assert.deepEqual([heard, asked], ['sound', 2]);
});
