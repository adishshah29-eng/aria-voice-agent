import { useEffect, useState } from 'react';
import type { Order } from '../../shared/types.ts';

// The sample orders shown in the test helper box.
export function useOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  async function load(path: string, method: 'GET' | 'POST', problem: string) {
    try {
      const response = await fetch(path, { method });
      if (!response.ok) throw new Error(String(response.status));
      setOrders(await response.json());
      setOrdersError(null);
    } catch {
      setOrdersError(problem);
    }
  }

  useEffect(() => {
    void load('/api/orders', 'GET', 'The sample orders could not be loaded. Refresh the page to try again.');
  }, []);

  const reset = () => load('/api/orders/reset', 'POST', 'The demo data could not be reset. Please try again.');

  return { orders, ordersError, setOrders, reset };
}
