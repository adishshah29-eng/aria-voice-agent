import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS } from '../shared/settings.ts';
import { languageNote, speaksHindi } from './persona.ts';

const repliesIn = (said: string) => languageNote(said, DEFAULT_SETTINGS).match(/whole reply in (\S+?)[.:]? /)?.[1];

test('one Hindi-script name in an English sentence still gets an English reply', () => {
  for (const said of ['Can you talk in गुजराती', 'I want to talk to प्रिया please']) {
    assert.equal(repliesIn(said), 'English', said);
    assert.equal(speaksHindi(said, 'auto'), false, said);
  }
});

test('one everyday Hindi word still means Hinglish', () => {
  assert.equal(speaksHindi('मेरा order cancel please', 'auto'), true);
  assert.notEqual(repliesIn('मेरा order cancel please'), 'English. Do');
});
