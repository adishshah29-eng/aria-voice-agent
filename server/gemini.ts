const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const MAIN_MODEL = 'gemini-3.5-flash-lite';
// Asked as well if the main model is slow, busy or over its limit.
const BACKUP_MODEL = 'gemini-3.1-flash-lite';
const BACKUP_AFTER_MS = 800;
const GIVE_UP_AFTER_MS = 8000;

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

// Lets Aria hang up. Our server ends the call only after her goodbye has been heard.
const END_CALL_TOOL = {
  name: 'end_call',
  description:
    'Ends the call. Only for a customer who says goodbye or says they need nothing else. ' +
    'Never for "thank you" or "okay" alone.',
};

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

// Yields Aria's reply piece by piece as Gemini writes it.
// `note` is an instruction for this reply only, so it is not kept in the history.
export async function* streamReply(
  systemPrompt: string,
  history: ChatMessage[],
  note: string,
  signal: AbortSignal,
  onEndCall: () => void,
) {
  const contents = history.map(({ role, text }) => ({ role, parts: [{ text }] }));
  contents.at(-1)?.parts.push({ text: note });
  const response = await startReply(
    JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      tools: [{ functionDeclarations: [END_CALL_TOOL] }],
      generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' }, maxOutputTokens: 400 },
    }),
    signal,
  );

  // The reply arrives as lines of "data: {json}".
  let finishReason: string | undefined;
  for await (const line of readLines(response.body!)) {
    if (!line.startsWith('data:')) continue;
    const candidate = JSON.parse(line.slice(5)).candidates?.[0];
    finishReason = candidate?.finishReason ?? finishReason;
    for (const part of candidate?.content?.parts ?? []) {
      if (part.functionCall?.name === END_CALL_TOOL.name) onEndCall();
      if (part.text && !part.thought) yield part.text as string;
    }
  }
  if (finishReason !== 'STOP') console.error('Gemini reply was cut short:', finishReason ?? 'connection ended');
}

async function* readLines(body: ReadableStream<Uint8Array>) {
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

// Gemini usually starts within about a second but sometimes hangs, so after a
// short wait we also ask the backup model and use whichever answers first.
async function startReply(body: string, signal: AbortSignal): Promise<Response> {
  const main = new AbortController();
  const backup = new AbortController();
  const giveUp = setTimeout(() => {
    main.abort(new Error('timed out'));
    backup.abort(new Error('timed out'));
  }, GIVE_UP_AFTER_MS);

  const mainReply = request(MAIN_MODEL, body, AbortSignal.any([signal, main.signal]));
  // Resolves early if the main model fails, so the backup does not wait for nothing.
  const slowOrFailed = new Promise<void>((resolve) => {
    setTimeout(resolve, BACKUP_AFTER_MS);
    mainReply.catch(() => resolve());
  });
  let answered = false;
  const backupReply = slowOrFailed.then(() => {
    if (answered || signal.aborted) throw new Error('backup not needed');
    return request(BACKUP_MODEL, body, AbortSignal.any([signal, backup.signal]));
  });

  try {
    const winner = await Promise.any([
      mainReply.then((response) => ({ response, loser: backup })),
      backupReply.then((response) => ({ response, loser: main })),
    ]);
    winner.loser.abort();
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
