import { firstAnswer } from './race.ts';
import { stopIfStalled } from './stall.ts';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Best first. Each model has its own free limit, so when one runs out Aria moves
// to the next. Requests a day, December 2026: 500, 500, 20 and 14,400.
const MODELS = [
  'gemini-3.1-flash-lite', // Kept to our language and honesty rules best in testing.
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemma-4-26b-a4b-it', // The largest limit, but often too busy to answer.
];
const JUDGE_MODEL = 'gemini-3.5-flash-lite'; // Reads finished calls. See askForJson.
const SECOND_TRY_AFTER_MS = 800;
const THIRD_TRY_AFTER_MS = 2200;
const LAST_TRY_AFTER_MS = 2800;
const GIVE_UP_AFTER_MS = 8000;
const SLOW_MS = 1800; // A model slower than this goes to the back of the list for a while.
const SLOW_FOR_MS = 60_000;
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
  fetch(`${API}/${MODELS[0]}`, { headers: headers() })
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
// under a second or two. So if the first is slow we ask the best model again and
// the next one too, then work down the list, and use whichever answers first.
async function startReply(body: string, signal: AbortSignal): Promise<Response> {
  const [best, second = best, third = best, last] = usableModels();
  const ask = (model: string, afterMs: number) => ({
    afterMs,
    run: async (stop: AbortSignal) => {
      signal.throwIfAborted(); // The customer has started talking again.
      if (afterMs > 0 && isResting(model)) throw new Error(`${model} has reached its limit`);
      const slow = setTimeout(() => slowUntil.set(model, Date.now() + SLOW_FOR_MS), SLOW_MS);
      return request(model, body, AbortSignal.any([signal, stop])).finally(() => clearTimeout(slow));
    },
  });
  const tries = [ask(best, 0), ask(second, SECOND_TRY_AFTER_MS), ask(best, SECOND_TRY_AFTER_MS), ask(third, THIRD_TRY_AFTER_MS)];
  if (last) tries.push(ask(last, LAST_TRY_AFTER_MS));
  return firstAnswer(tries, GIVE_UP_AFTER_MS);
}

// A model that has reached its free limit says how long to wait. Until then we
// skip it, instead of losing time on every reply.
const restingUntil = new Map<string, number>();
const isResting = (model: string) => Date.now() < (restingUntil.get(model) ?? 0);

// The free models are sometimes overloaded for minutes. Asking a slow one first
// would cost every reply that time, so the others go first until it has recovered.
const slowUntil = new Map<string, number>();
const isSlow = (model: string) => Date.now() < (slowUntil.get(model) ?? 0);

// The models that can answer now, best first. If all are resting, try them anyway.
function usableModels() {
  const ready = MODELS.filter((model) => !isResting(model)).sort((a, b) => Number(isSlow(a)) - Number(isSlow(b)));
  return (ready.length > 0 ? ready : MODELS) as [string, ...string[]];
}

// Gemini writes the wait as "retryDelay": "58912s".
export const secondsToWait = (error: string) => Number(error.match(/"retryDelay":\s*"([\d.]+)s"/)?.[1] ?? 0);

async function problemWith(model: string, response: Response) {
  const text = await response.text();
  if (response.status === 429) restingUntil.set(model, Date.now() + secondsToWait(text) * 1000);
  return new Error(`${model} ${response.status} ${text.slice(0, 300)}`);
}

async function request(model: string, body: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(`${API}/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: headers(),
    body,
    signal,
  });
  if (response.ok) return response;
  const problem = await problemWith(model, response);
  console.error(problem.message);
  throw problem;
}

const JSON_TIMEOUT_MS = 15_000;
const JSON_ROUNDS_MS = [0, 8000, 20_000]; // How long to wait before each round of tries.

// Asks for one complete answer in a fixed format. Used after a call, when a
// few seconds do not matter, so the next model is only tried if one fails.
// 3.5 goes first here: it judged calls better in testing, and each model has its
// own limit, so this leaves the best one free for live conversations.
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
    if (!response.ok) throw await problemWith(model, response);
    const parts: Part[] = (await response.json()).candidates?.[0]?.content?.parts ?? [];
    return JSON.parse(parts.filter((part) => !part.thought).map((part) => part.text ?? '').join(''));
  };
  let problem: unknown;
  // Nobody is waiting on the line for this, so if every model is busy, try them all again.
  for (const waitMs of JSON_ROUNDS_MS) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    for (const model of [...usableModels()].sort((a, b) => Number(b === JUDGE_MODEL) - Number(a === JUDGE_MODEL))) {
      try {
        return await ask(model);
      } catch (error) {
        console.error('Trying the next model:', error);
        problem = error;
      }
    }
  }
  throw problem;
}
