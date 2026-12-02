import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  acquireSingleInstanceLock,
  assertPortAvailable,
  killChildTree,
} from '../../../scripts/startup-guard.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const webDir = resolve(__dirname, '..');
const require = createRequire(import.meta.url);

function resolveRequestedPort(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === '-p' || arg === '--port') && argv[i + 1]) {
      return Number(argv[i + 1]);
    }
    if (arg.startsWith('--port=')) {
      return Number(arg.split('=')[1]);
    }
  }

  if (process.env.WEB_PORT) {
    return Number(process.env.WEB_PORT);
  }

  // Root .env sets PORT=4000 for @mafed/api; never allow @mafed/web to inherit API port 4000.
  const apiPort = Number(process.env.API_PORT || 4000);
  if (process.env.PORT && Number(process.env.PORT) !== apiPort) {
    return Number(process.env.PORT);
  }

  return 3000;
}

async function main() {
  const extraArgs = process.argv.slice(2);
  const isDev = extraArgs.includes('--dev');
  const nextSubcommand = isDev ? 'dev' : 'start';
  const webPort = resolveRequestedPort(extraArgs);
  if (!Number.isInteger(webPort) || webPort <= 0 || webPort > 65535) {
    throw new Error(`[web] Invalid web port configured: ${webPort}`);
  }

  if (!isDev) {
    const buildIdPath = resolve(webDir, '.next', 'BUILD_ID');
    if (!existsSync(buildIdPath)) {
      throw new Error(
        '[web] Next.js production build is missing (apps/web/.next/BUILD_ID not found). Run "pnpm build" first.',
      );
    }
  }

  const lock = acquireSingleInstanceLock({
    lockKey: `mafed-web-${webPort}`,
    scopeDir: webDir,
    serviceName: 'MAFED Web',
    port: webPort,
  });

  let child = null;
  const cleanup = () => {
    if (child) {
      killChildTree(child);
    }
    lock.release();
  };

  try {
    await assertPortAvailable(webPort, 'MAFED Web');

    const nextBin = require.resolve('next/dist/bin/next');
    const filteredArgs = [];
    for (let i = 0; i < extraArgs.length; i += 1) {
      const arg = extraArgs[i];
      if (arg === '--dev') {
        continue;
      }
      if (arg === '-p' || arg === '--port') {
        i += 1;
        continue;
      }
      if (arg.startsWith('--port=')) {
        continue;
      }
      filteredArgs.push(arg);
    }

    const childEnv = {
      ...process.env,
      PORT: String(webPort),
      API_BASE_URL: process.env.API_BASE_URL || `http://localhost:${process.env.API_PORT || 4000}/api/v1`,
    };

    child = spawn(process.execPath, [nextBin, nextSubcommand, '-p', String(webPort), ...filteredArgs], {
      cwd: webDir,
      env: childEnv,
      stdio: 'inherit',
    });

    process.on('SIGINT', () => {
      cleanup();
      process.exit(130);
    });
    process.on('SIGTERM', () => {
      cleanup();
      process.exit(143);
    });
    process.on('exit', () => {
      lock.release();
    });

    child.on('exit', (code, signal) => {
      lock.release();
      if (signal) {
        process.exit(1);
      }
      process.exit(code ?? 0);
    });

    child.on('error', (err) => {
      lock.release();
      console.error('[web] Failed to start Next.js server:', err);
      process.exit(1);
    });
  } catch (err) {
    cleanup();
    throw err;
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
