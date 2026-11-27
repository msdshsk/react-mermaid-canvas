import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@msdshsk/react-mermaid-canvas': resolve(import.meta.dirname, '../../src/index.ts'),
    },
  },
  server: {
    port: 5174,
  },
});
