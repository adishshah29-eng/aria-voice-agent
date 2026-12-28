import type { CallListItem } from '../../shared/types.ts';
import { readable } from './CallRecord.tsx';

interface Props {
  calls: CallListItem[];
  error: string | null;
  openId: number | null;
  onOpen: (id: number) => void;
}

export function CallHistory({ calls, error, openId, onOpen }: Props) {
  return (
    <section className="history" aria-label="Call history">
      <h2>Past calls</h2>
      {error && <p role="alert">{error}</p>}
      {calls.length === 0 && !error && <p>Finished calls will appear here.</p>}
      {calls.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Call</th>
                <th>Started</th>
                <th>Customer wanted</th>
                <th>Order</th>
                <th>Result</th>
                <th>Quality</th>
              </tr>
            </thead>
            <tbody>
              {calls.map(({ id, startedAt, record, quality }) => (
                <tr key={id}>
                  <td>
                    <button type="button" aria-pressed={id === openId} onClick={() => onOpen(id)}>
                      {record.call_id}
                    </button>
                  </td>
                  <td>{new Date(startedAt).toLocaleString()}</td>
                  <td>{readable(record.customer_intent)}</td>
                  <td>{record.order_id ?? 'None'}</td>
                  <td>{readable(record.resolution_status)}</td>
                  <td>{quality ? `${quality.total}/100` : 'Not scored'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
