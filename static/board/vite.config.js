import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from the relative path Forge serves Custom UI resources from.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'build', emptyOutDir: true, assetsInlineLimit: 0 },
});
