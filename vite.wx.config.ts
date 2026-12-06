import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2020',
    sourcemap: false,
    minify: 'esbuild',
    outDir: 'dist-wx',
    emptyOutDir: true,
    rollupOptions: {
      input: 'src/main-wx.ts',
      output: { entryFileNames: 'game.js', format: 'es', inlineDynamicImports: true },
    },
  },
});
