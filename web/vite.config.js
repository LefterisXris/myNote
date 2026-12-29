import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = import.meta.dirname;

export default defineConfig({
  root,
  plugins: [react()],
  build: {
    outDir: path.join(root, '..', 'dist'),
    emptyOutDir: true,
    assetsDir: 'static',
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5173,
    fs: { allow: [path.join(root, '..')] },
    proxy: { '/api': 'http://127.0.0.1:4747', '/assets': 'http://127.0.0.1:4747' },
  },
});
