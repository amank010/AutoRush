import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // three.js alone is ~600 kB; one chunk is fine for a game
    chunkSizeWarningLimit: 1000,
  },
});
