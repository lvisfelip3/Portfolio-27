// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  vite: {
    build: {
      // three.js (~530 kB) is its own chunk, loaded only when a 3D stage nears the viewport.
      chunkSizeWarningLimit: 600,
    },
  },
});
