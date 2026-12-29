import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isUnfinished, isWholeQuestion, joinParts, requestedLanguage, spokenDigits, type SpokenLanguage } from './spoken.ts';

const check = (expected: SpokenLanguage | null, ...messages: string[]) => {
  for (const message of messages) assert.equal(requestedLanguage(message), expected, message);
};

test('hears which language a customer asks for', () => {
  check('hindi', 'Talk in हिंदी.', 'Can you speak in Hindi?', 'Hindi please.', 'हिन्दी में बात करो', 'मुझसे Hindi में बात कीजिए');
  check('english', 'Please speak English', 'In English, please.', 'English में बताइए', 'अंग्रेज़ी में बात करें', 'Switch back to English');
  check('hinglish', 'Talk in Hinglish', 'You can speak Hindi and English mixed');
});

test('understands which language they do not want', () => {
  check('hindi', "I don't understand English", 'मुझे English नहीं आती', 'English में बात मत करो', "Don't speak English, speak Hindi", 'English नहीं, Hindi में बात करो');
  check('english', "I don't speak Hindi.", 'Speak English, not Hindi', 'Please stop speaking in Hindi');
});

test('ignores messages that ask for no language', () => {
  check(null, 'Hello,', 'Where is my order?', 'Is the label in English?', 'मेरा order कहाँ है?', 'Can I talk to a human?', 'मुझे बात करनी है');
});

test('waits for the rest of an unfinished sentence', () => {
  const unfinished = ['I want to know if I can', 'My order ID is', 'My order ID is o r d one.', 'ORD', 'ORD one zero', 'I want to return it because', 'मुझे अपना', 'मेरा order late है और'];
  for (const said of unfinished) assert.equal(isUnfinished(said), true, said);
});

test('does not wait after a finished sentence', () => {
  const finished = ['Where is my order?', 'Where is my order', 'ORD one zero three', 'one one seven seven', 'Yes.', 'Cancel it.', 'I want to know if I can return it', 'मेरा order कब आएगा', 'What is my order ID?', 'ORD 103, four three two one', 'Can I?'];
  for (const said of finished) assert.equal(isUnfinished(said), false, said);
});

test('does not count the "four" in "last four digits"', () => {
  assert.equal(spokenDigits('the last four digits are one one seven seven'), '1177');
  assert.equal(spokenDigits('last 4 digits of my number are 4321'), '4321');
  assert.equal(spokenDigits('four three two one'), '4321');
});

test('knows a whole question from half of one', () => {
  for (const said of ['When will I get my refund?', 'मेरा order कब आएगा?']) assert.equal(isWholeQuestion(said), true, said);
  for (const said of ['When will I get my refund', 'Can I?', 'I want to know if I can?', 'What if my order ID is?']) assert.equal(isWholeQuestion(said), false, said);
});

test('joins the two parts of a paused sentence', () => {
  assert.equal(joinParts('I want to know if I can', 'return a cream.'), 'I want to know if I can return a cream.');
  assert.equal(joinParts('Where is my order?', 'Where is my order, please?'), 'Where is my order, please?');
  assert.equal(joinParts('', 'Hello.'), 'Hello.');
});
