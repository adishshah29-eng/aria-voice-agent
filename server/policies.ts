import type { Order } from '../shared/types.ts';

const RETURN_DAYS = 7;
const DAMAGE_REPORT_DAYS = 2; // 48 hours

export const POLICIES = `- Shipping: free on orders of 499 rupees or more, otherwise 50 rupees. Delivery takes 3 to 5 business days.
- Returns: within 7 days of delivery, only if unopened, unused and in the original packaging.
- Damaged items: must be reported within 48 hours of delivery, with photos, to get a replacement.
- Cancellation: only while the order is in Processing. Once it is Shipped or Out for Delivery it cannot be cancelled, but the customer may refuse it at the door.
- Cash on Delivery: available for orders up to 2,500 rupees. The customer can pay by cash or UPI at the door.
- Discounts: share only an offer written in the manager's instructions. If there is none, say there are no offers right now.
- Skin or health problems: never give medical advice. Suggest seeing a doctor.`;

// Date rules are worked out here, because AI models make mistakes with dates.
export function rulesFor(order: Order) {
  const { status, daysSinceDelivery: days } = order;
  const cancellation =
    status === 'Processing'
      ? 'Can be cancelled.'
      : status === 'Shipped' || status === 'Out for Delivery'
        ? 'Cannot be cancelled now, but the customer may refuse it at the door.'
        : `Cannot be cancelled because it is already ${status.toLowerCase()}.`;
  if (days === null) return { cancellation, return: 'Not delivered, so a return does not apply.' };
  return {
    cancellation,
    return:
      days <= RETURN_DAYS
        ? 'Within the 7-day return window. Allowed only if unopened, unused and in original packaging.'
        : 'The 7-day return window has passed, so it cannot be returned.',
    damage:
      days <= DAMAGE_REPORT_DAYS
        ? 'Within the 48-hour window to report damage. Photos are needed.'
        : 'The 48-hour window to report damage has passed. Do not promise a replacement.',
  };
}
