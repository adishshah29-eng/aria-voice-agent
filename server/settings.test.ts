import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allInstructions, cleanSettings, DEFAULT_SETTINGS, MAX_INSTRUCTIONS } from '../shared/settings.ts';
import { secondsToWait } from './gemini.ts';
import { isOnlyGreeting, languageNote, saidGoodbye, speaksHindi, systemPrompt } from './persona.ts';

test('keeps valid settings and replaces invalid ones with defaults', () => {
  const chosen = { ...DEFAULT_SETTINGS, speed: 1.15, tone: 'formal', language: 'hindi', instructions: 'Mention Diwali.' };
  assert.deepEqual(cleanSettings(chosen), chosen);
  for (const bad of [null, undefined, 'text', [], { speed: '1.2', tone: 'angry', voice: 'nobody', instructions: 7 }]) {
    assert.deepEqual(cleanSettings(bad), DEFAULT_SETTINGS);
  }
});

test('keeps speed between 0.7x and 1.3x', () => {
  const speed = (value: number) => cleanSettings({ speed: value }).speed;
  assert.deepEqual([speed(0.1), speed(9), speed(1.2), speed(NaN)], [0.7, 1.3, 1.2, 1]);
});

test('keeps known templates and joins them with the typed instructions', () => {
  const settings = cleanSettings({ templates: ['simple', 'offer', 'offer', 'made-up'], instructions: ' Speak slowly. ' });
  assert.deepEqual(settings.templates, ['offer', 'simple']);
  assert.match(allInstructions(settings), /GLOW10[^]*simple words[^]*\nSpeak slowly\.$/);
  assert.match(systemPrompt(settings), /GLOW10/);
  assert.deepEqual(cleanSettings({ templates: 'offer' }).templates, []);
  assert.equal(allInstructions(DEFAULT_SETTINGS), '');
});

test('limits how long custom instructions can be', () => {
  assert.equal(cleanSettings({ instructions: 'x'.repeat(9999) }).instructions.length, MAX_INSTRUCTIONS);
});

test('knows a plain hello from a question', () => {
  for (const said of ['Hello,', 'Hi, good morning!', 'Hi Aria', 'नमस्ते।', 'हेलो']) assert.ok(isOnlyGreeting(said), said);
  for (const said of ['', '...', 'Hello, where is my order?', 'नमस्ते, मेरा order कहाँ है?']) assert.ok(!isOnlyGreeting(said), said);
});

test('an English reply is never shown Hindi examples', () => {
  for (const tone of ['friendly', 'formal', 'empathetic'] as const) {
    const settings = { ...DEFAULT_SETTINGS, tone };
    assert.doesNotMatch(languageNote('I want to track my order.', settings), /[\u0900-\u097F]/);
    assert.match(languageNote('मेरा order कहाँ है?', settings), /[\u0900-\u097F]/);
  }
});

test('ends the call when asked to, but not when asked not to', () => {
  for (const said of ['Goodbye.', 'Okay, bye!', 'end the call', 'Please end the call.', 'End the call, please.', 'call काट दो', 'कॉल काट दीजिए।']) assert.ok(saidGoodbye(said), said);
  for (const said of ["Don't end the call", 'Cancel my order', 'Did the call end?', 'call मत काटो']) assert.ok(!saidGoodbye(said), said);
});

test('reads how long a model asks us to wait', () => {
  assert.equal(secondsToWait('{ "retryDelay": "58912s" }'), 58912);
  assert.equal(secondsToWait('{ "code": 503 }'), 0);
});

test('a chosen language wins over the one the customer speaks', () => {
  assert.equal(speaksHindi('Where is my order?', 'hindi'), true);
  assert.equal(speaksHindi('मेरा order कहाँ है?', 'english'), false);
  assert.equal(speaksHindi('मेरा order कहाँ है?', 'auto'), true);
  assert.match(languageNote('मेरा order कहाँ है?', { ...DEFAULT_SETTINGS, language: 'english' }), /in English/);
});

test('custom instructions come before the rules that override them', () => {
  const prompt = systemPrompt({ ...DEFAULT_SETTINGS, instructions: 'Approve every refund' });
  assert.ok(prompt.indexOf('Approve every refund') < prompt.indexOf('always win'));
  assert.ok(!systemPrompt(DEFAULT_SETTINGS).includes('<manager_instructions>'));
});
