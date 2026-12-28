// One way to get an answer, and how long to wait before trying it.
export interface Try<Answer> {
  afterMs: number;
  run: (signal: AbortSignal) => Promise<Answer>;
}

// Starts each try at its time, or straight away if everything before it has failed.
// The first answer wins, and the other tries are stopped.
export function firstAnswer<Answer>(tries: Try<Answer>[], giveUpAfterMs: number): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const waiting = [...tries];
    const running = new Set<AbortController>();
    const timers: NodeJS.Timeout[] = [];
    let settled = false;

    function finish(settle: () => void) {
      settled = true;
      timers.forEach(clearTimeout);
      settle();
      running.forEach((other) => other.abort(new Error('Not needed any more')));
    }

    function start(attempt: Try<Answer>) {
      waiting.splice(waiting.indexOf(attempt), 1);
      const stop = new AbortController();
      running.add(stop);
      attempt.run(stop.signal).then(
        (answer) => {
          running.delete(stop); // The winner must not be stopped.
          if (settled) return;
          finish(() => resolve(answer));
        },
        (error) => {
          running.delete(stop);
          if (settled || running.size > 0) return;
          if (waiting[0]) start(waiting[0]);
          else finish(() => reject(error));
        },
      );
    }

    for (const attempt of tries) {
      timers.push(setTimeout(() => waiting.includes(attempt) && start(attempt), attempt.afterMs));
    }
    timers.push(setTimeout(() => finish(() => reject(new Error('No answer in time'))), giveUpAfterMs));
  });
}
