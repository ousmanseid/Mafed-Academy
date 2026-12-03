import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * Parses a simple dotenv file and returns key/value pairs without mutating process.env.
 */
export function parseDotEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIndex = normalized.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = normalized.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = normalized.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

/**
 * Loads .env variables for @mafed/worker from worker, root, and API env files
 * without overwriting variables already set in process.env.
 */
export function loadWorkerEnv(baseDir?: string): string[] {
  const anchor = baseDir || (typeof __dirname === 'string' ? __dirname : process.cwd());
  const workerRoot = resolve(anchor, '..', '..');
  const repoRoot = resolve(workerRoot, '..', '..');

  const candidates = [
    resolve(process.cwd(), '.env.local'),
    resolve(process.cwd(), '.env'),
    resolve(workerRoot, '.env.local'),
    resolve(workerRoot, '.env'),
    resolve(repoRoot, '.env'),
    resolve(repoRoot, 'apps', 'api', '.env'),
  ];

  const loadedFrom: string[] = [];
  const seen = new Set<string>();

  for (const filePath of candidates) {
    const normalizedPath = resolve(filePath);
    if (seen.has(normalizedPath) || !existsSync(normalizedPath)) continue;
    seen.add(normalizedPath);

    try {
      const parsed = parseDotEnvContent(readFileSync(normalizedPath, 'utf8'));
      for (const [key, value] of Object.entries(parsed)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }
      loadedFrom.push(normalizedPath);
    } catch (err) {
      console.warn(`[MAFED Worker] Unable to read env file ${normalizedPath}:`, err);
    }
  }

  return loadedFrom;
}

export function resolveWorkerDir(subpath: string): string {
  const anchor = typeof __dirname === 'string' ? __dirname : dirname(resolve(process.cwd(), 'package.json'));
  return resolve(anchor, subpath);
}
