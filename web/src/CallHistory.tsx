import type { CallListItem } from '../../shared/types.ts';
import { readable } from './CallRecord.tsx';

interface Props {
  calls: CallListItem[];
  error: string | null;
  openId: number | null;
  onOpen: (id: number) => void;
}

export const started = (time: string) => new Date(time).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function CallHistory({ calls, error, openId, onOpen }: Props) {
  return (
    <section className="history" aria-label="Call history">
      {error && <p role="alert">{error}</p>}
      {calls.length === 0 && !error && <p>Finished calls will appear here.</p>}
      <ul>
        {calls.map(({ id, startedAt, record, quality }) => (
          <li key={id}>
            <button type="button" aria-pressed={id === openId} onClick={() => onOpen(id)}>
              <strong>{readable(record.customer_intent)}</strong>
              <span className="marks">{quality ? `${quality.total}/100` : 'Not scored'}</span>
              <span>
                {readable(record.resolution_status)}
                {record.order_id && `, ${record.order_id}`}
              </span>
              <span className="when">{started(startedAt)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
