// Vitest setup file for vitest-e2e.config.ts: runs before every file of the real-database suites, so
// even a suite that forgets its own guard can never reach a non-local or non-test database.
import { requireLocalTestDatabase } from './local-test-database.js';

requireLocalTestDatabase();
