// Fills a slow start with a short line such as "One moment, let me check",
// so the customer is not left in silence. The real answer follows when it is ready.
export async function* coverSlowStart(text: AsyncIterable<string>, line: string, afterMs: number) {
  const pieces = text[Symbol.asyncIterator]();
  try {
    let next = pieces.next();
    // Spaces are not an answer yet, so keep waiting past them.
    const started = (async () => {
      while (true) {
        const piece = await next;
        if (piece.done || piece.value.trim()) return 'started' as const;
        next = pieces.next();
      }
    })();
    started.catch(() => {}); // Any failure is reported by the loop below.
    let timer: NodeJS.Timeout | undefined;
    const slow = new Promise<'slow'>((resolve) => (timer = setTimeout(() => resolve('slow'), afterMs)));
    const first = await Promise.race([started, slow]).finally(() => clearTimeout(timer));
    const answer = async function* () {
      for (let piece = await next; !piece.done; piece = await pieces.next()) yield piece.value;
    };
    if (first === 'slow') yield `${line} `;
    await started;
    yield* withoutOpeners(answer(), first === 'slow' ? 'always' : 'before bad news');
  } finally {
    pieces.return?.()?.catch(() => {});
  }
}

const OPENERS = new Set([
  'sure', 'sure thing', 'okay', 'ok', 'alright', 'all right', 'no worries', 'no problem', 'of course', 'certainly', 'absolutely',
  'happy to help', "i'm happy to help", 'great', 'got it', 'hi', 'hi there', 'hello', 'hello there',
  'ज़रूर', 'जरूर', 'बिल्कुल', 'कोई बात नहीं', 'जी', 'जी हाँ', 'जी ज़रूर', 'अवश्य', 'ठीक है', 'अच्छा', 'नमस्ते',
].map((opener) => opener.normalize('NFC')));
const LONGEST_OPENER = Math.max(...[...OPENERS].map((opener) => opener.length));

// Drops "Sure!" and "No worries!" from the start of an answer. After "Okay." has
// already filled the silence, a second opener sounds odd: "Okay. No worries!"
// Before bad news it always does: "No worries! I'm sorry, but we can't..."
async function* withoutOpeners(answer: AsyncIterable<string>, when: 'always' | 'before bad news') {
  let start = ''; // Held back until it is clear whether it is an opener.
  let dropped = '';
  let started = false;
  for await (const piece of answer) {
    if (started) {
      yield piece;
      continue;
    }
    start += piece;
    for (let phrase = firstPhrase(start); phrase && isOpener(phrase); phrase = firstPhrase(start)) {
      dropped += phrase;
      start = start.slice(phrase.length);
    }
    if (firstPhrase(start) || start.trim().length > LONGEST_OPENER) {
      started = true;
      yield when === 'always' || BAD_NEWS.test(start) ? capitalized(start) : dropped + start;
    }
  }
  // If the answer was only an opener, it is still an answer.
  if (started) return;
  if (when === 'before bad news') yield dropped + start;
  else yield start.trim() ? capitalized(start) : dropped.trim();
}

const BAD_NEWS = /^\s*(i['’]m (so |really |very )?(sorry|afraid)|i am (sorry|afraid)|sorry|unfortunately|i can['’]?(no)?t|we can['’]?(no)?t|i don['’]t|माफ|मुझे खेद|मुझे अफ़?सोस)/i;
const firstPhrase = (text: string) => text.match(/^[^.!?।,]*[.!?।,]+/)?.[0];
const isOpener = (phrase: string) => OPENERS.has(phrase.normalize('NFC').toLowerCase().replaceAll('’', "'").replace(/[.!?।,]/g, '').trim());
const capitalized = (text: string) => text.trimStart().replace(/^[a-z]/, (letter) => letter.toUpperCase());
