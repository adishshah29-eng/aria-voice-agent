import { useEffect, useState } from 'react';
import type { HealthResponse } from '../../shared/types.ts';

export function App() {
  const [status, setStatus] = useState('Connecting to the server...');

  useEffect(() => {
    fetch('/api/health')
      .then((res) => {
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        return res.json() as Promise<HealthResponse>;
      })
      .then((health) => {
        const missing = Object.entries(health.providers)
          .filter(([, isSet]) => !isSet)
          .map(([name]) => name);
        setStatus(missing.length ? `Missing API key: ${missing.join(', ')}` : 'Aria is ready.');
      })
      .catch(() => setStatus('Cannot reach the server. Please try again shortly.'));
  }, []);

  return (
    <main>
      <h1>Aura Skincare support</h1>
      <p role="status">{status}</p>
    </main>
  );
}
