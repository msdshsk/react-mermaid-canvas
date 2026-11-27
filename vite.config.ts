/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    dts({
      entryRoot: 'src',
      include: ['src'],
      exclude: ['src/**/*.test.ts'],
      outDir: 'dist',
      // One bundled .d.ts per entry (index.d.ts, headless.d.ts): no
      // extension-less relative imports, so consumers using
      // `moduleResolution: nodenext` can resolve the types too.
      bundleTypes: true,
      tsconfigPath: 'tsconfig.json',
    }),
  ],
  build: {
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
        // Not `core`: a `dist/core.js` would shadow the `dist/core/` declaration
        // folder when type declarations import `./core`.
        headless: resolve(import.meta.dirname, 'src/core/index.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => `${entryName}.${format === 'es' ? 'js' : 'cjs'}`,
      cssFileName: 'style',
    },
    sourcemap: true,
    rollupOptions: {
      external: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        '@xyflow/react',
        'chevrotain',
        /^elkjs(\/.*)?$/,
      ],
    },
  },
  test: {
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
  },
});
