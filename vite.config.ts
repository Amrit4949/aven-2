import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/app',
  base: './',
  plugins: [react()],
  server: { port: 5188, strictPort: true, host: '127.0.0.1', fs: { allow: ['../..'] } },
  build: {
    outDir: '../../dist/app',
    emptyOutDir: true,
    target: 'chrome150',
    chunkSizeWarningLimit: 1500,
    rolldownOptions: { input: [path.resolve(import.meta.dirname, 'src/app/index.html')] },
  },
});
