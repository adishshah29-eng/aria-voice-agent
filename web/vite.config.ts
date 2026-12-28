import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    // Two pages: the shop at / and the call at /talk/.
    rollupOptions: { input: ['web/index.html', 'web/talk/index.html'] },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Send API calls and the live call connection to our own server while developing.
    proxy: {
      '/api': 'http://localhost:3001',
      '/ws': { target: 'ws://localhost:3001', ws: true },
    },
  },
});
