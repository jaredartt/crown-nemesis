import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VERSION } from './src/data/changelog';
import { fingerHover } from './finger-hover';

/** Stamped into the game and written next to it, so an open game can tell that a newer one is out. */
const BUILD = Date.now().toString(36);

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    {
      // the loading screen is plain markup, so the version is written into it here
      name: 'boot-version',
      transformIndexHtml: (html) => html.replaceAll('%VERSION%', VERSION),
    },
    {
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
      },
    },
  ],
  css: { postcss: { plugins: [fingerHover] } },
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 1500 },
});
