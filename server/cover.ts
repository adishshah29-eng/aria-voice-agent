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
    if (first === 'slow') yield `${line} `;
    await started;
    for (let piece = await next; !piece.done; piece = await pieces.next()) yield piece.value;
  } finally {
    pieces.return?.()?.catch(() => {});
  }
}
