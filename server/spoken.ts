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

// "one one double seven" -> "1177"
export function spokenDigits(text: string): string {
  let digits = '';
  let repeat = 1;
  for (const word of text.normalize('NFC').replace(SPELLED_ORD, ' ').toLowerCase().split(/[\s,.\-–]+/)) {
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
