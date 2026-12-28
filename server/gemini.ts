import { stopIfStalled } from './stall.ts';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// In testing, 3.1 kept to our language and honesty rules better than 3.5.
const MAIN_MODEL = 'gemini-3.1-flash-lite';
// Asked as well if the main model is slow, busy or over its limit.
const BACKUP_MODEL = 'gemini-3.5-flash-lite';
const SECOND_TRY_AFTER_MS = 800;
const THIRD_TRY_AFTER_MS = 2200;
const GIVE_UP_AFTER_MS = 8000;
const STALLED_AFTER_MS = 4000;

const MAX_ROUNDS = 4; // A reply can use tools a few times, but never forever.

interface Part {
  text?: string;
  thought?: boolean;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
}

// One entry in the conversation, in Gemini's own format.
export interface Message {
  role: 'user' | 'model';
  parts: Part[];
}

interface ReplyOptions {
  systemPrompt: string;
  history: Message[]; // Tool calls and their results are added to this.
  note: () => string; // An instruction for this step only, so it is not kept in the history.
  tools: () => object[]; // Asked for each time, because they can change during a call.
  runTool: (name: string, args: Record<string, unknown>) => Record<string, unknown>;
  fallbackLine: string; // Said if Gemini never gives a proper answer.
  onEndCall: () => void;
  signal: AbortSignal;
}

const headers = () => ({
  'x-goog-api-key': process.env.GEMINI_API_KEY ?? '',
  'Content-Type': 'application/json',
});

// Opens the connection early so the first reply is not slowed down by it.
// Reading model details does not use up our reply limit.
export function warmUpGemini() {
  fetch(`${API}/${MAIN_MODEL}`, { headers: headers() })
    .then((response) => response.arrayBuffer())
    .catch(() => {}); // A real problem will show up on the first reply.
}

// Yields Aria's reply piece by piece as Gemini writes it. If Gemini asks for a
// tool, we run it, give Gemini the result and let it carry on.
export async function* streamReply(options: ReplyOptions) {
  const { history, signal } = options;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const toolParts: Part[] = [];
    let wroteText = false;
    for await (const part of askGemini(options)) {
      if (part.functionCall) toolParts.push(part);
      else if (part.text && !part.thought) {
        wroteText = true;
        yield part.text;
      }
    }

    const calls = toolParts.filter((part) => part.functionCall?.name !== 'end_call');
    if (calls.length < toolParts.length) options.onEndCall();
    if (calls.length === 0) {
      if (wroteText || calls.length < toolParts.length) return;
      continue; // Gemini occasionally returns nothing, so ask again.
    }

    signal.throwIfAborted(); // Never act on a request the customer has already talked over.
    const results = calls.map(({ functionCall }): Part => {
      const { id, name, args = {} } = functionCall!;
      return { functionResponse: { id, name, response: options.runTool(name, args) } };
    });
    history.push({ role: 'model', parts: calls }, { role: 'user', parts: results });

    yield ' '; // Keeps the next sentence separate from this one.
  }
  console.error('Gemini never finished its reply.');
  yield options.fallbackLine;
}

async function* askGemini({ systemPrompt, history, note, tools, signal }: ReplyOptions): AsyncGenerator<Part> {
  const contents = history.map(({ role, parts }) => ({ role, parts: [...parts] }));
  contents.at(-1)?.parts.push({ text: note() });
  const response = await startReply(
    JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      tools: [{ functionDeclarations: tools() }],
      generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' }, maxOutputTokens: 400 },
    }),
    signal,
  );

  // The reply arrives as lines of "data: {json}".
  let finishReason: string | undefined;
  for await (const line of readLines(stopIfStalled(response.body!, 'Gemini', STALLED_AFTER_MS))) {
    if (!line.startsWith('data:')) continue;
    const candidate = JSON.parse(line.slice(5)).candidates?.[0];
    finishReason = candidate?.finishReason ?? finishReason;
    yield* candidate?.content?.parts ?? [];
  }
  if (finishReason !== 'STOP') console.error('Gemini reply was cut short:', finishReason ?? 'connection ended');
}

async function* readLines(body: AsyncIterable<Uint8Array>) {
  let buffer = '';
  const decoder = new TextDecoder();
  for await (const chunk of body) {
    // `stream` keeps a Hindi letter intact when it is split across two chunks.
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    yield* lines;
  }
  if (buffer) yield buffer;
}

// In testing, about 1 in 6 requests never got an answer, while the rest took
// under a second or two. A new request is usually quick, so if the first is slow
// we ask again, ask the backup model too, and use whichever answers first.
async function startReply(body: string, signal: AbortSignal): Promise<Response> {
  const attempts: AbortController[] = [];
  const ask = async (model: string) => {
    const attempt = new AbortController();
    attempts.push(attempt);
    const response = await request(model, body, AbortSignal.any([signal, attempt.signal]));
    return { response, attempt };
  };
  const giveUp = setTimeout(() => attempts.forEach((attempt) => attempt.abort(new Error('timed out'))), GIVE_UP_AFTER_MS);

  const first = ask(MAIN_MODEL);
  let answered = false;
  // Resolves early if the first try fails, so the others do not wait for nothing.
  const slowOrFailed = new Promise<void>((resolve) => {
    setTimeout(resolve, SECOND_TRY_AFTER_MS);
    first.catch(() => resolve());
  });
  const stillSlow = new Promise<void>((resolve) => void setTimeout(resolve, THIRD_TRY_AFTER_MS));
  const askAfter = async (wait: Promise<void>, model: string) => {
    await wait;
    if (answered || signal.aborted) throw new Error('not needed');
    return ask(model);
  };

  try {
    const winner = await Promise.any([
      first,
      askAfter(slowOrFailed, MAIN_MODEL),
      askAfter(slowOrFailed, BACKUP_MODEL),
      askAfter(stillSlow, MAIN_MODEL),
    ]);
    for (const attempt of attempts) if (attempt !== winner.attempt) attempt.abort();
    return winner.response;
  } finally {
    answered = true;
    clearTimeout(giveUp);
  }
}

async function request(model: string, body: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(`${API}/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: headers(),
    body,
    signal,
  });
  if (response.ok) return response;
  const problem = `${model} ${response.status} ${(await response.text()).slice(0, 300)}`;
  console.error(problem);
  throw new Error(problem);
}

const JSON_TIMEOUT_MS = 12_000;

// Asks for one complete answer in a fixed format. Used after a call, when a
// few seconds do not matter, so the second model is only tried if the first fails.
// 3.5 goes first here: it judged calls better in testing, and each model has its
// own limit, so this leaves the main model free for live conversations.
export async function askForJson(instructions: string, input: string, schema: object): Promise<unknown> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: instructions }] },
    contents: [{ role: 'user', parts: [{ text: input }] }],
    // Temperature 0 keeps the answer as steady as possible for the same call.
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 },
  });
  const ask = async (model: string) => {
    const response = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: headers(),
      body,
      signal: AbortSignal.timeout(JSON_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${model} ${response.status} ${(await response.text()).slice(0, 300)}`);
    const parts: Part[] = (await response.json()).candidates?.[0]?.content?.parts ?? [];
    return JSON.parse(parts.filter((part) => !part.thought).map((part) => part.text ?? '').join(''));
  };
  try {
    return await ask(BACKUP_MODEL);
  } catch (error) {
    console.error('Trying the other model:', error);
    return ask(MAIN_MODEL);
  }
}
