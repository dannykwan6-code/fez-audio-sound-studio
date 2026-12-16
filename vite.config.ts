import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: { port: 5181, host: '127.0.0.1' },
  preview: { port: 5181, host: '127.0.0.1' },
  build: {
    target: 'es2022',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 2000,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
