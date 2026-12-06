import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2020',
    sourcemap: false,
    minify: 'esbuild',
    outDir: 'dist-tt',
    emptyOutDir: true,
    rollupOptions: {
      input: 'src/main-tt.ts',
      output: { entryFileNames: 'game.js', format: 'es', inlineDynamicImports: true },
    },
  },
});
