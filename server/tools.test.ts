import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { Handoff } from '../shared/types.ts';
import { findOrder, resetOrders } from './orders.ts';
import { isClearYes, isOnlyNumbers, spokenDigits, spokenOrderId } from './spoken.ts';
import { createTools } from './tools.ts';

beforeEach(resetOrders);

function startCall() {
  const handoffs: Handoff[] = [];
  let changes = 0;
  const tools = createTools({ onOrdersChanged: () => changes++, onHandoff: (handoff) => handoffs.push(handoff) });
  const verify = (order_id: string, phone_last4: string) => tools.run('get_order_details', { order_id, phone_last4 });
  const cancel = (order_id: string) => tools.run('cancel_order', { order_id });
  return { say: tools.onCustomerTurn, aria: tools.onAriaSaid, run: tools.run, declarations: tools.declarations, hint: tools.hint, completesNumbers: tools.completesNumbers, aboutToAct: () => tools.aboutToAct(), verify, cancel, handoffs, changes: () => changes };
}

test('understands spoken numbers in English and Hindi', () => {
  assert.equal(spokenDigits('one one double seven'), '1177');
  assert.equal(spokenDigits('एक एक सात सात'), '1177');
  assert.equal(spokenDigits('५६०२'), '5602');
  for (const said of ['ORD-103', 'ord103', '103', 'o r d one zero three', 'ORD one oh three', 'O.R.D. 1 0 3']) {
    assert.equal(spokenOrderId(said), 'ORD-103', said);
  }
  assert.equal(spokenOrderId('my order'), null);
});

test('numbers alone do not count as a language', () => {
  for (const said of ['one one seven seven', '1177.', 'ORD 103', 'O R D one zero three', 'ORD 106, digits 2468', 'ORD103']) assert.ok(isOnlyNumbers(said), said);
  for (const said of ['My digits are 1177', 'Yes', 'हाँ 1177']) assert.ok(!isOnlyNumbers(said), said);
});

test('only a clear yes counts as a yes', () => {
  for (const said of ['Yes.', 'हाँ, कर दो', 'हां जी', 'Yes, please cancel it', 'Go ahead']) assert.ok(isClearYes(said), said);
  for (const said of ['No.', 'नहीं', "Don't cancel it", 'Wait', 'हाँ, नहीं रुको', 'Is it free to cancel?', 'Hmm']) {
    assert.ok(!isClearYes(said), said);
  }
});

test('shares nothing unless the order ID and phone digits both match', () => {
  const { say, verify } = startCall();
  say('103 9999, 999 1177, 101');
  for (const [id, digits] of [['ORD-103', '9999'], ['ORD-999', '1177'], ['ORD-101', '1177']] as const) {
    const result = verify(id, digits);
    assert.equal(result.verified, false);
    assert.doesNotMatch(JSON.stringify(result), /Ananya|Priya|Toner|Serum|Processing|Delivery/);
  }
  assert.equal(verify('ORD-103', '1177').verified, true);
});

test('never gives the phone digits to the AI model', () => {
  assert.doesNotMatch(JSON.stringify(startCall().verify('ORD-103', '1177')), /phoneLast4|1177/);
});

test('stops guessing after 5 failed checks, even with the right digits', () => {
  const { say, verify } = startCall();
  say('My order is 103');
  for (let i = 0; i < 5; i++) say('000' + i);
  for (let i = 0; i < 5; i++) verify('ORD-103', '000' + i);
  assert.equal(verify('ORD-103', '1177').verified, false);
});

test('does not blame the customer for numbers the AI made up', () => {
  const { say, verify } = startCall();
  say('My toner arrived broken');
  for (let i = 0; i < 6; i++) assert.match(String(verify('ORD-106', '1234').next_step), /has not clearly said/);
  say('ORD one zero six, two four six eight');
  assert.equal(verify('ORD-106', '2468').verified, true);
});

test('trusts what the customer said over a garbled version from the AI', () => {
  // From a real call: "ORD", "one zero three", then "Double one seven seven."
  const { say, verify } = startCall();
  say('ORD');
  say('one zero three');
  say('Four three two one');
  assert.equal(verify('ORD-103', '4321').verified, false);
  say('Double one seven seven.');
  assert.equal(verify('ORD-1177', '177').verified, true);
});

test('reminds Aria to look up a new pair of numbers, but only once', () => {
  const { say, run, verify, hint } = startCall();
  say('ORD one zero three');
  assert.equal(hint(), '');
  say('Four three two one');
  assert.match(hint(), /ORD-103.*4321/);
  verify('ORD-103', '4321');
  assert.equal(hint(), '');
  say('Double one seven seven');
  assert.match(hint(), /ORD-103.*1177/);
  run('get_order_details', { order_id: 'ORD-103', phone_last4: '1177', purpose: 'other' });
  assert.equal(hint(), '');
});

test('knows when the customer has given all the numbers', () => {
  const { completesNumbers } = startCall();
  for (const text of ['One one seven seven', 'double one seven seven', 'ORD 103, 1177']) assert.ok(completesNumbers(text), text);
  for (const text of ['one one seven', 'ORD one zero three', 'nine eight seven six five', '1177 and cancel it']) {
    assert.ok(!completesNumbers(text), text);
  }
});

test('knows when a lookup or cancellation is about to happen', () => {
  const { say, run, aboutToAct } = startCall();
  say('Cancel ORD 103');
  assert.equal(aboutToAct(), false);
  say('1177');
  assert.equal(aboutToAct(), true);
  run('get_order_details', { order_id: 'ORD-103', phone_last4: '1177', purpose: 'cancel' });
  say('No, keep it');
  assert.equal(aboutToAct(), false);
  say('Yes, cancel it');
  assert.equal(aboutToAct(), true);
});

test('does not hear the O in a spelled-out "O R D" as a zero', () => {
  // From a real call. "0101" was taken as phone digits, and the order ID was missed.
  const { say, hint } = startCall();
  say('Where is my order? O r d one zero one.');
  say('Four three two one.');
  assert.match(hint(), /ORD-101.*4321/);
});

test('takes the order ID and phone digits from one sentence', () => {
  const { say, verify } = startCall();
  say('ORD one zero three, double one double seven');
  assert.equal(verify('', '').verified, true);
});

test('offers the transfer tool only until it has been used', () => {
  const { run, declarations } = startCall();
  const names = () => declarations().map((tool) => tool.name);
  assert.ok(names().includes('transfer_to_human'));
  run('transfer_to_human', { reason: 'Asked', summary: '' });
  assert.ok(!names().includes('transfer_to_human'));
});

test('cancels only after a yes in a later turn', () => {
  const { say, verify, cancel, changes } = startCall();
  say('Yes, cancel ORD 103, digits 1177');
  verify('ORD-103', '1177');
  assert.equal(cancel('ORD-103').cancelled, false);
  assert.equal(cancel('ORD-103').cancelled, false, 'asking twice in one turn is not a confirmation');
  say('Yes.');
  assert.equal(cancel('ORD-103').cancelled, true);
  assert.equal(findOrder('ORD-103')?.status, 'Cancelled');
  assert.equal(changes(), 1);
  assert.equal(startCall().verify('ORD-103', '1177').verified, true, 'the next call can still look it up');
});

test('a lookup for a cancellation counts as asking, so one yes is enough', () => {
  const { say, run, cancel } = startCall();
  say('Yes, cancel ORD 103, digits 1177');
  run('get_order_details', { order_id: 'ORD-103', phone_last4: '1177', purpose: 'cancel' });
  assert.equal(cancel('ORD-103').cancelled, false, 'a yes from before the question does not count');
  say('Yes');
  assert.equal(cancel('ORD-103').cancelled, true);
});

test("Aria's own confirmation question counts, so the customer is not asked twice", () => {
  const { say, aria, verify, cancel } = startCall();
  say('ORD 103, digits 1177');
  verify('ORD-103', '1177');
  say('Please cancel this order');
  aria('Sure! Since your order is still processing, are you sure you want to cancel it?');
  say('Yes, please cancel it');
  assert.equal(cancel('ORD-103').cancelled, true);
});

test('a yes to any other question does not cancel', () => {
  const others = [
    'It can still be cancelled. Is there anything else you need?',
    'Would you like to cancel it or keep it?',
    "Are you sure you don't want to cancel it?",
    'क्या आप order cancel नहीं करना चाहते?',
    'Are you sure you want to cancel ORD 105?',
  ];
  for (const question of others) {
    const { say, aria, verify, cancel } = startCall();
    say('ORD 103, digits 1177');
    verify('ORD-103', '1177');
    aria(question);
    say('Yes');
    assert.equal(cancel('ORD-103').cancelled, false, question);
  }
});

test('does not cancel on a no, or on a yes to a much later question', () => {
  const { say, verify, cancel } = startCall();
  say('Cancel it');
  verify('ORD-103', '1177');
  cancel('ORD-103');
  say('No, keep it');
  assert.equal(cancel('ORD-103').cancelled, false);
  for (const said of ['What is the price?', 'And shipping?', 'Yes']) say(said);
  assert.equal(cancel('ORD-103').cancelled, false);
  assert.equal(findOrder('ORD-103')?.status, 'Processing');
});

test('refuses to cancel anything that is not in Processing', () => {
  for (const [id, digits] of [['ORD-101', '4321'], ['ORD-102', '8890'], ['ORD-105', '7345']] as const) {
    const { say, verify, cancel } = startCall();
    say('Cancel it');
    verify(id, digits);
    cancel(id);
    say('Yes');
    assert.equal(cancel(id).cancelled, false, id);
  }
});

test('refuses to cancel an order that was not verified', () => {
  const { say, verify, cancel } = startCall();
  verify('ORD-101', '4321');
  say('Yes');
  assert.match(String(cancel('ORD-103').next_step), /Verify/);
});

test('works out return and damage windows', () => {
  const rules = (id: string, digits: string) => JSON.stringify(startCall().verify(id, digits).rules);
  assert.match(rules('ORD-102', '8890'), /return window has passed/);
  assert.match(rules('ORD-104', '5602'), /Within the 7-day/);
  assert.match(rules('ORD-104', '5602'), /48-hour window to report damage has passed/);
  assert.match(rules('ORD-106', '2468'), /Within the 48-hour/);
});

test('tells Aria which tool must come next', () => {
  const next = (order_id: string, phone_last4: string, purpose: string) =>
    String(startCall().run('get_order_details', { order_id, phone_last4, purpose }).next_step);
  assert.match(next('ORD-106', '2468', 'damaged'), /Already transferred/);
  assert.match(next('ORD-103', '1177', 'cancel'), /ask if they are sure/);
  assert.match(next('ORD-105', '7345', 'cancel'), /Answer the customer/);
});

test('a handoff only names a verified customer', () => {
  const { run, handoffs } = startCall();
  run('transfer_to_human', { reason: 'Asked for a person', summary: 'Says they are Imran Khan.' });
  assert.equal(handoffs[0]?.customer, 'Not verified');
});

test('reporting damage on a verified order always reaches a human, once', () => {
  const { run, handoffs } = startCall();
  run('get_order_details', { order_id: 'ORD-106', phone_last4: '2468', purpose: 'damaged' });
  run('transfer_to_human', { reason: 'Broken', summary: 'Bottle broke.' });
  assert.equal(handoffs.length, 1);
  assert.deepEqual([handoffs[0]?.customer, handoffs[0]?.orderId], ['Imran Khan', 'ORD-106']);
});

test('joins an order ID that a pause split in two', () => {
  const tools = createTools({ onOrdersChanged() {}, onHandoff() {} });
  tools.onCustomerTurn('My order ID is o r d one.');
  tools.onCustomerTurn('zero three, and the last four digits are one one seven seven.', 'My order ID is o r d one.');
  assert.equal(tools.run('get_order_details', { order_id: '', phone_last4: '', purpose: 'other' }).verified, true);
});

test('remembers one number while waiting for the other', () => {
  const tools = createTools({ onOrdersChanged() {}, onHandoff() {} });
  assert.equal(tools.halfKnown(), '');
  tools.onCustomerTurn('Order ID is ORD one zero three');
  assert.match(tools.halfKnown(), /ORD-103.*only for the last 4 digits/);
  tools.onCustomerTurn('one one seven seven');
  assert.equal(tools.halfKnown(), '');
});

test('takes the last 4 digits of a whole phone number', () => {
  const tools = createTools({ onOrdersChanged() {}, onHandoff() {} });
  tools.onCustomerTurn('ORD one zero three');
  tools.onCustomerTurn('My number is nine eight seven six five four one one seven seven');
  assert.match(tools.hint(), /1177/);
  assert.equal(tools.run('get_order_details', { order_id: '', phone_last4: '9876541177', purpose: 'other' }).verified, true);
});

test('joins phone digits that a pause split in two', () => {
  const tools = createTools({ onOrdersChanged() {}, onHandoff() {} });
  tools.onCustomerTurn('ORD one zero three');
  tools.onCustomerTurn('one one seven');
  tools.onCustomerTurn('seven', 'one one seven');
  assert.equal(tools.run('get_order_details', { order_id: '', phone_last4: '', purpose: 'other' }).verified, true);
});
