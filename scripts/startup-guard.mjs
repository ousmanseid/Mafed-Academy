import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function getLockFilePath(lockKey, scopeDir) {
  const hash = createHash('sha1').update(resolve(scopeDir)).digest('hex').slice(0, 10);
  const safeKey = lockKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = join(tmpdir(), 'mafed-smis-locks');
  mkdirSync(dir, { recursive: true });
  return join(dir, `${safeKey}-${hash}.lock.json`);
}

export function acquireSingleInstanceLock({ lockKey, scopeDir, serviceName, port }) {
  const lockPath = getLockFilePath(lockKey, scopeDir);

  if (existsSync(lockPath)) {
    try {
      const existing = JSON.parse(readFileSync(lockPath, 'utf8'));
      if (existing && Number.isInteger(existing.pid) && existing.pid !== process.pid && isProcessAlive(existing.pid)) {
        const portNote = existing.port ? ` on port ${existing.port}` : '';
        throw new Error(
          `[${serviceName}] Duplicate instance blocked: ${existing.serviceName || serviceName} is already running (PID ${existing.pid}${portNote}, started ${existing.startedAt || 'unknown'}). Stop that process manually if you want to restart.`,
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Duplicate instance blocked')) {
        throw err;
      }
      // Stale or corrupt lockfile from an unclean exit — safe to overwrite.
    }
    rmSync(lockPath, { force: true });
  }

  const payload = {
    pid: process.pid,
    serviceName,
    port: port ?? null,
    scopeDir: resolve(scopeDir),
    startedAt: new Date().toISOString(),
  };
  writeFileSync(lockPath, JSON.stringify(payload, null, 2), { flag: 'wx' });

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    try {
      if (existsSync(lockPath)) {
        const current = JSON.parse(readFileSync(lockPath, 'utf8'));
        if (current?.pid === process.pid) {
          rmSync(lockPath, { force: true });
        }
      }
    } catch {
      // Ignore cleanup failures during shutdown.
    }
  };

  return { lockPath, release };
}

function canBindPort(port, host) {
  return new Promise((resolveBind) => {
    const server = net.createServer();
    server.unref();
    server.once('error', (err) => {
      if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
        resolveBind({ free: false, code: err.code });
      } else {
        // Unsupported address family (e.g. IPv6 disabled) does not indicate port use.
        resolveBind({ free: true, code: err?.code || null });
      }
    });
    server.listen({ port, host }, () => {
      server.close(() => resolveBind({ free: true, code: null }));
    });
  });
}

function canConnectPort(port, host) {
  return new Promise((resolveConn) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(350);
    socket.once('connect', () => {
      socket.destroy();
      resolveConn(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolveConn(false);
    });
    socket.once('error', () => {
      resolveConn(false);
    });
  });
}

export function inspectPortOwners(port) {
  const owners = [];
  if (process.platform === 'win32') {
    try {
      const out = execSync(`netstat -ano -p tcp`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const pids = new Set();
      for (const line of out.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('TCP')) continue;
        const parts = trimmed.split(/\s+/);
        if (parts.length < 5) continue;
        const localAddr = parts[1];
        const state = parts[3];
        const pid = Number(parts[4]);
        if (state === 'LISTENING' && localAddr.endsWith(`:${port}`) && Number.isInteger(pid) && pid > 0) {
          pids.add(pid);
        }
      }

      for (const pid of pids) {
        let name = 'unknown';
        let commandLine = '';
        try {
          const psOut = execFileSync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              `Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | Select-Object Name,CommandLine | ConvertTo-Json -Compress`,
            ],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
          ).trim();
          if (psOut) {
            const info = JSON.parse(psOut);
            name = info?.Name || name;
            commandLine = info?.CommandLine || '';
          }
        } catch {
          // Leave fallback values if process metadata cannot be read.
        }
        owners.push({ pid, name, commandLine });
      }
    } catch {
      // Fall back to empty owner list.
    }
  }
  return owners;
}

export async function assertPortAvailable(port, serviceName) {
  // Run bind checks sequentially so dual-stack default bind does not race with IPv4 bind.
  const defaultBind = await canBindPort(port, undefined);
  const v4Bind = await canBindPort(port, '127.0.0.1');
  const [v4Conn, v6Conn] = await Promise.all([
    canConnectPort(port, '127.0.0.1'),
    canConnectPort(port, '::1'),
  ]);

  if (defaultBind.free && v4Bind.free && !v4Conn && !v6Conn) {
    return;
  }

  if (defaultBind.code === 'EACCES' || v4Bind.code === 'EACCES') {
    throw new Error(
      `[${serviceName}] Port ${port} is blocked or reserved by Windows permissions/Hyper-V (EACCES). Set WEB_PORT / API_PORT to an available port.`,
    );
  }

  const owners = inspectPortOwners(port);
  const ownerSummary =
    owners.length > 0
      ? owners
          .map(
            (o) =>
              `PID ${o.pid} (${o.name})${o.commandLine ? ` — ${o.commandLine}` : ''}`,
          )
          .join('; ')
      : 'process details unavailable (may require elevated permissions or belong to another user/container)';

  const looksLikeMafed = owners.some((o) =>
    /next|mafed|dist[\\/]+main\.js|start-web\.mjs|start-all\.mjs/i.test(o.commandLine || o.name),
  );

  const guidance = looksLikeMafed
    ? `An earlier MAFED Academy instance appears to be running on port ${port}. Stop PID ${owners.map((o) => o.pid).join(', ')} manually (for example: Stop-Process -Id ${owners[0].pid}) before restarting.`
    : `Another application is already listening on port ${port}. Stop it manually or override the port env variable (WEB_PORT / API_PORT). Unrelated processes are never terminated automatically.`;

  throw new Error(
    `[${serviceName}] Port ${port} is already in use by ${ownerSummary}.\n${guidance}`,
  );
}

export function killChildTree(child) {
  if (!child || !child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
      return;
    } catch {
      // Fallback to direct kill.
    }
  }
  try {
    child.kill('SIGTERM');
  } catch {
    // Ignore already exited child.
  }
}
