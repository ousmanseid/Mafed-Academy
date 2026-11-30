import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 30000,
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    exclude: [
      'test/e2e/actor-activation-lifecycle.spec.ts',
      'test/e2e/hr-recruitment-and-onboarding.e2e.spec.ts',
    ],
  },
  resolve: {
    alias: {
      '@mafed/shared': path.resolve(import.meta.dirname, '../../packages/shared/dist/index.js'),
    },
  },
});
