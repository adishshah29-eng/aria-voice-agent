import { useEffect, useRef, useState } from 'react';
import type { CallDetails, CallListItem } from '../../shared/types.ts';

const CHECK_EVERY_MS = 1500;
const STOP_CHECKING_AFTER_MS = 60_000;

// Past calls, and the one that is open.
export function useCallHistory() {
  const [calls, setCalls] = useState<CallListItem[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [details, setDetails] = useState<CallDetails | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const latest = useRef(0); // Opening another call makes older requests stop.

  async function refresh() {
    try {
      const response = await fetch('/api/calls');
      if (!response.ok) throw new Error(String(response.status));
      setCalls(await response.json());
      setHistoryError(null);
    } catch {
      setHistoryError('Past calls could not be loaded. Refresh the page to try again.');
    }
  }

  // A call that has just ended takes a moment to be saved, and its summary
  // arrives a few seconds later, so keep checking until it is complete.
  async function open(id: number) {
    const request = ++latest.current;
    setOpenId(id);
    setDetails(null);
    setHistoryError(null);
    const giveUpAt = Date.now() + STOP_CHECKING_AFTER_MS;
    let found: CallDetails | null = null;
    while (Date.now() < giveUpAt) {
      try {
        const response = await fetch(`/api/calls/${id}`);
        if (response.ok) found = await response.json();
      } catch {
        // The connection may come back, so check again.
      }
      if (latest.current !== request) return;
      if (found) setDetails(found);
      if (found && found.summaryState !== 'pending') return void refresh();
      await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
      if (latest.current !== request) return;
    }
    if (found) return void refresh();
    setOpenId(null);
    setHistoryError('This call could not be loaded. Please try again.');
  }

  function close() {
    latest.current++;
    setOpenId(null);
    setDetails(null);
  }

  useEffect(() => {
    void refresh();
    return () => void latest.current++;
  }, []);

  return { calls, openId, details, historyError, open, close };
}
