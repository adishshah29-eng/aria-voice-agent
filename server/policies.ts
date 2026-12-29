import { POLICIES } from '../shared/policies.ts';
import type { Order } from '../shared/types.ts';

const RETURN_DAYS = 7;
const DAMAGE_REPORT_DAYS = 2; // 48 hours

// The policies as Gemini reads them.
export const policyText = POLICIES.map(({ name, rule }) => `- ${name}: ${rule}`).join('\n');

// Date rules are worked out here, because AI models make mistakes with dates.
export function rulesFor(order: Order) {
  const { status, daysSinceDelivery: days } = order;
  const cancellation =
    status === 'Processing'
      ? 'Can be cancelled.'
      : status === 'Shipped' || status === 'Out for Delivery'
        ? 'Cannot be cancelled now, but the customer may refuse it at the door.'
        : `Cannot be cancelled because it is already ${status.toLowerCase()}.`;
  // Without this, the backup models sometimes made up a refund time.
  const refund = 'You do not know how long a refund takes. If asked, say so and offer a human.';
  if (days === null) return { cancellation, refund, return: 'Not delivered, so a return does not apply.' };
  return {
    cancellation,
    refund,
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
