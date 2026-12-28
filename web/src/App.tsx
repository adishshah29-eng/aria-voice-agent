import { useCall } from './useCall.ts';

const STATUS_LABELS = { idle: 'Not on a call', connecting: 'Connecting...', listening: 'Listening' };

export function App() {
  const { status, lines, error, start, end } = useCall();

  return (
    <main>
      <h1>Aura Skincare support</h1>
      <p role="status">{STATUS_LABELS[status]}</p>
      {status === 'idle' ? (
        <button type="button" onClick={start}>Start Call</button>
      ) : (
        <button type="button" onClick={end}>End Call</button>
      )}
      {error && <p role="alert">{error}</p>}

      <h2>Transcript</h2>
      {lines.length === 0 && <p>What you say will appear here.</p>}
      <ol className="transcript">
        {lines.map((line) => (
          <li key={line.turn} className={line.final ? undefined : 'interim'}>
            <time>{line.time}</time> <strong>You:</strong> {line.text}
          </li>
        ))}
      </ol>
    </main>
  );
}
