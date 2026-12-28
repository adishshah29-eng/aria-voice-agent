import { useState } from 'react';
import type { Order } from '../../shared/types.ts';

// Keeps the details Aria asks for in view during a test call.
export function TestCustomer({ orders }: { orders: Order[] }) {
  const [chosen, setChosen] = useState('');
  const order = orders.find(({ id }) => id === chosen) ?? orders[0];
  if (!order) return null;

  return (
    <section className="customer" aria-label="Test customer">
      <label>
        <span>Call as</span>
        <select value={order.id} onChange={(event) => setChosen(event.target.value)}>
          {orders.map(({ id, customer }) => (
            <option key={id} value={id}>{customer}</option>
          ))}
        </select>
      </label>
      <dl>
        <div>
          <dt>Order ID</dt>
          <dd>{order.id}</dd>
        </div>
        <div>
          <dt>Phone ends in</dt>
          <dd>{order.phoneLast4}</dd>
        </div>
        <div>
          <dt>{order.items}</dt>
          <dd>{order.status}</dd>
        </div>
      </dl>
    </section>
  );
}
