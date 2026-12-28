import { useRef } from 'react';
import { AriaLight } from './AriaLight.tsx';
import { CallHistory } from './CallHistory.tsx';
import { CallRecord } from './CallRecord.tsx';
import { CallTimer } from './CallTimer.tsx';
import { ControlPanel } from './ControlPanel.tsx';
import { TestOrders } from './TestOrders.tsx';
import { Transcript } from './Transcript.tsx';
import { useOrders } from './useOrders.ts';
import { useCall, type PageStatus } from './useCall.ts';
import { useCallHistory } from './useCallHistory.ts';
import { useSettings } from './useSettings.ts';

const STATUS_LABELS: Record<PageStatus, string> = {
  idle: 'Not on a call',
  permission: 'Choose Allow if your browser asks for the microphone.',
  connecting: 'Connecting...',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

export function App() {
  const { orders, ordersError, setOrders, reset } = useOrders();
  const { settings, change, reset: resetSettings } = useSettings();
  const history = useCallHistory();
  const { status, lines, handoff, notice, muted, error, start, end, voiceLevel } = useCall(settings, setOrders, history.open);

  const onCall = status !== 'idle';
  const record = useRef<HTMLDivElement>(null);

  function openPastCall(id: number) {
    void history.open(id);
    record.current?.scrollIntoView();
  }

  return (
    <main className="desk">
      <header className="stage">
        <AriaLight status={status} voiceLevel={voiceLevel} />
        <div className="stage-top">
          <a className="logo" href="/">Aura</a>
          {onCall && <CallTimer />}
        </div>
        <div className="stage-main">
          <h1>{onCall ? 'Aria' : 'Talk to Aria'}</h1>
          <p className="status" role="status">{STATUS_LABELS[status]}</p>
          {!onCall && !error && !notice && (
            <p>She helps with orders, delivery and returns in English, Hindi and Hinglish.</p>
          )}
          {notice && <p>{notice}</p>}
          {muted && onCall && <p className="problem" role="alert">Your microphone is muted, so Aria cannot hear you.</p>}
          {error && <p className="problem" role="alert">{error}</p>}
          {onCall ? (
            <button type="button" className="main-button end" onClick={end}>End Call</button>
          ) : (
            <button type="button" className="main-button" onClick={start}>Start Call</button>
          )}
        </div>
      </header>

      <div className="work">
        {handoff && (
          <section className="handoff" aria-label="Handed over to a human">
            <h2>Handed over to a human</h2>
            <p>{handoff.summary}</p>
            <dl>
              <dt>Customer</dt>
              <dd>{handoff.customer}</dd>
              <dt>Order</dt>
              <dd>{handoff.orderId ?? 'Not given'}</dd>
              <dt>Reason</dt>
              <dd>{handoff.reason}</dd>
            </dl>
          </section>
        )}
        <div className="pair">
          <Transcript lines={lines} />
          <ControlPanel settings={settings} onCall={onCall} onChange={change} onReset={resetSettings} />
        </div>
        <TestOrders orders={orders} error={ordersError} onReset={reset} />
        <div ref={record}>
          {history.openId !== null && <CallRecord details={history.details} onClose={history.close} />}
        </div>
        <CallHistory calls={history.calls} error={history.historyError} openId={history.openId} onOpen={openPastCall} />
      </div>
    </main>
  );
}
