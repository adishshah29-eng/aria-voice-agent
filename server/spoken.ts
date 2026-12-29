// Turns what people say into what our code can check.

const NUMBER_WORDS: Record<string, string> = {
  zero: '0', oh: '0', o: '0', one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9',
  शून्य: '0', ज़ीरो: '0', जीरो: '0', एक: '1', दो: '2', तीन: '3', चार: '4', पांच: '5', पाँच: '5',
  छह: '6', छः: '6', छे: '6', सात: '7', आठ: '8', नौ: '9',
};
const REPEATS: Record<string, number> = { double: 2, triple: 3, डबल: 2, ट्रिपल: 3 };

// "O R D" spelled out, whose "O" would otherwise be heard as a zero.
const SPELLED_ORD = /\bo[\s.\-]*r[\s.\-]*d\b[\s.\-]*|ord(?=\d)/gi;

// The "four" in "the last four digits are" is not one of the digits.
const LAST_FOUR = /(last|आखिरी|आख़िरी|लास्ट)\s+(four|4|चार)(?=\s+(digits?|numbers?|अंक|नंबर|of|are|is)(\s|$|[.,]))/gi;

// "one one double seven" -> "1177"
export function spokenDigits(text: string): string {
  let digits = '';
  let repeat = 1;
  for (const word of text.normalize('NFC').replace(SPELLED_ORD, ' ').replace(LAST_FOUR, ' ').toLowerCase().split(/[\s,.\-–]+/)) {
    if (word in REPEATS) {
      repeat = REPEATS[word]!;
      continue;
    }
    // Devanagari digits run from ० (U+0966) to ९.
    const number = NUMBER_WORDS[word] ?? word.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/\D/g, '');
    digits += number.repeat(repeat);
    repeat = 1;
  }
  return digits;
}

// Words people say in English around a number, whatever language they are speaking.
const NUMBER_LABELS = new Set(['ord', 'order', 'id', 'number', 'phone', 'digits', 'last']);

// Whether a message is just an order ID or phone digits.
export const isOnlyNumbers = (text: string) =>
  text.replace(SPELLED_ORD, ' ').toLowerCase().split(/[\s,.\-–]+/)
    .every((word) => /^[\d०-९]*$/.test(word) || word in NUMBER_WORDS || word in REPEATS || NUMBER_LABELS.has(word) || /^ord\d+$/.test(word));

// "o r d one zero three", "ORD 103" and "103" all become "ORD-103".
export function spokenOrderId(text: string): string | null {
  const digits = spokenDigits(text);
  return digits.length === 3 ? `ORD-${digits}` : null;
}

// A question is not a yes either.
const NO = /\?|\b(no|not|nope|don'?t|do not|never|wait|stop|hold on)\b|नहीं|नही|मत|रुक|ठहर/i;
const YES = /\b(yes|yeah|yep|yup|sure|confirm(ed)?|correct|right|go ahead|please do|cancel|ok|okay|haan|ha|ji)\b|हाँ|हां|जी|बिल्कुल|ठीक|सही|कर द|कर दो|कैंसल|कैंसिल/i;

// Anything doubtful counts as "no", so an order is never cancelled by mistake.
export const isClearYes = (text: string) => YES.test(text) && !NO.test(text);

// Whether one of Aria's sentences asks to confirm a cancellation. A question with
// two options, or with a "not" in it, does not count, because a yes to it is unclear.
export const asksToCancel = (text: string) =>
  (text.match(/[^.!?।]+\?/g) ?? []).some(
    (question) => /cancel|कैंसल|कैंसिल|रद्द/i.test(question) && !/\b(or|not)\b|n['’]t\b|(^|\s)(या|नहीं|मत)(?=\s|\?)/i.test(question),
  );

// Words and phrases that nobody ends a sentence with, so more must be coming.
const UNFINISHED = [
  /\b(and|or|but|because|if|whether|the|an?|my|your|to|of|for|with|from|about)$/i,
  /\b(if|whether|that|when) (i|you|we|it)( (can|could|should|will|would|is|am|are))?$/i,
  /\b(id|number|digits|name|problem|question)( (is|are))$/i,
  /\b(i want|i need|i would like|i'd like|can you|can i|could you|i am|i'm)$/i,
  /(^|\s)(और|या|लेकिन|क्योंकि|अगर|कि|मेरा|मेरी|मेरे|मुझे|अपना|अपनी|अपने|के)$/,
];

// Whether the customer seems to have paused in the middle of a sentence, as in
// "I want to know if I can" or "My order ID is ORD one".
export function isUnfinished(said: string): boolean {
  const text = said.normalize('NFC').trim();
  if (/\?$/.test(text)) return false;
  const words = text.replace(/[\s.,!।…-]+$/, '');
  if (UNFINISHED.some((ending) => ending.test(words))) return true;
  // An order ID has 3 digits, so "ORD one zero" is only part of one.
  const lastOrd = [...words.matchAll(/\bo[\s.\-]*r[\s.\-]*d\b|\bord(?=\d)/gi)].at(-1);
  if (!lastOrd) return false;
  const after = words.slice(lastOrd.index + lastOrd[0].length);
  return isOnlyNumbers(after) && spokenDigits(after).length < 3;
}

// Whether this is a whole question, such as "When will I get my refund?"
export const isWholeQuestion = (said: string) => /\?\s*$/.test(said) && said.trim().split(/\s+/).length >= 4 && !isUnfinished(said.replace(/\?\s*$/, ''));

// Joins what a customer said before and after a pause. The second part
// sometimes repeats the first, because Deepgram sends the whole turn again.
export function joinParts(first: string, second: string) {
  const plain = (text: string) => text.toLowerCase().replace(/[\s.,!?।]+/g, ' ').trim();
  return first === '' || plain(second).startsWith(plain(first)) ? second : `${first} ${second}`;
}

export type SpokenLanguage = 'english' | 'hindi' | 'hinglish';
const LANGUAGE_NAMES: [SpokenLanguage, string][] = [
  ['hinglish', 'hinglish|हिंग्लिश'],
  ['hindi', 'hindi|हिंदी|हिन्दी'],
  ['english', 'english|इंग्लिश|अंग्रेज.?ी'],
];
const TALKING = /\b(talk(ing)?|speak(ing)?|reply|respond|answer|switch|change|continue|explain|use|prefer|understand|know)\b|बात|बोल|बता|जवाब|समझ|आती|आता/i;
const ONLY_A_LANGUAGE = new RegExp(`^\\W*((in|please|ok|okay|only)\\W+)*(${LANGUAGE_NAMES.map(([, names]) => names).join('|')})([\\s,]+(में|please|only|प्लीज़|प्लीज))*[\\s.,!?।]*$`, 'i');

// The language a customer asks for, as in "talk in Hindi" or "मुझे English नहीं आती".
// Returns null if they only mention a language, as in "is the label in English?".
export function requestedLanguage(said: string): SpokenLanguage | null {
  const text = said.normalize('NFC');
  if (!TALKING.test(text) && !ONLY_A_LANGUAGE.test(text)) return null;
  const named = LANGUAGE_NAMES.filter(([, names]) => new RegExp(names, 'i').test(text));
  const wanted = named.filter(([, names]) => {
    const before = new RegExp(`(\\bnot|n['’]?t|\\bstop|instead of)\\s+([^\\s,.]+\\s+){0,3}(${names})`, 'i');
    const after = new RegExp(`(${names})\\s+([^\\s,.]+\\s+){0,3}(नहीं|नही|मत)`, 'i');
    return !before.test(text) && !after.test(text);
  });
  if (wanted.length > 1) return 'hinglish'; // "Mix Hindi and English."
  if (wanted[0]) return wanted[0][0];
  // They only said which language they do not want.
  if (named.length !== 1) return null;
  return named[0]![0] === 'english' ? 'hindi' : 'english';
}
