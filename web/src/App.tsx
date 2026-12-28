import { CallHistory } from './CallHistory.tsx';
import { CallRecord } from './CallRecord.tsx';
import { ControlPanel } from './ControlPanel.tsx';
import { TestOrders } from './TestOrders.tsx';
import { useOrders } from './useOrders.ts';
import { useCall, type PageStatus } from './useCall.ts';
import { useCallHistory } from './useCallHistory.ts';
import { useSettings } from './useSettings.ts';

const STATUS_LABELS: Record<PageStatus, string> = {
  idle: 'Not on a call',
  permission: 'Waiting for your microphone. Choose Allow if your browser asks.',
  connecting: 'Connecting...',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

export function App() {
  const { orders, ordersError, setOrders, reset } = useOrders();
  const { settings, change, reset: resetSettings } = useSettings();
  const history = useCallHistory();
  const { status, lines, handoff, notice, muted, error, start, end } = useCall(settings, setOrders, history.open);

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
      {muted && status !== 'idle' && <p role="alert">Your microphone is muted, so Aria cannot hear you.</p>}
      {error && <p role="alert">{error}</p>}

      {handoff && (
        <section aria-label="Handed over to a human">
          <h2>Handed over to a human</h2>
          <dl>
            <dt>Customer</dt>
            <dd>{handoff.customer}</dd>
            <dt>Order</dt>
            <dd>{handoff.orderId ?? 'Not given'}</dd>
            <dt>Reason</dt>
            <dd>{handoff.reason}</dd>
            <dt>Summary</dt>
            <dd>{handoff.summary}</dd>
          </dl>
        </section>
      )}

      <ControlPanel settings={settings} onCall={status !== 'idle'} onChange={change} onReset={resetSettings} />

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

      {history.openId !== null && <CallRecord details={history.details} onClose={history.close} />}
      <CallHistory calls={history.calls} error={history.historyError} openId={history.openId} onOpen={history.open} />

      <TestOrders orders={orders} error={ordersError} onReset={reset} />
    </main>
  );
}
