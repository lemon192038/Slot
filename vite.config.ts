import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@core': resolve(import.meta.dirname, 'supabase/functions/_shared/core'),
      '@server': resolve(import.meta.dirname, 'supabase/functions/_shared/server.ts'),
    },
  },
  build: {
    target: 'es2020',
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin.html') } },
  },
  test: { environment: 'node' },
});
