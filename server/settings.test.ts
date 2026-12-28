import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanSettings, DEFAULT_SETTINGS, MAX_INSTRUCTIONS } from '../shared/settings.ts';
import { languageNote, speaksHindi, systemPrompt } from './persona.ts';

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

test('limits how long custom instructions can be', () => {
  assert.equal(cleanSettings({ instructions: 'x'.repeat(9999) }).instructions.length, MAX_INSTRUCTIONS);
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
