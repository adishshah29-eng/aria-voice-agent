// Passes a stream through, but gives up if nothing arrives for a while.
// Without this, a provider that stops halfway would leave the call hanging.
export async function* stopIfStalled<T>(stream: AsyncIterable<T>, name: string, limitMs: number) {
  const iterator = stream[Symbol.asyncIterator]();
  try {
    while (true) {
      let timer: NodeJS.Timeout | undefined;
      const stalled = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${name} stopped halfway`)), limitMs);
      });
      const next = await Promise.race([iterator.next(), stalled]).finally(() => clearTimeout(timer));
      if (next.done) return;
      yield next.value;
    }
  } finally {
    // Closes the connection. Not awaited, because a stalled stream may never answer.
    iterator.return?.()?.catch(() => {});
  }
}
