import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BackupKeyring, readArchive, sha256OfFile, writeArchive } from '../../../src/iam/backup/backup-crypto.js';

const OLD = 'first-key-for-tests-only-0123456789abcdef';
const NEW = 'second-key-for-tests-only-0123456789abcdef';
const ring = (current: string, previous = '') =>
  new BackupKeyring({ BACKUP_ENCRYPTION_KEY: current, BACKUP_ENCRYPTION_PREVIOUS_KEYS: previous });

const LINES = Array.from({ length: 5000 }, (_, i) => JSON.stringify({ i, text: `Abebe አበበ "${i}" \\ line` }));

async function* source() {
  for (const line of LINES) yield `${line}\n`;
}
async function read(path: string, keyring: BackupKeyring) {
  const out: string[] = [];
  for await (const line of readArchive(path, keyring)) out.push(line);
  return out;
}

describe('encrypted snapshot archive', () => {
  let folder: string;
  let path: string;
  let written: { sha256: string; byteSize: number };

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'mafed-archive-'));
    path = join(folder, 'a.mafedbak');
    written = await writeArchive(path, ring(OLD).current!, 'backup-1', source());
  });
  afterAll(() => rm(folder, { recursive: true, force: true }));

  it('returns exactly what was written, and stores nothing readable', async () => {
    expect(await read(path, ring(OLD))).toEqual(LINES);
    const bytes = await readFile(path);
    expect(bytes.length).toBe(written.byteSize);
    expect(await sha256OfFile(path)).toBe(written.sha256);
    expect(bytes.includes('Abebe')).toBe(false);
    expect(bytes.includes(OLD)).toBe(false);
  });

  it('refuses a file changed anywhere: header, contents, tag, or cut short', async () => {
    const good = await readFile(path);
    const changed = join(folder, 'changed');
    for (const at of [20, 40, Math.floor(good.length / 2), good.length - 1]) {
      const bad = Buffer.from(good);
      bad[at]! ^= 1;
      await writeFile(changed, bad);
      await expect(read(changed, ring(OLD)), `byte ${at}`).rejects.toThrow();
    }
    await writeFile(changed, good.subarray(0, good.length - 100));
    await expect(read(changed, ring(OLD))).rejects.toThrow();
  });

  it('opens an old snapshot after the key was changed, only while the old key is kept', async () => {
    expect(ring(NEW, OLD).current!.id).toBe(ring(NEW).current!.id);
    expect(await read(path, ring(NEW, OLD))).toEqual(LINES);
    await expect(read(path, ring(NEW))).rejects.toThrow();
  });

  it('does not accept a missing or short key', () => {
    expect(ring('').current).toBeNull();
    expect(ring('too-short').current).toBeNull();
  });
});
