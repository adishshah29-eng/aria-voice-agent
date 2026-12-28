import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestedLanguage, type SpokenLanguage } from './spoken.ts';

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
