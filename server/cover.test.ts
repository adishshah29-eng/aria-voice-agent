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

test('does not open twice after filling a silence', async () => {
  const slow = (...pieces: string[]) => listen(coverSlowStart(reply(60, ...pieces), 'Okay.', 15));
  assert.equal(await slow('No worries! Do you need help with anything else today?'), 'Okay. Do you need help with anything else today?');
  assert.equal(await slow('No wor', 'ries', '! Happy to', ' help! What can', ' I do?'), 'Okay. What can I do?');
  assert.equal(await slow('Sure, it is free.', ' Anything else?'), 'Okay. It is free. Anything else?');
  assert.equal(await slow('ज़रूर! आपका order Processing में है।'), 'Okay. आपका order Processing में है।');
});

test('keeps openers that are the whole answer, and words that only look like one', async () => {
  const slow = (...pieces: string[]) => listen(coverSlowStart(reply(60, ...pieces), 'Okay.', 15));
  assert.equal(await slow('No worries!'), 'Okay. No worries!');
  assert.equal(await slow('Great question about shipping. It is free.'), 'Okay. Great question about shipping. It is free.');
  assert.equal(await slow('No, it cannot be cancelled.'), 'Okay. No, it cannot be cancelled.');
  assert.equal(await slow('It costs', ' 50 rupees'), 'Okay. It costs 50 rupees');
});

test('never sounds cheerful before bad news', async () => {
  const quick = (...pieces: string[]) => listen(coverSlowStart(reply(1, ...pieces), 'Okay.', 300));
  assert.equal(await quick('No worries! ', "I'm sorry, but it can't be returned."), "I'm sorry, but it can't be returned.");
  assert.equal(await quick('ज़रूर! ', 'माफ़ कीजिए, यह return नहीं हो सकता।'), 'माफ़ कीजिए, यह return नहीं हो सकता।');
  assert.equal(await quick('Happy to help! ', 'Shipping is 50 rupees.'), 'Happy to help! Shipping is 50 rupees.');
  assert.equal(await quick('No worries!'), 'No worries!');
});
