import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    // three.js alone is ~600 kB; one chunk is fine for a game
    chunkSizeWarningLimit: 1000,
  },
  server: {
    // multiplayer in development: the race server (server/, port 8000)
    // behind the dev server, so phones on the same Wi-Fi reach it too
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8000', ws: true },
    },
  },
});
