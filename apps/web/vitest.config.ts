import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'happy-dom',
    // Workflow tests share a single on-disk institutional store; running files
    // in parallel lets one file reset another file's records.
    fileParallelism: false,
    maxConcurrency: 1,
    pool: 'threads',
    threads: {
      singleThread: true,
    },
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
