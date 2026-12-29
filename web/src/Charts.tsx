import { useState } from 'react';
import type { Dashboard, Outcome, Timeline } from '../../shared/dashboard.ts';
import { gradeOf, type CallListItem } from '../../shared/types.ts';
import { readable } from './CallRecord.tsx';
import { ReasonPicture } from './Illustrations.tsx';

export const OUTCOME_NAMES: Record<Outcome, string> = {
  RESOLVED: 'Resolved by Aria',
  HANDED_OFF: 'Handed to a human',
  UNRESOLVED: 'Not resolved',
  UNKNOWN: 'No summary',
};

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;
export const callCount = (count: number) => `${count} ${count === 1 ? 'call' : 'calls'}`;

interface OutcomeProps {
  outcomes: Dashboard['outcomes'];
  picked: Outcome | null;
  onPick: (outcome: Outcome) => void;
}

// A ring for the shape, and buttons beside it for the exact numbers.
export function OutcomeChart({ outcomes, picked, onPick }: OutcomeProps) {
  const [pointedAt, setPointedAt] = useState<Outcome | null>(null);
  const shown = outcomes.filter(({ count }) => count > 0);
  const total = shown.reduce((sum, { count }) => sum + count, 0);
  const inMiddle = shown.find(({ outcome }) => outcome === (pointedAt ?? picked)) ?? shown[0]!;
  const gap = shown.length > 1 ? 1 : 0;
  let before = 0;

  return (
    <div className="outcomes" onPointerLeave={() => setPointedAt(null)}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {shown.map(({ outcome, count }) => {
          const share = (count / total) * 100;
          const start = before;
          before += share;
          return (
            <circle
              key={outcome}
              className={`${outcome}${picked && picked !== outcome ? ' faded' : ''}`}
              cx="60"
              cy="60"
              r="50"
              pathLength="100"
              strokeDasharray={`${Math.max(share - gap, 0.5)} 100`}
              strokeDashoffset={-start}
              onPointerEnter={() => setPointedAt(outcome)}
              onClick={() => onPick(outcome)}
            />
          );
        })}
        <text x="60" y="68">{percent(inMiddle.count, total)}</text>
      </svg>
      <ul>
        {shown.map(({ outcome, count }) => (
          <li key={outcome}>
            <button
              type="button"
              aria-pressed={picked === outcome}
              onClick={() => onPick(outcome)}
              onPointerEnter={() => setPointedAt(outcome)}
              onFocus={() => setPointedAt(outcome)}
              onBlur={() => setPointedAt(null)}
            >
              <i className={outcome} />
              <span>{OUTCOME_NAMES[outcome]}</span>
              <b>{count}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const hour = (time: number) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const day = (time: number) => new Date(time).toLocaleDateString([], { day: 'numeric', month: 'short' });
export const slotName = (unit: Timeline['unit'], start: number) =>
  unit === 'hour' ? `${day(start)}, from ${hour(start)}` : unit === 'day' ? day(start) : `Week of ${day(start)}`;

interface TimeProps {
  timeline: Timeline;
  picked: number | null;
  onPick: (start: number) => void;
}

export function TimeChart({ timeline: { unit, slots }, picked, onPick }: TimeProps) {
  const most = Math.max(...slots.map(({ calls }) => calls.length));
  const labelEvery = Math.ceil(slots.length / 7); // So the labels never touch.
  return (
    <ol className="columns">
      {slots.map(({ start, calls: { length } }, index) => (
        <li key={start}>
          <button
            type="button"
            disabled={length === 0}
            aria-pressed={picked === start}
            aria-label={`${slotName(unit, start)}: ${callCount(length)}`}
            onClick={() => onPick(start)}
          >
            <span className="count">{length || ''}</span>
            <span className="column" style={{ height: `${(length / most) * 100}%` }} />
          </button>
          <span className="label" aria-hidden="true">{index % labelEvery === 0 && (unit === 'hour' ? hour(start) : day(start))}</span>
        </li>
      ))}
    </ol>
  );
}

interface ReasonProps {
  reasons: Dashboard['reasons'];
  picked: string | null;
  onPick: (intent: string) => void;
}

export function ReasonChart({ reasons, picked, onPick }: ReasonProps) {
  const most = reasons[0]?.count ?? 1;
  return (
    <ul className="reasons">
      {reasons.map(({ intent, count }) => (
        <li key={intent}>
          <button type="button" aria-pressed={picked === intent} onClick={() => onPick(intent)}>
            <ReasonPicture intent={intent} />
            <span>{readable(intent)}</span>
            <b>{count}</b>
            <span className="bar" style={{ width: `${(count / most) * 100}%` }} />
          </button>
        </li>
      ))}
    </ul>
  );
}

const MOST_SCORES = 24;

// One column per call, oldest first. Each opens its call.
export function QualityChart({ scored, onOpen }: { scored: CallListItem[]; onOpen: (id: number) => void }) {
  const [pointedAt, setPointedAt] = useState<CallListItem | null>(null);
  const shown = scored.slice(-MOST_SCORES);
  const notGood = scored.filter(({ quality }) => gradeOf(quality!.total) !== 'Good').length;
  return (
    <>
      <p className="readout">
        {pointedAt
          ? `${pointedAt.record.call_id} scored ${pointedAt.quality!.total} out of 100, ${gradeOf(pointedAt.quality!.total).toLowerCase()}`
          : notGood === 0
            ? `All ${callCount(scored.length)} were good, with 85 or more. Choose one to open it.`
            : `${notGood} of ${callCount(scored.length)} scored under 85. Choose one to see why.`}
      </p>
      <ol className="columns scores" onPointerLeave={() => setPointedAt(null)}>
        {shown.map((call) => (
          <li key={call.id}>
            <button
              type="button"
              aria-label={`Open ${call.record.call_id}, scored ${call.quality!.total} out of 100`}
              onClick={() => onOpen(call.id)}
              onPointerEnter={() => setPointedAt(call)}
              onFocus={() => setPointedAt(call)}
              onBlur={() => setPointedAt(null)}
            >
              <span className={gradeOf(call.quality!.total) !== 'Good' ? 'column lost' : 'column'} style={{ height: `${Math.max(call.quality!.total, 3)}%` }} />
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
