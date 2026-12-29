import type { Handoff, Order } from '../shared/types.ts';
import { findOrder, markCancelled } from './orders.ts';
import { rulesFor } from './policies.ts';
import { asksToCancel, isClearYes, joinParts, spokenDigits, spokenOrderId, isOnlyNumbers } from './spoken.ts';

const MAX_FAILED_CHECKS = 5;

const text = (description: string) => ({ type: 'string', description });

// What Gemini is told about each tool.
const TOOL_DECLARATIONS = [
  {
    name: 'get_order_details',
    description: 'Looks up an order and verifies the customer. Do not use it until the customer has said both the order ID and the last 4 digits of their phone number.',
    parameters: {
      type: 'object',
      properties: {
        order_id: text('For example ORD-103'),
        phone_last4: text('Exactly the 4 digits the customer said. Never guess them.'),
        purpose: {
          type: 'string',
          enum: ['cancel', 'damaged', 'other'],
          description: 'What the customer has said they want: to cancel, to report a damaged product, or anything else',
        },
      },
      required: ['order_id', 'phone_last4', 'purpose'],
    },
  },
  {
    name: 'cancel_order',
    description:
      'Cancels an order for a verified customer. Use it after they clearly say yes to your confirmation question. ' +
      'If you have not asked yet, using it tells you what to ask.',
    parameters: { type: 'object', properties: { order_id: text('For example ORD-103') }, required: ['order_id'] },
  },
  {
    name: 'transfer_to_human',
    description:
      'Passes the customer to a human. Use it only if the customer asks to talk to a person, or says yes after you offer one. ' +
      'Asking for a phone number or email is not asking for a transfer.',
    parameters: {
      type: 'object',
      properties: {
        reason: text('A few words in English, for example "Product arrived broken"'),
        summary: text('One or two English sentences telling the human what happened and what the customer wants'),
      },
      required: ['reason', 'summary'],
    },
  },
  {
    // Our server hangs up only after Aria's goodbye has been heard.
    name: 'end_call',
    description:
      'Ends the call. Only for a customer who says goodbye, asks to end the call or says they need nothing else. ' +
      'Never for "thank you" or "okay" alone.',
  },
];

interface ToolEvents {
  onOrdersChanged: () => void;
  onHandoff: (handoff: Handoff) => void;
}

// The tools for one call. The rules live here, in code, because an AI model
// can be talked out of an instruction but not out of an `if` statement.
export function createTools(events: ToolEvents) {
  // IDs of orders this caller has proved are theirs. The order itself is always
  // looked up again, in case someone resets the demo data during the call.
  const verified = new Set<string>();
  let latestOrderId: string | null = null;
  let failedChecks = 0;
  let handedOff = false;
  let customerTurn = 0;
  let customerText = '';
  let digitsHeard = ''; // Every digit the customer has said on this call.
  // The latest order ID and phone digits taken straight from the customer's words.
  let heardOrderId: string | null = null;
  let heardPhone: string | null = null;
  let beforeThisTurn = { digitsHeard, heardOrderId: null as string | null, heardPhone: null as string | null };
  let checkedPair = ''; // The last pair looked up, so the same one is not suggested twice.
  let awaitingYes: { orderId: string; askedAtTurn: number } | null = null;

  // Remembers that Aria is about to ask, so only a yes after this counts.
  function askToConfirm(order: Order) {
    awaitingYes = { orderId: order.id, askedAtTurn: customerTurn };
    return `Not cancelled yet. Repeat the order (${order.id}, ${order.items}, ${order.price} rupees) and ask if they are sure they want to cancel it. If they have just said no, leave the order as it is. After a clear yes, use cancel_order.`;
  }

  // Left to decide alone, Gemini sometimes said "I'm transferring you" without
  // doing it. So the lookup itself starts a cancellation or a damage handoff.
  function nextStep(purpose: string, order: Order) {
    if (purpose === 'cancel' && order.status === 'Processing') return askToConfirm(order);
    if (purpose === 'damaged') {
      const { next_step } = transferToHuman({
        reason: 'Product arrived damaged',
        summary: `Customer reports that ${order.items} arrived damaged. Order ${order.id} was ${order.timing}. ${rulesFor(order).damage ?? ''}`.trim(),
      });
      return `Already transferred to a human. ${next_step}`;
    }
    return 'Answer the customer using the order and rules below.';
  }

  function getOrderDetails(args: Record<string, unknown>) {
    if (failedChecks >= MAX_FAILED_CHECKS) {
      return { verified: false, next_step: 'Too many failed attempts. Do not try again. Offer a human.' };
    }
    let orderId = spokenOrderId(String(args.order_id ?? '')) ?? heardOrderId;
    let digits = spokenDigits(String(args.phone_last4 ?? ''));
    // Gemini can garble numbers it passes on, such as "double one seven seven".
    // If its version does not match, trust what the customer actually said.
    if (!orderId || findOrder(orderId)?.phoneLast4 !== digits) {
      orderId = heardOrderId ?? orderId;
      digits = heardPhone ?? digits;
    }
    if (!orderId) return { verified: false, next_step: 'Ask for the order ID. It looks like ORD followed by 3 digits.' };
    if (digits.length !== 4) return { verified: false, next_step: 'Ask for the last 4 digits of their phone number.' };

    checkedPair = `${orderId} ${digits}`;
    const order = findOrder(orderId);
    if (order?.phoneLast4 !== digits) {
      // Gemini sometimes fills in numbers nobody said. That is not the customer's mistake.
      if (!digitsHeard.includes(digits) || !digitsHeard.includes(orderId.slice(4))) {
        return {
          verified: false,
          next_step: 'The customer has not clearly said both yet. Ask for the order ID and the last 4 digits of their phone number.',
        };
      }
      failedChecks++;
      // The same answer for both mistakes, so nobody can find out which orders exist.
      return {
        verified: false,
        next_step: `The order ID ${orderId} and digits ${digits} do not match our records. Share nothing about the order. Ask the customer to check them. If they correct only one, use the tool again with the other one you already have.`,
      };
    }
    verified.add(order.id);
    latestOrderId = order.id;
    const { phoneLast4: _, daysSinceDelivery: __, ...details } = order;
    return { verified: true, next_step: nextStep(String(args.purpose), order), order: { ...details, price: `${order.price} rupees` }, rules: rulesFor(order) };
  }

  function cancelOrder(args: Record<string, unknown>) {
    const orderId = spokenOrderId(String(args.order_id ?? ''));
    const order = orderId && verified.has(orderId) ? findOrder(orderId) : undefined;
    if (!order) return { cancelled: false, next_step: 'Verify the customer with get_order_details first.' };
    if (order.status !== 'Processing') {
      return { cancelled: false, status: order.status, next_step: rulesFor(order).cancellation };
    }

    // The yes must come after Aria asked. Two turns are allowed because
    // a pause can split "Yes. Please cancel it." into two.
    const turnsSinceAsked = awaitingYes?.orderId === order.id ? customerTurn - awaitingYes.askedAtTurn : 0;
    const saidYes = turnsSinceAsked >= 1 && turnsSinceAsked <= 2 && isClearYes(customerText);
    if (!saidYes) return { cancelled: false, next_step: askToConfirm(order) };
    awaitingYes = null;
    if (!markCancelled(order)) return { cancelled: false, status: order.status, next_step: rulesFor(order).cancellation };
    events.onOrdersChanged();
    return { cancelled: true, order_id: order.id, status: order.status };
  }

  function transferToHuman(args: Record<string, unknown>) {
    if (handedOff) return { transferred: true, next_step: 'Already done. Answer the customer normally.' };
    handedOff = true;
    const order = latestOrderId ? findOrder(latestOrderId) : undefined;
    const handoff: Handoff = {
      // Only a verified name is passed on. Anyone can claim to be a customer.
      customer: order?.customer ?? 'Not verified',
      orderId: order?.id ?? null,
      reason: String(args.reason ?? 'Customer asked for a human'),
      summary: String(args.summary ?? ''),
    };
    events.onHandoff(handoff);
    return {
      transferred: true,
      next_step: 'Tell the customer you are connecting them to a person from the team, who already has their details. Do not promise a time or an outcome.',
    };
  }

  return {
    // One handoff is enough. Removing the tool afterwards stops Gemini using it again and again.
    declarations: () => TOOL_DECLARATIONS.filter((tool) => !(handedOff && tool.name === 'transfer_to_human')),
    // Without these two, Gemini sometimes asked again for a number the customer had already given.
    halfKnown() {
      if (verified.size > 0) return '';
      if (heardOrderId && !heardPhone) {
        return `(The customer has already given order ID ${heardOrderId}. If you need to check who they are, ask only for the last 4 digits of their phone number.)`;
      }
      if (heardPhone && !heardOrderId) {
        return '(The customer has already given the last 4 digits of their phone number. If you need to check who they are, ask only for the order ID.)';
      }
      return '';
    },
    hint() {
      const pair = `${heardOrderId} ${heardPhone}`;
      if (!heardOrderId || !heardPhone || pair === checkedPair || verified.has(heardOrderId)) return '';
      return `(The customer has now given both order ID ${heardOrderId} and phone digits ${heardPhone}. Use get_order_details with them now.)`;
    },
    // Whether this message is just the 4 phone digits (or those plus the order ID),
    // so there is no need to wait and see if the customer has more to say.
    completesNumbers: (text: string) => isOnlyNumbers(text) && [4, 7].includes(spokenDigits(text).length),
    // Whether Aria is about to use a tool: both numbers are known, or the
    // customer has just said yes to cancelling.
    aboutToAct() {
      const confirming = awaitingYes !== null && customerTurn - awaitingYes.askedAtTurn <= 2 && isClearYes(customerText);
      return confirming || this.hint() !== '';
    },
    // For the call record. An unverified order counts only if it exists.
    facts() {
      const heard = heardOrderId && findOrder(heardOrderId) ? heardOrderId : null;
      return { orderId: latestOrderId ?? heard, verified: verified.size > 0 };
    },
    // Call this for every customer message, so a "yes" can be matched to the question before it.
    // If they paused halfway, `continues` is the first part: "ORD one", then "zero three".
    onCustomerTurn(said: string, continues = '') {
      const whole = joinParts(continues, said);
      if (!continues) customerTurn++;
      customerText = whole;
      // Read the number again from the whole message, unless that does not make a full number.
      const joined = continues !== '' && [3, 4, 7, 10].includes(spokenDigits(whole).length);
      if (joined) ({ digitsHeard, heardOrderId, heardPhone } = beforeThisTurn);
      else beforeThisTurn = { digitsHeard, heardOrderId, heardPhone };
      const digits = spokenDigits(joined ? whole : said);
      digitsHeard += digits + ' ';
      // An order ID has 3 digits and the phone check has 4. People may say both together.
      if (digits.length === 3 || digits.length === 7) heardOrderId = `ORD-${digits.slice(0, 3)}`;
      // Some people read out their whole 10-digit number, so its last 4 are used.
      if ([4, 7, 10].includes(digits.length)) heardPhone = digits.slice(-4);
    },
    // Call this with what the customer heard Aria say. She sometimes asks "are you
    // sure?" before using cancel_order. That counts, or the customer would be asked twice.
    onAriaSaid(said: string) {
      const order = latestOrderId ? findOrder(latestOrderId) : undefined;
      if (order?.status !== 'Processing' || !asksToCancel(said)) return;
      const named = said.match(/ORD\W*(\d{3})/i)?.[1];
      if (named && !order.id.endsWith(named)) return; // She asked about a different order.
      awaitingYes = { orderId: order.id, askedAtTurn: customerTurn };
    },
    run(name: string, args: Record<string, unknown>): Record<string, unknown> {
      if (name === 'get_order_details') return getOrderDetails(args);
      if (name === 'cancel_order') return cancelOrder(args);
      if (name === 'transfer_to_human') return transferToHuman(args);
      return { error: `There is no tool called ${name}.` };
    },
  };
}
