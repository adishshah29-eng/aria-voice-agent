import type { CallDetails, TranscriptEntry } from '../../shared/types.ts';
import { QualityReport } from './QualityReport.tsx';

const TOOL_NAMES: Record<string, string> = {
  get_order_details: 'Looked up an order',
  cancel_order: 'Used order cancellation',
  transfer_to_human: 'Transferred to a human',
};

const clock = (time: string) => new Date(time).toLocaleTimeString();

// Turns "CANCEL_ORDER" into "Cancel order".
export const readable = (value: string) => {
  const words = value.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

interface Props {
  details: CallDetails | null;
  onClose: () => void;
}

export function CallRecord({ details, onClose }: Props) {
  if (!details) return <p className="record">Opening the call record...</p>;
  const { record, transcript, summaryState } = details;
  const { speed, tone, reply_length } = record.voice_settings;
  const waiting = summaryState === 'pending';
  const judged = (value: string) => (waiting ? 'Working it out...' : readable(value));

  return (
    <section className="record" aria-label={`Record of ${record.call_id}`}>
      <h2>{record.call_id}</h2>
      <p>
        {waiting && 'Writing the summary...'}
        {summaryState === 'failed' && 'The summary could not be written, but the rest of the call was saved.'}
        {summaryState === 'ready' && record.call_summary}
      </p>
      <dl>
        <dt>Started</dt>
        <dd>{new Date(details.startedAt).toLocaleString()}</dd>
        <dt>Customer wanted</dt>
        <dd>{judged(record.customer_intent)}</dd>
        <dt>Result</dt>
        <dd>{judged(record.resolution_status)}</dd>
        <dt>Order</dt>
        <dd>{record.order_id ?? 'None'}</dd>
        <dt>Customer verified</dt>
        <dd>{record.customer_verified ? 'Yes' : 'No'}</dd>
        <dt>Handed over to a human</dt>
        <dd>{record.handed_off_to_human ? 'Yes' : 'No'}</dd>
        <dt>Tools used</dt>
        <dd>{record.tools_used.join(', ') || 'None'}</dd>
        <dt>Language</dt>
        <dd>{record.language}</dd>
        <dt>Customer mood</dt>
        <dd>{judged(record.customer_sentiment)}</dd>
        <dt>Voice settings</dt>
        <dd>
          {speed}x, {tone}, {reply_length} replies
        </dd>
      </dl>

      <QualityReport quality={details.quality} waiting={waiting} />

      <h3>Transcript</h3>
      <ol className="saved">
        {transcript.map((entry, index) => (
          <li key={index}>
            <time dateTime={entry.time}>{clock(entry.time)}</time>
            <p>
              <Entry entry={entry} />
            </p>
          </li>
        ))}
      </ol>

      <details>
        <summary>Record as JSON</summary>
        <pre>{JSON.stringify(record, null, 2)}</pre>
      </details>
      <button type="button" className="text-button" onClick={onClose}>Close record</button>
    </section>
  );
}

function Entry({ entry }: { entry: TranscriptEntry }) {
  if (entry.speaker === 'tool') return <em>{TOOL_NAMES[entry.tool] ?? entry.tool}</em>;
  if (entry.speaker === 'customer') return <><strong>Customer:</strong> {entry.text}</>;
  return (
    <>
      <strong>Aria:</strong> {entry.text}
      {entry.interrupted && <small> (interrupted)</small>}
      {entry.responseMs != null && <small> replied in {(entry.responseMs / 1000).toFixed(1)}s</small>}
    </>
  );
}
