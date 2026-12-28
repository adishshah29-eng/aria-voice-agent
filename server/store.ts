import { createClient, type Client } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import type { CallDetails, CallListItem } from '../shared/types.ts';

// A summary that is still missing after this long was lost, for example in a restart.
const SUMMARY_LOST_AFTER_MS = 60_000;
const HISTORY_LENGTH = 50;

let database: Promise<Client> | undefined;

// A local file by default. When hosted, DATABASE_URL points to a database
// outside the server, because free hosting wipes local files on every restart.
function connect(): Promise<Client> {
  database ??= open();
  database.catch(() => (database = undefined)); // Try again next time.
  return database;
}

async function open() {
  const url = process.env.DATABASE_URL || 'file:data/aria.db';
  if (url === 'file:data/aria.db') mkdirSync('data', { recursive: true });
  const client = createClient({ url, authToken: process.env.DATABASE_TOKEN || undefined });
  await client.batch([
    'CREATE TABLE IF NOT EXISTS calls (id INTEGER PRIMARY KEY AUTOINCREMENT, details TEXT)',
    'CREATE TABLE IF NOT EXISTS saved (name TEXT PRIMARY KEY, value TEXT NOT NULL)',
  ]);
  return client;
}

// Reserves the next call number. The details are filled in when the call ends.
export async function createCall(): Promise<number> {
  const result = await (await connect()).execute('INSERT INTO calls (details) VALUES (NULL)');
  return Number(result.lastInsertRowid);
}

export async function saveCall(id: number, details: CallDetails) {
  await (await connect()).execute({
    sql: 'UPDATE calls SET details = ? WHERE id = ?',
    args: [JSON.stringify(details), id],
  });
}

export async function loadCall(id: number): Promise<CallDetails | null> {
  const { rows } = await (await connect()).execute({
    sql: 'SELECT details FROM calls WHERE id = ? AND details IS NOT NULL',
    args: [id],
  });
  return rows[0] ? readDetails(rows[0].details) : null;
}

// The newest calls first, without their transcripts.
export async function listCalls(): Promise<CallListItem[]> {
  const { rows } = await (await connect()).execute({
    sql: 'SELECT id, details FROM calls WHERE details IS NOT NULL ORDER BY id DESC LIMIT ?',
    args: [HISTORY_LENGTH],
  });
  return rows.map((row) => {
    const { transcript: _, ...rest } = readDetails(row.details);
    return { id: Number(row.id), ...rest };
  });
}

function readDetails(json: unknown): CallDetails {
  const details = JSON.parse(String(json)) as CallDetails;
  const lost = details.summaryState === 'pending' && Date.now() - Date.parse(details.endedAt) > SUMMARY_LOST_AFTER_MS;
  return lost ? { ...details, summaryState: 'failed' } : details;
}

// Cancelled orders are kept too, so an order stays cancelled after a restart.
export async function saveCancelledOrders(ids: string[]) {
  await (await connect()).execute({
    sql: "INSERT INTO saved (name, value) VALUES ('cancelled_orders', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value",
    args: [JSON.stringify(ids)],
  });
}

export async function loadCancelledOrders(): Promise<string[]> {
  const { rows } = await (await connect()).execute("SELECT value FROM saved WHERE name = 'cancelled_orders'");
  return rows[0] ? JSON.parse(String(rows[0].value)) : [];
}
