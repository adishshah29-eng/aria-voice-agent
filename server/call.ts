import { WebSocket } from 'ws';
import { cleanSettings, DEFAULT_SETTINGS, type Settings } from '../shared/settings.ts';
import { VOICE_SAMPLE_RATE, type ClientMessage, type Handoff, type ServerMessage, type TranscriptEntry } from '../shared/types.ts';
import { coverSlowStart } from './cover.ts';
import { openTranscriber } from './deepgram.ts';
import { streamReply, warmUpGemini, type Message } from './gemini.ts';
import { allWorkingLines, checkInLine, farewellLine, goodbyeLine, GREETINGS, helloLine, isOnlyGreeting, isWorkingLine, languageNote, languageSample, repeatLine, saidGoodbye, speaksHindi, systemPrompt, thinkingLine, troubleLine, workingLine } from './persona.ts';
import { cancelledOrderIds, listOrders } from './orders.ts';
import { recordCall } from './records.ts';
import { rememberSpeech, warmUpSarvam } from './sarvam.ts';
import { speak } from './speech.ts';
import { isUnfinished, isWholeQuestion, joinParts, requestedLanguage, type SpokenLanguage } from './spoken.ts';
import { createCall, saveCancelledOrders } from './store.ts';
import { createTools } from './tools.ts';

const SILENCE_MS = 8000;
const MAX_CALL_MS = 10 * 60 * 1000;
const ALIVE_EVERY_MS = 4000;
const LOST_AFTER_MS = 12_000;
const COVER_AFTER_MS = 800; // How long Aria may think in silence.
const PLAYBACK_GRACE_MS = 5000;
const UNFINISHED_WAIT_MS = 1500; // How long to wait for the rest of a sentence.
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

const missingKeys = () =>
  ['GEMINI_API_KEY', 'DEEPGRAM_API_KEY', 'SARVAM_API_KEY'].filter((name) => !process.env[name]);

// Runs one call: one browser connection from Start Call to End Call.
export function handleCall(browser: WebSocket) {
  const history: Message[] = []; // What Gemini sees.
  const transcript: TranscriptEntry[] = []; // What the call record keeps.
  let startedAt = 0;
  let callId: Promise<number | null> | undefined;
  let settings = DEFAULT_SETTINGS; // The latest from the control panel.
  let settingsReceived = false;
  let transcriberReady = false;
  let greeted = false;
  let lastCustomerText = ''; // Decides which language Aria uses.
  let askedLanguage: SpokenLanguage | null = null; // Unless the customer asked for one.
  let current: Reply | null = null; // What Aria is thinking about or saying now.
  let unanswered = ''; // What the customer said that Aria has not answered yet.
  let unfinishedTimer: NodeJS.Timeout | undefined;
  let replyCount = 0;
  let checkedIn = false;
  let silenceTimer: NodeJS.Timeout | undefined;
  let playbackTimer: NodeJS.Timeout | undefined;
  let geminiFailures = 0; // In a row.

  const send = (message: ServerMessage) => {
    if (browser.readyState === WebSocket.OPEN) browser.send(JSON.stringify(message));
  };

  // A language the customer asked for lasts until they ask for another. One the
  // manager chose in the control panel comes first.
  const settingsForReply = (): Settings =>
    settings.language === 'auto' && askedLanguage ? { ...settings, language: askedLanguage } : settings;
  const inHindi = () => speaksHindi(lastCustomerText, settingsForReply().language);

  let handoffNow: Handoff | null = null; // Set while a tool runs, if it hands the call over.
  const tools = createTools({
    onOrdersChanged: () => {
      send({ type: 'orders', orders: listOrders() });
      saveCancelledOrders(cancelledOrderIds()).catch((error) => console.error('Cancelled orders were not saved:', error));
    },
    onHandoff: (handoff) => {
      send({ type: 'handoff', handoff });
      handoffNow = handoff;
    },
  });

  // Runs a tool, shows it on the page and keeps it in the call record.
  function runTool(name: string, args: Record<string, unknown>) {
    handoffNow = null;
    const result = tools.run(name, args);
    const time = new Date().toISOString();
    const show = (tool: string, result: Record<string, unknown>) => {
      transcript.push({ time, speaker: 'tool', tool, result });
      send({ type: 'tool', tool, result });
    };
    show(name, result);
    // Looking up a damaged order also transfers the call, so show that as well.
    if (handoffNow && name !== 'transfer_to_human') {
      show('transfer_to_human', { transferred: true });
    }
    return result;
  }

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
      // The browser says when it has finished playing. If it never does, carry on anyway.
      const playedFor = Date.now() - (reply.startedAt ?? Date.now());
      const remaining = Math.max(0, reply.audioBytes / BYTES_PER_MS - playedFor);
      playbackTimer = setTimeout(() => onPlayed(reply.id), remaining + PLAYBACK_GRACE_MS);
    } catch (error) {
      // An interrupted reply is cancelled on purpose, so that is not a failure.
      if (current !== reply) return;
      const problem =
        geminiFailures > 1
          ? "Aria's AI model is busy or unavailable right now. Please try again in a minute."
          : "Aria's voice is unavailable right now. Please try again in a minute.";
      fail(problem, error);
    }
  }

  // The first time Gemini fails, Aria apologises and the call goes on.
  // If it fails twice in a row, the call ends with a clear message.
  async function* withSecondChance(text: AsyncIterable<string>, reply: Reply) {
    let said = false;
    try {
      for await (const piece of text) {
        said ||= piece.trim() !== '';
        yield piece;
      }
      geminiFailures = 0;
      // Gemini sometimes ends the call without a word, so say goodbye for it.
      if (!said && reply.endsCall) yield farewellLine(inHindi());
    } catch (error) {
      if (reply.stop.signal.aborted) throw error;
      geminiFailures++;
      if (geminiFailures > 1) throw error;
      console.error('Gemini failed, asking the customer to repeat:', error);
      yield (said ? ' ' : '') + troubleLine(inHindi());
    }
  }

  // Keeps what the customer heard Aria say, for the call record and for Gemini.
  function remember(reply: Reply, sentences: string[], interrupted: boolean) {
    if (sentences.length > 0) {
      const time = new Date(reply.startedAt ?? reply.createdAt).toISOString();
      transcript.push({ time, speaker: 'aria', text: sentences.join(' '), responseMs: reply.responseMs, interrupted });
    }
    const text = sentences.filter((sentence) => !isWorkingLine(sentence)).join(' ');
    if (!text) return;
    history.push({ role: 'model', parts: [{ text }] });
    tools.onAriaSaid(text);
  }

  // Cancels whatever Aria is thinking or saying, and remembers only what was heard.
  function interrupt() {
    clearTimeout(silenceTimer);
    clearTimeout(playbackTimer);
    const reply = current;
    if (!reply) return;
    current = null;
    reply.stop.abort();
    if (reply.startedAt === null) return;
    send({ type: 'stop-audio' });
    const heardBytes = (Date.now() - reply.startedAt) * BYTES_PER_MS;
    const heard = reply.sentences.filter((s) => s.startsAtByte < heardBytes).map((s) => s.text);
    if (heard.some((sentence) => !isWorkingLine(sentence))) unanswered = '';
    remember(reply, heard, true);
    sendReplyText(reply, heard, true);
  }

  // The browser has finished playing a reply, so now we wait for the customer.
  function onPlayed(id: number) {
    const reply = current;
    if (reply?.id !== id) return; // An older reply that was interrupted.
    clearTimeout(playbackTimer);
    current = null;
    unanswered = '';
    remember(reply, reply.sentences.map((s) => s.text), false);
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
    startedAt = Date.now();
    send({ type: 'ready' });
    // If the database is down, the call still works. It just is not saved.
    callId = createCall().catch((error) => {
      console.error('This call will not be saved:', error);
      return null;
    });
    void callId.then((id) => id !== null && send({ type: 'call-id', callId: id }));
    void say(line(GREETINGS[settings.language]), null);
    rememberSpeech([...allWorkingLines, helloLine(true), helloLine(false)], settings);
  }

  browser.on('error', (error) => console.error('Browser connection error:', error.message));

  const missing = missingKeys();
  if (missing.length > 0) {
    const names = missing.join(', ');
    return fail(`The server is not set up yet. Add ${names} to the .env file and restart it.`, 'Missing keys');
  }

  const transcriber = openTranscriber({
    onReady: () => {
      transcriberReady = true;
      greet();
    },
    isComplete: tools.completesNumbers,
    isQuestion: isWholeQuestion,
    onSpeechStart: () => {
      clearTimeout(unfinishedTimer);
      checkedIn = false;
      interrupt();
      send({ type: 'status', status: 'listening' });
    },
    onTurn: (turn, text, final, silenceMs) => {
      send({ type: 'customer', turn, text, final });
      if (!final) return;
      clearTimeout(unfinishedTimer);
      interrupt();
      hear(text);
      const stoppedAt = Date.now() - silenceMs;
      // "I want to know if I can" needs its other half before it can be answered.
      if (isUnfinished(unanswered)) unfinishedTimer = setTimeout(() => answer(stoppedAt), UNFINISHED_WAIT_MS);
      else answer(stoppedAt);
    },
    onError: (reason) =>
      fail('Speech recognition is unavailable right now. Please try again shortly.', reason),
  });

  // Keeps what the customer said. If they carry on before Aria has answered, both
  // parts become one message, so she never answers half a sentence.
  function hear(text: string) {
    const lastSaid = history.at(-1)?.parts[0];
    const lastEntry = transcript.at(-1);
    const continues = unanswered !== '' && lastSaid?.text === unanswered;
    tools.onCustomerTurn(text, continues ? unanswered : '');
    if (continues) {
      unanswered = joinParts(unanswered, text);
      lastSaid.text = unanswered;
    } else {
      unanswered = text;
      history.push({ role: 'user', parts: [{ text }] });
    }
    if (continues && lastEntry?.speaker === 'customer') lastEntry.text = unanswered;
    else transcript.push({ time: new Date().toISOString(), speaker: 'customer', text });
    lastCustomerText = languageSample(unanswered, lastCustomerText);
    askedLanguage = requestedLanguage(unanswered) ?? askedLanguage;
  }

  function answer(stoppedAt: number) {
    send({ type: 'status', status: 'thinking' });
    const onlyHello = transcript.every((entry) => entry.speaker !== 'customer' || isOnlyGreeting(entry.text));
    if (onlyHello) return void say(line(helloLine(inHindi())), stoppedAt);
    const customerText = unanswered;
    const aboutToAct = tools.aboutToAct();
    const replySettings = settingsForReply(); // A change halfway through waits for the next reply.
    void say(
      (reply) => {
        const text = streamReply({
          systemPrompt: systemPrompt(replySettings),
          history,
          note: () => `${languageNote(lastCustomerText, replySettings)} ${tools.hint()}${tools.halfKnown()}`,
          tools: tools.declarations,
          runTool,
          fallbackLine: repeatLine(inHindi()),
          onEndCall: () => (reply.endsCall = 'goodbye'),
          signal: reply.stop.signal,
        });
        const answer = withSecondChance(text, reply);
        if (saidGoodbye(customerText)) return answer;
        return aboutToAct
          ? coverSlowStart(answer, workingLine(inHindi(), reply.id), 0)
          : coverSlowStart(answer, thinkingLine(inHindi(), reply.id), COVER_AFTER_MS);
      },
      stoppedAt,
      saidGoodbye(customerText) ? 'goodbye' : null,
    );
  }

  async function save() {
    const id = await callId;
    if (id == null) return; // The call never started, or the database is down.
    await recordCall(id, { startedAt, transcript, settings, ...tools.facts() });
  }

  // Stops a forgotten call from using up credits.
  const callLimit = setTimeout(() => {
    send({ type: 'ended', message: 'The call reached the 10-minute limit. You can start a new one.' });
    browser.close();
  }, MAX_CALL_MS);

  // Tells the page we are still here, and hangs up if the page has gone.
  // A lost connection can otherwise look open for several minutes.
  let lastHeardFrom = Date.now();
  const aliveTimer = setInterval(() => {
    if (Date.now() - lastHeardFrom > LOST_AFTER_MS) browser.terminate();
    else send({ type: 'alive' });
  }, ALIVE_EVERY_MS);

  warmUpGemini();
  warmUpSarvam();

  browser.on('message', (data, isBinary) => {
    lastHeardFrom = Date.now();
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
  browser.on('close', () => {
    clearTimeout(silenceTimer);
    clearTimeout(unfinishedTimer);
    clearTimeout(callLimit);
    clearInterval(aliveTimer);
    interrupt(); // Also records the part of an unfinished reply that was heard.
    transcriber.close();
    save().catch((error) => console.error('The call record was not saved:', error));
  });
}

// Wraps a fixed line so it can be spoken like a streamed reply.
function line(text: string) {
  return async function* () {
    yield text;
  };
}
