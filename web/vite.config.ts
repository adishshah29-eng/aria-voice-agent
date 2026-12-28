import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Send API calls to our own server while developing.
    proxy: { '/api': 'http://localhost:3001' },
  },
});
