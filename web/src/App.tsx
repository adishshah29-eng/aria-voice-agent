import { useState } from 'react';
import { AfterCall } from './AfterCall.tsx';
import { AriaLight } from './AriaLight.tsx';
import { CallHistory } from './CallHistory.tsx';
import { CallRecord } from './CallRecord.tsx';
import { CallTimer } from './CallTimer.tsx';
import { ControlPanel } from './ControlPanel.tsx';
import { ManagerDashboard } from './ManagerDashboard.tsx';
import { Tabs } from './Tabs.tsx';
import { TestCustomer } from './TestCustomer.tsx';
import { TestOrders } from './TestOrders.tsx';
import { Transcript } from './Transcript.tsx';
import { WhatToTest } from './WhatToTest.tsx';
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

type Page = 'call' | 'history' | 'dashboard' | 'orders' | 'checks';

export function App() {
  const { orders, ordersError, setOrders, reset } = useOrders();
  const { settings, change, reset: resetSettings } = useSettings();
  const history = useCallHistory();
  const [page, setPage] = useState<Page>('call');
  const [savedId, setSavedId] = useState<number | null>(null); // The call that just ended.
  const { status, lines, handoff, notice, muted, error, start, end, voiceLevel } = useCall(settings, setOrders, (id) => {
    setSavedId(id);
    void history.open(id);
  });

  const onCall = status !== 'idle';

  function startCall() {
    setPage('call');
    setSavedId(null);
    start();
  }

  function openSavedCall(id: number) {
    if (history.openId !== id) void history.open(id);
    setPage('history');
  }

  return (
    <main className={onCall ? 'desk on-call' : 'desk'}>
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
            <button type="button" className="main-button" onClick={startCall}>Start Call</button>
          )}
        </div>
      </header>

      <Tabs
        open={page}
        onOpen={setPage}
        tabs={[
          {
            id: 'call',
            name: 'This call',
            content: (
              <div className="pair">
                <div className="conversation">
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
                  {savedId !== null && !onCall && (
                    <AfterCall details={history.openId === savedId ? history.details : null} onOpen={() => openSavedCall(savedId)} />
                  )}
                  <Transcript lines={lines} />
                  <TestCustomer orders={orders} />
                </div>
                <ControlPanel settings={settings} onCall={onCall} onChange={change} onReset={resetSettings} />
              </div>
            ),
          },
          {
            id: 'history',
            name: 'Past calls',
            content: (
              <div className={history.openId === null ? 'calls' : 'calls reading'}>
                <CallHistory calls={history.calls} error={history.historyError} openId={history.openId} onOpen={(id) => void history.open(id)} />
                {history.openId === null ? (
                  <p className="hint">Choose a call to see its summary, quality score and transcript.</p>
                ) : (
                  <CallRecord key={history.openId} details={history.details} onClose={history.close} />
                )}
              </div>
            ),
          },
          {
            id: 'dashboard',
            name: 'Dashboard',
            content: <ManagerDashboard calls={history.calls} error={history.historyError} onOpen={openSavedCall} />,
          },
          { id: 'orders', name: 'Test orders', content: <TestOrders orders={orders} error={ordersError} onReset={reset} /> },
          { id: 'checks', name: 'Rules and actions', content: <WhatToTest /> },
        ]}
      />
    </main>
  );
}
