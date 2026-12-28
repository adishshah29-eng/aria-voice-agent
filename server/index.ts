import express from 'express';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import type { HealthResponse } from '../shared/types.ts';
import { handleCall, refuseCall } from './call.ts';
import { cleanSettings } from '../shared/settings.ts';
import { listOrders, resetOrders, restoreCancelled } from './orders.ts';
import { previewVoice } from './preview.ts';
import { listCalls, loadCall, loadCancelledOrders, saveCancelledOrders } from './store.ts';

// Gemini's free plan allows 15 replies a minute, which is about three busy calls.
const MAX_CALLS = 3;

const app = express();
// The dev script passes a fixed port; hosting platforms set PORT.
const port = Number(process.argv[2] ?? process.env.PORT) || 3001;

app.get('/api/health', (_req, res) => {
  const providers = {
    gemini: Boolean(process.env.GEMINI_API_KEY),
    deepgram: Boolean(process.env.DEEPGRAM_API_KEY),
    sarvam: Boolean(process.env.SARVAM_API_KEY),
  };
  const body: HealthResponse = { ok: Object.values(providers).every(Boolean), providers };
  res.json(body);
});

// The sample orders for the test helper box, including the phone digits testers need.
app.get('/api/orders', (_req, res) => void res.json(listOrders()));
app.post('/api/orders/reset', async (_req, res) => {
  resetOrders();
  await saveCancelledOrders([]).catch((error) => console.error('The reset was not saved:', error));
  res.json(listOrders());
});
loadCancelledOrders()
  .then(restoreCancelled)
  .catch((error) => console.error('Cancelled orders could not be loaded:', error));

app.get('/api/calls', async (_req, res) => void res.json(await listCalls()));
app.get('/api/calls/:id', async (req, res) => {
  const call = await loadCall(Number(req.params.id) || 0);
  if (call) res.json(call);
  else res.sendStatus(404);
});

// A short sample of a voice at the chosen speed.
app.get('/api/voice-preview', async (req, res) => {
  try {
    const wav = await previewVoice(cleanSettings({ voice: req.query.voice, speed: Number(req.query.speed) }));
    res.type('audio/wav').send(wav);
  } catch (error) {
    console.error('Voice preview failed:', error);
    res.sendStatus(502);
  }
});

// In production this server also serves the built web app.
app.use(express.static(path.join(import.meta.dirname, '../web/dist')));

const server = app.listen(port, () => console.log(`Server running on http://localhost:${port}`));

// The link is public and every call spends our AI credits, so only our own page may start one.
const isOwnPage = (request: IncomingMessage) => {
  const { origin, host } = request.headers;
  return URL.canParse(origin ?? '') && new URL(origin!).host === host;
};

// Each Start Call opens one WebSocket here. Audio chunks are about 2.5 KB, so 64 KB is plenty.
const calls = new WebSocketServer({
  server,
  path: '/ws/call',
  maxPayload: 64 * 1024,
  verifyClient: ({ req }: { req: IncomingMessage }) => isOwnPage(req),
});
calls.on('connection', (browser) => {
  // Counts this call too, because it has already connected.
  if (calls.clients.size > MAX_CALLS) refuseCall(browser);
  else handleCall(browser);
});
