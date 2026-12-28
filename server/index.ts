import express from 'express';
import path from 'node:path';
import type { HealthResponse } from '../shared/types.ts';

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

// In production this server also serves the built web app.
app.use(express.static(path.join(import.meta.dirname, '../web/dist')));

app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
