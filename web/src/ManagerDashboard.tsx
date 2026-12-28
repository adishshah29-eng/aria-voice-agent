import { useRef, useState } from 'react';
import { buildDashboard, inPeriod, outcomeOf, timelineOf, whyFollowUp, type Outcome, type Period } from '../../shared/dashboard.ts';
import type { CallListItem } from '../../shared/types.ts';
import { started } from './CallHistory.tsx';
import { readable } from './CallRecord.tsx';
import { callCount, OUTCOME_NAMES, OutcomeChart, QualityChart, ReasonChart, slotName, TimeChart } from './Charts.tsx';
import { CallPicture, Shelf } from './Illustrations.tsx';

interface Props {
  calls: CallListItem[];
  error: string | null;
  onOpen: (id: number) => void;
}

const PERIODS: { id: Period; name: string }[] = [
  { id: 'today', name: 'Today' },
  { id: 'week', name: 'Last 7 days' },
  { id: 'all', name: 'All' },
];

// What the list shows. Choosing part of a graph changes it.
type Pick =
  | { by: 'follow-up' }
  | { by: 'all' }
  | { by: 'outcome'; value: Outcome }
  | { by: 'reason'; value: string }
  | { by: 'time'; value: number };

// How Aria is doing across the saved calls, and which ones need a person.
export function ManagerDashboard({ calls, error, onOpen }: Props) {
  const [period, setPeriod] = useState<Period>('all');
  const [pick, setPick] = useState<Pick>({ by: 'follow-up' });
  const list = useRef<HTMLElement>(null);

  const { handled, silent, outcomes, reasons, scored, averageScore, followUps } = buildDashboard(inPeriod(calls, period));
  const timeline = timelineOf(handled);
  const resolved = outcomes.find(({ outcome }) => outcome === 'RESOLVED')!.count;

  // Choosing the same part again goes back to the follow-ups.
  function choose(next: Pick) {
    const same = 'value' in next && 'value' in pick && next.by === pick.by && next.value === pick.value;
    setPick(same ? { by: 'follow-up' } : next);
    list.current?.scrollIntoView({ block: 'nearest' }); // On a phone the list is further down.
  }

  function choosePeriod(next: Period) {
    setPeriod(next);
    setPick({ by: 'follow-up' });
  }

  const slot = pick.by === 'time' ? timeline.slots.find(({ start }) => start === pick.value) : undefined;
  const [listName, listed] =
    pick.by === 'follow-up' ? ['Need a follow-up', followUps]
    : pick.by === 'all' ? ['All calls', handled]
    : pick.by === 'outcome' ? [OUTCOME_NAMES[pick.value], handled.filter((call) => outcomeOf(call) === pick.value)]
    : pick.by === 'reason' ? [readable(pick.value), handled.filter(({ record }) => record.customer_intent === pick.value)]
    : [slotName(timeline.unit, pick.value), slot?.calls ?? []];

  if (error) return <p role="alert">{error}</p>;

  return (
    <div className="dashboard">
      <header>
        <div>
          <h2>
            {handled.length > 0 ? `Aria resolved ${resolved} of ${callCount(handled.length)}` : 'No calls here yet'}
          </h2>
          <p>
            {handled.length === 0
              ? 'Start a call with Aria, or choose a longer period.'
              : followUps.length === 0
                ? 'Nothing needs a follow-up.'
                : `${callCount(followUps.length)} ${followUps.length === 1 ? 'needs' : 'need'} someone to follow up.`}
            {silent > 0 && ` ${callCount(silent)} where nobody spoke ${silent === 1 ? 'is' : 'are'} not counted.`}
          </p>
          <div className="periods" role="group" aria-label="Period">
            {PERIODS.map(({ id, name }) => (
              <button key={id} type="button" aria-pressed={period === id} onClick={() => choosePeriod(id)}>{name}</button>
            ))}
          </div>
        </div>
        <Shelf />
      </header>

      {handled.length > 0 && (
        <div className="insights">
          <div className="graphs">
            <section aria-label="How calls ended">
              <h3>How calls ended</h3>
              <OutcomeChart outcomes={outcomes} picked={pick.by === 'outcome' ? pick.value : null} onPick={(value) => choose({ by: 'outcome', value })} />
            </section>
            <section aria-label="Why customers call">
              <h3>Why customers call</h3>
              <ReasonChart reasons={reasons} picked={pick.by === 'reason' ? pick.value : null} onPick={(value) => choose({ by: 'reason', value })} />
            </section>
            <section aria-label="When customers call">
              <h3>When customers call</h3>
              <TimeChart timeline={timeline} picked={pick.by === 'time' ? pick.value : null} onPick={(value) => choose({ by: 'time', value })} />
            </section>
            {averageScore !== null && (
              <section aria-label="Quality score">
                <h3>Quality score: {averageScore} on average</h3>
                <QualityChart scored={scored} onOpen={onOpen} />
              </section>
            )}
          </div>

          <section className="picked" ref={list} aria-label="Calls">
            <h3 role="status">{listName} <span>{listed.length}</span></h3>
            <div className="periods" role="group" aria-label="Which calls to list">
              <button type="button" aria-pressed={pick.by === 'follow-up'} onClick={() => setPick({ by: 'follow-up' })}>Follow-ups</button>
              <button type="button" aria-pressed={pick.by === 'all'} onClick={() => setPick({ by: 'all' })}>All calls</button>
            </div>
            {listed.length === 0 && <p>No calls to show.</p>}
            <ul key={listName}>
              {listed.map((call) => {
                const why = whyFollowUp(call);
                return (
                  <li key={call.id}>
                    <button type="button" onClick={() => onOpen(call.id)}>
                      <CallPicture orderId={call.record.order_id} />
                      <span>
                        <strong className={why.length > 0 ? 'attention' : undefined}>{why.join(', ') || OUTCOME_NAMES[outcomeOf(call)]}</strong>
                        <span className="summary">{call.record.call_summary || 'Open the call to read what was said.'}</span>
                        <span className="when">{call.record.call_id}, {started(call.startedAt)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
