import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { statSync } from 'node:fs';

/** Stamped into the game and written next to it, so an open game can tell that a newer one is out. */
const BUILD = Date.now().toString(36);

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD), __MODEL_BYTES__: statSync('public/models/environment.glb').size },
  plugins: [
    react(),
    {
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
      },
    },
  ],
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 1500 },
});
