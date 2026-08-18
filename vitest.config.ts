import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['**/src/**/*.test.ts', '**/test/**/*.test.ts'],
    exclude: ['**/.eve/**', '**/node_modules/**'],
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
