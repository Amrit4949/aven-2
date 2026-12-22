import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'mockups',
  plugins: [react()],
  server: { port: 5189, strictPort: true, host: '127.0.0.1', fs: { allow: ['..'] } },
  build: { target: 'chrome150' },
});
