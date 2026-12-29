import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureDatabase } from './ensure-database.mjs';
import {
  acquireSingleInstanceLock,
  assertPortAvailable,
  killChildTree,
} from './startup-guard.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

function prefixStream(stream, label, target) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      target.write(`[${label}] ${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      target.write(`[${label}] ${buffer}\n`);
      buffer = '';
    }
  });
}

async function waitForHttp200(url, label, timeoutMs = 45000, getFailureReason) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const failure = getFailureReason();
    if (failure) {
      throw new Error(failure);
    }
    try {
      const res = await fetch(url);
      if (res.status === 200) {
        return await res.text();
      }
    } catch {
      // Service is still binding.
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label} (${url})`);
}

async function waitForCondition(checkFn, label, timeoutMs = 30000, getFailureReason) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const failure = getFailureReason();
    if (failure) {
      throw new Error(failure);
    }
    if (checkFn()) {
      return;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
}

async function main() {
  const apiPort = Number(process.env.API_PORT || 4000);
  const webPort = Number(process.env.WEB_PORT || 3000);

  if (!Number.isInteger(apiPort) || apiPort <= 0 || apiPort > 65535) {
    throw new Error(`Invalid API_PORT: ${process.env.API_PORT}`);
  }
  if (!Number.isInteger(webPort) || webPort <= 0 || webPort > 65535) {
    throw new Error(`Invalid WEB_PORT: ${process.env.WEB_PORT}`);
  }
  if (apiPort === webPort) {
    throw new Error(`Port configuration conflict: API_PORT and WEB_PORT cannot both be ${apiPort}.`);
  }

  const requiredArtifacts = [
    { path: resolve(rootDir, 'apps/api/dist/main.js'), name: '@mafed/api' },
    { path: resolve(rootDir, 'apps/worker/dist/main.js'), name: '@mafed/worker' },
    { path: resolve(rootDir, 'apps/web/.next/BUILD_ID'), name: '@mafed/web' },
  ];
  for (const artifact of requiredArtifacts) {
    if (!existsSync(artifact.path)) {
      throw new Error(
        `Missing build output for ${artifact.name} (${artifact.path}). Run "pnpm build" first.`,
      );
    }
  }

  const lock = acquireSingleInstanceLock({
    lockKey: `mafed-stack-${webPort}-${apiPort}`,
    scopeDir: rootDir,
    serviceName: 'MAFED Academy Stack',
    port: webPort,
  });

  const children = [];
  let shuttingDown = false;
  let failureMessage = null;

  const shutdownAll = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const entry of children) {
      killChildTree(entry.child);
    }
    lock.release();
    process.exit(exitCode);
  };

  process.on('SIGINT', () => {
    console.log('\n[MAFED Start] Stopping API, Worker, and Web services cleanly...');
    shutdownAll(0);
  });
  process.on('SIGTERM', () => {
    console.log('\n[MAFED Start] Received SIGTERM. Stopping API, Worker, and Web services...');
    shutdownAll(0);
  });
  process.on('exit', () => {
    lock.release();
  });

  try {
    await assertPortAvailable(apiPort, 'MAFED API');
    await assertPortAvailable(webPort, 'MAFED Web');
    await ensureDatabase();

    let workerDbConnected = false;
    let workerQueueOnly = false;
    let workerOutput = '';

    const spawnService = (label, scriptArgs, cwd, env) => {
      const child = spawn(process.execPath, scriptArgs, {
        cwd,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      prefixStream(child.stdout, label, process.stdout);
      prefixStream(child.stderr, label, process.stderr);

      if (label === 'worker') {
        child.stdout.on('data', (chunk) => {
          if (workerDbConnected || workerQueueOnly) return; // known now; do not collect its output for ever
          workerOutput = (workerOutput + chunk.toString()).slice(-4000);
          if (workerOutput.includes('PostgreSQL connected')) {
            workerDbConnected = true;
          }
          if (workerOutput.includes('queue-only mode')) {
            workerQueueOnly = true;
          }
        });
      }

      child.on('exit', (code, signal) => {
        if (shuttingDown) return;
        const detail = signal ? `signal ${signal}` : `exit code ${code}`;
        failureMessage = `[MAFED Start] Service "${label}" stopped unexpectedly (${detail}). Shutting down remaining services so no ports remain orphaned.`;
        console.error(failureMessage);
        shutdownAll(typeof code === 'number' && code !== 0 ? code : 1);
      });

      children.push({ label, child });
      return child;
    };

    console.log(`[MAFED Start] Starting MAFED Academy SMIS (Web :${webPort}, API :${apiPort}, Worker background)...`);

    spawnService('api', ['dist/main.js'], resolve(rootDir, 'apps/api'), {
      PORT: String(apiPort),
    });

    spawnService('worker', ['dist/main.js'], resolve(rootDir, 'apps/worker'), {});

    spawnService('web', ['scripts/start-web.mjs'], resolve(rootDir, 'apps/web'), {
      WEB_PORT: String(webPort),
      PORT: String(webPort),
      API_PORT: String(apiPort),
      API_BASE_URL: `http://127.0.0.1:${apiPort}/api/v1`,
    });

    const getFailure = () => failureMessage;
    await waitForHttp200(`http://127.0.0.1:${apiPort}/api/v1/health/live`, 'API liveness', 45000, getFailure);
    await waitForHttp200(`http://127.0.0.1:${apiPort}/api/v1/health/ready`, 'API readiness', 45000, getFailure);
    await waitForHttp200(`http://127.0.0.1:${webPort}/`, 'Web frontend', 45000, getFailure);
    await waitForCondition(() => workerDbConnected || workerQueueOnly, 'Worker startup', 30000, getFailure);

    if (workerQueueOnly || !workerDbConnected) {
      throw new Error(
        '[MAFED Start] Worker started without PostgreSQL database connectivity (queue-only mode). Check DATABASE_URL configuration.',
      );
    }

    console.log('\n============================================================');
    console.log('MAFED Academy SMIS is running:');
    console.log(`  Web App : http://localhost:${webPort}`);
    console.log(`  API     : http://localhost:${apiPort}/api/v1`);
    console.log('  Worker  : Running (PostgreSQL connected, background queues active)');
    console.log('Press Ctrl+C to stop all services cleanly.');
    console.log('============================================================\n');
  } catch (err) {
    console.error(err?.message || err);
    shutdownAll(1);
  }
}

main();
