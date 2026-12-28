import { WebSocket } from 'ws';
import { cleanSettings, DEFAULT_SETTINGS } from '../shared/settings.ts';
import { VOICE_SAMPLE_RATE, type ClientMessage, type ServerMessage } from '../shared/types.ts';
import { openTranscriber } from './deepgram.ts';
import { streamReply, warmUpGemini, type Message } from './gemini.ts';
import { checkInLine, farewellLine, goodbyeLine, GREETINGS, isWorkingLine, languageNote, languageSample, repeatLine, saidGoodbye, speaksHindi, systemPrompt, workingLine } from './persona.ts';
import { listOrders } from './orders.ts';
import { warmUpSarvam } from './sarvam.ts';
import { speak } from './speech.ts';
import { createTools } from './tools.ts';

const SILENCE_MS = 8000;
const MAX_CALL_MS = 10 * 60 * 1000;
const BYTES_PER_MS = (VOICE_SAMPLE_RATE * 2) / 1000;

// One thing Aria says, from the first word to the end of its audio.
interface Reply {
  id: number;
  stop: AbortController;
  sentences: { text: string; startsAtByte: number }[];
  audioBytes: number;
  createdAt: number;
  firstSentenceAt: number; // When its first sentence was ready to be spoken.
  startedAt: number | null; // When its first audio was sent.
  responseMs: number | null;
  endsCall: null | 'silence' | 'goodbye'; // Hang up once this reply has been heard.
}

// Used when too many calls are already running.
export function refuseCall(browser: WebSocket) {
  const message: ServerMessage = {
    type: 'error',
    message: 'Aria is busy with other customers right now. Please try again in a few minutes.',
  };
  browser.on('error', () => {}); // Nothing to clean up: this call never started.
  browser.send(JSON.stringify(message));
  browser.close();
}

// Runs one call: one browser connection from Start Call to End Call.
export function handleCall(browser: WebSocket) {
  const history: Message[] = [];
  let settings = DEFAULT_SETTINGS; // The latest from the control panel.
  let settingsReceived = false;
  let transcriberReady = false;
  let greeted = false;
  let lastCustomerText = ''; // Decides which language Aria uses.
  let current: Reply | null = null; // What Aria is thinking about or saying now.
  let replyCount = 0;
  let checkedIn = false;
  let silenceTimer: NodeJS.Timeout | undefined;

  const send = (message: ServerMessage) => {
    if (browser.readyState === WebSocket.OPEN) browser.send(JSON.stringify(message));
  };

  const inHindi = () => speaksHindi(lastCustomerText, settings.language);

  const tools = createTools({
    onOrdersChanged: () => send({ type: 'orders', orders: listOrders() }),
    onHandoff: (handoff) => send({ type: 'handoff', handoff }),
  });

  const fail = (message: string, cause: unknown) => {
    console.error(message, cause);
    send({ type: 'error', message });
    browser.close();
  };

  const sendReplyText = (reply: Reply, sentences: string[], interrupted: boolean) =>
    send({ type: 'aria', reply: reply.id, text: sentences.join(' '), responseMs: reply.responseMs, interrupted });

  // Says something: Gemini's reply as it streams in, or a fixed line.
  // `customerStoppedAt` is only set when this answers the customer.
  async function say(
    write: (reply: Reply) => AsyncIterable<string>,
    customerStoppedAt: number | null,
    endsCall: Reply['endsCall'] = null,
  ) {
    const reply: Reply = {
      id: ++replyCount,
      stop: new AbortController(),
      sentences: [],
      audioBytes: 0,
      createdAt: Date.now(),
      firstSentenceAt: 0,
      startedAt: null,
      responseMs: null,
      endsCall,
    };
    current = reply;
    try {
      await speak(write(reply), settings, reply.stop.signal, {
        onFirstSentence: () => (reply.firstSentenceAt = Date.now()),
        onSentence: (sentence) => reply.sentences.push({ text: sentence, startsAtByte: reply.audioBytes }),
        onAudio: (pcm) => {
          if (current !== reply) return;
          if (reply.startedAt === null) {
            reply.startedAt = Date.now();
            if (customerStoppedAt !== null) {
              reply.responseMs = reply.startedAt - customerStoppedAt;
              // Shows which step to blame when a reply is slow.
              console.log(
                `Reply ${reply.id}: ${reply.responseMs} ms = turn end ${reply.createdAt - customerStoppedAt}` +
                  ` + Gemini ${reply.firstSentenceAt - reply.createdAt} + speech ${reply.startedAt - reply.firstSentenceAt}`,
              );
            }
            send({ type: 'status', status: 'speaking' });
          }
          // Show each sentence when its first audio is sent.
          const sentence = reply.sentences.at(-1);
          if (sentence?.startsAtByte === reply.audioBytes) {
            sendReplyText(reply, reply.sentences.map((s) => s.text), false);
          }
          reply.audioBytes += pcm.length;
          browser.send(pcm);
        },
      });
      if (current !== reply) return;
      // Gemini occasionally writes nothing. Never leave the customer in silence.
      if (reply.audioBytes === 0) {
        const fallback = reply.endsCall ? farewellLine(inHindi()) : repeatLine(inHindi());
        return void say(line(fallback), customerStoppedAt, reply.endsCall);
      }
      send({ type: 'reply-sent', reply: reply.id });
    } catch (error) {
      // An interrupted reply is cancelled on purpose, so that is not a failure.
      if (current === reply) fail('Aria is having trouble replying right now. Please try again in a minute.', error);
    }
  }

  // Adds what the customer heard Aria say to Gemini's history.
  function remember(sentences: string[]) {
    const text = sentences.filter((sentence) => !isWorkingLine(sentence)).join(' ');
    if (text) history.push({ role: 'model', parts: [{ text }] });
  }

  // Cancels whatever Aria is thinking or saying, and remembers only what was heard.
  function interrupt() {
    clearTimeout(silenceTimer);
    const reply = current;
    if (!reply) return;
    current = null;
    reply.stop.abort();
    if (reply.startedAt === null) return;
    send({ type: 'stop-audio' });
    const heardBytes = (Date.now() - reply.startedAt) * BYTES_PER_MS;
    const heard = reply.sentences.filter((s) => s.startsAtByte < heardBytes).map((s) => s.text);
    remember(heard);
    sendReplyText(reply, heard, true);
  }

  // The browser has finished playing a reply, so now we wait for the customer.
  function onPlayed(id: number) {
    const reply = current;
    if (reply?.id !== id) return; // An older reply that was interrupted.
    current = null;
    remember(reply.sentences.map((s) => s.text));
    if (reply.endsCall) {
      const message =
        reply.endsCall === 'silence' ? 'Aria ended the call because no one was speaking.' : 'The call has ended.';
      send({ type: 'ended', message });
      browser.close();
      return;
    }
    send({ type: 'status', status: 'listening' });
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(onSilence, SILENCE_MS);
  }

  // First silence: check in once. Second silence in a row: say goodbye.
  function onSilence() {
    if (checkedIn) return void say(line(goodbyeLine(inHindi())), null, 'silence');
    checkedIn = true;
    void say(line(checkInLine(inHindi())), null);
  }

  // Waits for the settings too, so even the greeting uses the chosen voice.
  function greet() {
    if (greeted || !settingsReceived || !transcriberReady) return;
    greeted = true;
    send({ type: 'ready' });
    void say(line(GREETINGS[settings.language]), null);
  }

  const transcriber = openTranscriber({
    onReady: () => {
      transcriberReady = true;
      greet();
    },
    onSpeechStart: () => {
      checkedIn = false;
      interrupt();
      send({ type: 'status', status: 'listening' });
    },
    onTurn: (turn, text, final, silenceMs) => {
      send({ type: 'customer', turn, text, final });
      if (!final) return;
      interrupt();
      lastCustomerText = languageSample(text, lastCustomerText);
      history.push({ role: 'user', parts: [{ text }] });
      tools.onCustomerTurn(text);
      send({ type: 'status', status: 'thinking' });
      const replySettings = settings; // A change halfway through waits for the next reply.
      void say(
        (reply) =>
          streamReply({
            systemPrompt: systemPrompt(replySettings),
            history,
            note: () => `${languageNote(lastCustomerText, replySettings)} ${tools.hint()}`,
            tools: tools.declarations,
            runTool: tools.run,
            workingLine: workingLine(inHindi(), reply.id),
            fallbackLine: repeatLine(inHindi()),
            onEndCall: () => (reply.endsCall = 'goodbye'),
            signal: reply.stop.signal,
          }),
        Date.now() - silenceMs,
        saidGoodbye(text) ? 'goodbye' : null,
      );
    },
    onError: (reason) =>
      fail('Speech recognition is unavailable right now. Please try again shortly.', reason),
  });

  // Stops a forgotten call from using up credits.
  const callLimit = setTimeout(() => {
    send({ type: 'ended', message: 'The call reached the 10-minute limit. You can start a new one.' });
    browser.close();
  }, MAX_CALL_MS);

  warmUpGemini();
  warmUpSarvam();

  browser.on('message', (data, isBinary) => {
    if (isBinary) {
      transcriber.sendAudio(data as Buffer);
      return;
    }
    let message: ClientMessage;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return; // Ignore anything that is not valid JSON.
    }
    if (message?.type === 'settings') {
      settings = cleanSettings(message.settings);
      settingsReceived = true;
      greet();
    }
    if (message?.type === 'end') browser.close();
    if (message?.type === 'played') onPlayed(message.reply);
  });
  browser.on('error', (error) => console.error('Browser connection error:', error.message));
  browser.on('close', () => {
    clearTimeout(silenceTimer);
    clearTimeout(callLimit);
    current?.stop.abort();
    current = null;
    transcriber.close();
  });
}

// Wraps a fixed line so it can be spoken like a streamed reply.
function line(text: string) {
  return async function* () {
    yield text;
  };
}
