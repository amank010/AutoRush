import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // AUTORUSH_ADS=off (scripts/build-portal.mjs) compiles the AdSense helper
  // away entirely, so the CrazyGames / itch zip has no ad code in it at all —
  // not even unreachable strings a reviewer might grep for.
  define: { __ADS__: JSON.stringify(process.env.AUTORUSH_ADS !== 'off') },
  build: {
    // three.js alone is ~600 kB; one chunk is fine for a game
    chunkSizeWarningLimit: 1200,
  },
  server: {
    // multiplayer in development: the race server (server/, port 8000)
    // behind the dev server, so phones on the same Wi-Fi reach it too
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8000', ws: true },
    },
  },
});
