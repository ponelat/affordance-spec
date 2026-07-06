import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Mirror the two sidecar sites' build philosophy: inline everything into one
// portable `dist/index.html` so the unified spec docs "just open" offline.
//
// The site deliberately imports across folder boundaries — the parent's
// `src/schema.ts` / `src/engagement-schema.ts` so the live validators run the
// *real* Zod contracts, and the sibling doc sites' `model.ts` files so the
// reference content is written once. `zod` resolves from the parent's
// node_modules.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  // Pin PostCSS to empty so Vite does not walk up and pick up an unrelated
  // Tailwind/PostCSS config that may live several directories above.
  css: { postcss: {} },
  server: {
    // Dev-server file access spans the repo (parent src, sibling doc sites).
    fs: { allow: ['..'] },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
  },
});
