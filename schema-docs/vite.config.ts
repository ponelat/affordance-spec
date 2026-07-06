import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Mirror the parent map's build philosophy: inline everything into one portable
// `dist/index.html` so the schema docs "just open" offline, no server required.
//
// The site deliberately imports the parent project's `src/schema.ts` and
// `src/theme.ts` (one directory up) so the live validator runs the *real* Zod
// contract and the palette matches the map exactly. Vite resolves those across
// the folder boundary; `zod` resolves from the parent's node_modules.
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
