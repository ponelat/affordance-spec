import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Mirror the parent map's build philosophy: inline everything into one portable
// `dist/index.html` so the engagement docs "just open" offline, no server.
//
// The site imports the parent project's `src/engagement-schema.ts` (one
// directory up) so the live validator runs the *real* Zod contract. Vite
// resolves it across the folder boundary; `zod` resolves from the parent's
// node_modules.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  // Pin PostCSS to empty so Vite does not walk up and pick up an unrelated
  // Tailwind/PostCSS config that may live several directories above.
  css: { postcss: {} },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
  },
});
