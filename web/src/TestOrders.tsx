import type { Order } from '../../shared/types.ts';

interface Props {
  orders: Order[];
  error: string | null;
  onReset: () => void;
}

export function TestOrders({ orders, error, onReset }: Props) {
  return (
    <section className="orders" aria-label="Test helper">
      <h2>Orders to test with</h2>
      <p>Aria asks for the order ID and the last 4 digits of the phone number.</p>
      {error && <p role="alert">{error}</p>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Phone digits</th>
              <th>Items</th>
              <th>Price</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>{order.id}</td>
                <td>{order.customer}</td>
                <td>{order.phoneLast4}</td>
                <td>{order.items}</td>
                <td>₹{order.price.toLocaleString('en-IN')}</td>
                <td>
                  {order.status}, {order.timing}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="text-button" onClick={onReset}>Reset demo data</button>
    </section>
  );
}
