import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  root: 'apps/web',
  plugins: [react()],
  base: './',
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true, headers: { 'Referrer-Policy': 'no-referrer' },
  },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { outDir: '../../dist', emptyOutDir: true },
  test: { root: fileURLToPath(new URL('.', import.meta.url)), include: ['tests/**/*.test.ts'] },
});
