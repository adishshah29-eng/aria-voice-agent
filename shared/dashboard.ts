import { gradeOf, type CallListItem } from './types.ts';

// How a call ended, in the order the page shows them.
export const OUTCOMES = ['RESOLVED', 'HANDED_OFF', 'UNRESOLVED', 'UNKNOWN'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export type Period = 'today' | 'week' | 'all';

export interface TimeSlot {
  start: number;
  calls: CallListItem[];
}

export interface Timeline {
  unit: 'hour' | 'day' | 'week';
  slots: TimeSlot[]; // Oldest first, with empty slots kept so gaps are visible.
}

export interface Dashboard {
  handled: CallListItem[]; // Newest first.
  silent: number; // Calls where nobody spoke. They count nowhere else.
  outcomes: { outcome: Outcome; count: number }[];
  reasons: { intent: string; count: number }[]; // Most common first.
  scored: CallListItem[]; // Oldest first.
  averageScore: number | null;
  followUps: CallListItem[];
}

// Works out the manager's numbers from the saved calls.
export function buildDashboard(calls: CallListItem[]): Dashboard {
  const handled = calls.filter(({ record }) => record.language !== 'Unknown');
  const scored = handled.filter(({ quality }) => quality).reverse();
  const total = scored.reduce((sum, { quality }) => sum + quality!.total, 0);
  const reasons = Map.groupBy(handled, ({ record }) => record.customer_intent);
  reasons.delete('UNKNOWN');

  return {
    handled,
    silent: calls.length - handled.length,
    outcomes: OUTCOMES.map((outcome) => ({ outcome, count: handled.filter((call) => outcomeOf(call) === outcome).length })),
    reasons: [...reasons].map(([intent, { length }]) => ({ intent, count: length })).sort((a, b) => b.count - a.count),
    scored,
    averageScore: scored.length ? Math.round(total / scored.length) : null,
    followUps: handled.filter((call) => whyFollowUp(call).length > 0),
  };
}

export function outcomeOf({ record }: CallListItem): Outcome {
  return OUTCOMES.find((outcome) => outcome === record.resolution_status) ?? 'UNKNOWN';
}

// Everything that means a person should look at this call.
export function whyFollowUp({ record, summaryState, quality }: CallListItem): string[] {
  const why: string[] = [];
  if (record.handed_off_to_human) why.push('Waiting for a human');
  if (record.resolution_status === 'UNRESOLVED') why.push('Not resolved');
  if (record.customer_sentiment === 'NEGATIVE') why.push('Unhappy customer');
  if (quality?.mistakes.some(({ serious }) => serious)) why.push('Aria made a serious mistake');
  else if (quality && gradeOf(quality.total) === 'Poor') why.push('Poor call quality');
  if (summaryState === 'failed') why.push('No summary, please read it');
  return why;
}

export function inPeriod(calls: CallListItem[], period: Period, now = new Date()): CallListItem[] {
  if (period === 'all') return calls;
  const from = startOf('day', now);
  if (period === 'week') from.setDate(from.getDate() - 6); // Today and the six days before it.
  return calls.filter(({ startedAt }) => Date.parse(startedAt) >= from.getTime());
}

const MOST_DAYS = 14; // Beyond this, days become too thin to read, so weeks are used.

// Groups calls by hour, day or week, whichever suits how far apart they are.
export function timelineOf(calls: CallListItem[]): Timeline {
  if (calls.length === 0) return { unit: 'day', slots: [] };
  const times = calls.map(({ startedAt }) => Date.parse(startedAt));
  const first = new Date(Math.min(...times));
  const last = Math.max(...times);
  const oneDay = startOf('day', first).getTime() === startOf('day', new Date(last)).getTime();
  const days = (last - startOf('day', first).getTime()) / 86_400_000;
  const unit = oneDay ? 'hour' : days <= MOST_DAYS ? 'day' : 'week';

  const slots: TimeSlot[] = [];
  for (const slot = startOf(unit, first); slot.getTime() <= last; ) {
    const start = slot.getTime();
    if (unit === 'hour') slot.setHours(slot.getHours() + 1);
    else slot.setDate(slot.getDate() + (unit === 'day' ? 1 : 7));
    slots.push({ start, calls: calls.filter((_, index) => times[index]! >= start && times[index]! < slot.getTime()) });
  }
  return { unit, slots };
}

function startOf(unit: Timeline['unit'], time: Date): Date {
  const start = new Date(time);
  start.setMinutes(0, 0, 0);
  if (unit !== 'hour') start.setHours(0);
  if (unit === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // Weeks start on Monday.
  return start;
}
