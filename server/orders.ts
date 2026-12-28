import type { Order } from '../shared/types.ts';

// The six test orders from the assignment.
const SAMPLE_ORDERS: Order[] = [
  { id: 'ORD-101', customer: 'Priya Sharma', phoneLast4: '4321', items: 'Vitamin C Serum (30ml)', price: 699, payment: 'Prepaid', status: 'Out for Delivery', courier: 'BlueDart', trackingId: 'BD-982103', timing: 'expected by 6 PM today', daysSinceDelivery: null },
  { id: 'ORD-102', customer: 'Rahul Verma', phoneLast4: '8890', items: 'Hydrating Sunscreen SPF 50', price: 499, payment: 'Prepaid', status: 'Delivered', courier: 'Delhivery', trackingId: 'DL-441029', timing: 'delivered 14 days ago', daysSinceDelivery: 14 },
  { id: 'ORD-103', customer: 'Ananya Patel', phoneLast4: '1177', items: 'Green Tea Face Wash + Toner', price: 850, payment: 'Cash on Delivery', status: 'Processing', courier: null, trackingId: null, timing: 'ordered 3 hours ago', daysSinceDelivery: null },
  { id: 'ORD-104', customer: 'Karan Mehta', phoneLast4: '5602', items: 'Night Repair Cream', price: 1250, payment: 'Prepaid', status: 'Delivered', courier: 'BlueDart', trackingId: 'BD-982377', timing: 'delivered 3 days ago', daysSinceDelivery: 3 },
  { id: 'ORD-105', customer: 'Sneha Iyer', phoneLast4: '7345', items: 'Skincare Gift Box', price: 2799, payment: 'Prepaid', status: 'Shipped', courier: 'Delhivery', trackingId: 'DL-441506', timing: 'expected in 2 days', daysSinceDelivery: null },
  { id: 'ORD-106', customer: 'Imran Khan', phoneLast4: '2468', items: 'Rose Toner (glass bottle)', price: 450, payment: 'Cash on Delivery', status: 'Delivered', courier: 'BlueDart', trackingId: 'BD-982410', timing: 'delivered yesterday', daysSinceDelivery: 1 },
];

let orders = structuredClone(SAMPLE_ORDERS);

export const listOrders = () => orders;
export const findOrder = (id: string) => orders.find((order) => order.id === id);

export function resetOrders() {
  orders = structuredClone(SAMPLE_ORDERS);
}

export const cancelledOrderIds = () => orders.filter((order) => order.status === 'Cancelled').map((order) => order.id);

// Used when the server starts, to bring back orders cancelled before it stopped.
export function restoreCancelled(ids: string[]) {
  for (const id of ids) {
    const order = findOrder(id);
    if (order) markCancelled(order);
  }
}

// The only way an order's status can change. Whoever calls it, the policy still holds.
export function markCancelled(order: Order): boolean {
  if (order.status !== 'Processing') return false;
  order.status = 'Cancelled';
  order.timing = 'cancelled at the customer\'s request';
  return true;
}
