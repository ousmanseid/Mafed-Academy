import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 60000,
    hookTimeout: 60000,
    // Real-database suites: refuse anything but MAFED_TEST_DATABASE_URL on a local test database.
    setupFiles: ['test/support/require-local-test-database.setup.ts'],
    include: [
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
