import { useCall, type PageStatus } from './useCall.ts';

const STATUS_LABELS: Record<PageStatus, string> = {
  idle: 'Not on a call',
  connecting: 'Connecting...',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

export function App() {
  const { status, lines, notice, error, start, end } = useCall();

  return (
    <main>
      <h1>Aura Skincare support</h1>
      <p role="status">{STATUS_LABELS[status]}</p>
      {status === 'idle' ? (
        <button type="button" onClick={start}>Start Call</button>
      ) : (
        <button type="button" onClick={end}>End Call</button>
      )}
      {notice && <p>{notice}</p>}
      {error && <p role="alert">{error}</p>}

      <h2>Transcript</h2>
      {lines.length === 0 && <p>Your conversation with Aria will appear here.</p>}
      <ol className="transcript">
        {lines.map((line) => (
          <li key={line.id} className={line.interim ? 'interim' : undefined}>
            <time>{line.time}</time> <strong>{line.speaker === 'aria' ? 'Aria' : 'You'}:</strong> {line.text}
            {line.interrupted && <small> (interrupted)</small>}
            {line.responseMs != null && <small> replied in {(line.responseMs / 1000).toFixed(1)}s</small>}
          </li>
        ))}
      </ol>
    </main>
  );
}
