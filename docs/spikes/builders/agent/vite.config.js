import { defineConfig } from 'vite';

// Browsers refuse module scripts on file:// pages. Emitting one classic script lets
// dist/index.html run by double-clicking it as well as from any web server.
const classicScript = {
  name: 'classic-script',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html) => html.replace('type="module" crossorigin', 'defer') },
};

export default defineConfig({
  plugins: [classicScript],
  build: {
    chunkSizeWarningLimit: 2000,
    modulePreload: false,
    rolldownOptions: { output: { format: 'iife' } },
  },
});
