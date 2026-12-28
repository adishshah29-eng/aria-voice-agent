// Says in plain words what one of Aria's tools did, from what the tool returned.
export function toolLabel(tool: string, result: Record<string, unknown>): string {
  if (tool === 'get_order_details') {
    const order = result.order as { id: string } | undefined;
    return order ? `Looked up ${order.id}: customer verified` : 'Order not shared: the details were missing or did not match';
  }
  if (tool === 'cancel_order') {
    if (result.cancelled) return `Cancelled ${result.order_id}`;
    if (result.status) return `Refused to cancel: the order is ${result.status}`;
    return 'Not cancelled yet: needs a verified customer and a clear yes';
  }
  if (tool === 'transfer_to_human') return 'Handed over to a human';
  return tool;
}
