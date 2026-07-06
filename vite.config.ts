import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `viteSingleFile` inlines all JS/CSS/data into one portable index.html so the
// production build keeps the "double-click to open, works offline" property of
// the original artifact while the source stays modular.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  // Pin PostCSS to an empty config so Vite does not walk up and pick up an
  // unrelated PostCSS/Tailwind setup from a parent directory.
  css: { postcss: {} },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
  },
});
