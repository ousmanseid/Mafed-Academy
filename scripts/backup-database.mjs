/**
 * Saves an encrypted copy of the whole database in a folder outside the project and checks the file it wrote.
 * Windows runs it every day (task "Mafed Academy daily backup"); it can also be started by hand:
 *
 *   node scripts/backup-database.mjs
 *
 * It uses the system's own snapshot code (apps/api/src/iam/backup), so the API must have been built. Restore a file
 * with dist/iam/backup/restore-cli.js, see docs/RUNBOOK_DISASTER_RECOVERY.md. The files can only be opened with
 * BACKUP_ENCRYPTION_KEY from apps/api/.env: keep that key somewhere other than this computer.
 */
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const folder = process.env.MAFED_BACKUP_DIR?.trim() || 'D:/Mafed Backups';
const KEEP = 30;
const WAIT_FOR_DATABASE_MS = 15 * 60_000;
/** Only files with exactly this name are ever removed. */
const OWN_FILE = /^mafed-\d{4}-\d{2}-\d{2}_\d{6}\.mafedbak$/;

// On the server the settings come from the container (MAFED_BACKUP_SETTINGS=environment), at school from apps/api/.env.
const setting = (name) =>
  process.env.MAFED_BACKUP_SETTINGS === 'environment' ? process.env[name]?.trim() || undefined :
  new RegExp(`^${name}=["']?([^"'\\r\\n]+)`, 'm').exec(readFileSync(join(root, 'apps/api/.env'), 'utf8'))?.[1]?.trim();
const code = (file) => import(pathToFileURL(join(root, 'apps/api/dist/iam/backup', file)).href);
const hide = (text) => String(text).replace(/postgres(ql)?:\/\/\S+/gi, '[database address]').replace(/\s+/g, ' ').slice(-300);
const log = (text) => {
  const line = `${new Date().toLocaleString('sv-SE')} ${text}`;
  console.log(line);
  appendFileSync(join(folder, 'backup-log.txt'), `${line}\r\n`);
};

async function main() {
  mkdirSync(folder, { recursive: true });
  const { openSnapshotClient, takeSnapshot, checkSnapshotLines } = await code('database-snapshot.js');
  const { BackupKeyring, writeArchive, readArchive } = await code('backup-crypto.js');
  const keyring = new BackupKeyring({ BACKUP_ENCRYPTION_KEY: setting('BACKUP_ENCRYPTION_KEY') });
  if (!keyring.current) throw new Error('BACKUP_ENCRYPTION_KEY is missing in apps/api/.env.');
  const url = setting('DIRECT_URL') ?? setting('DATABASE_URL');
  if (!url) throw new Error('The database address is missing in apps/api/.env.');

  const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '');
  const file = join(folder, `mafed-${stamp}.mafedbak`);
  const partial = `${file}.partial`;
  const client = openSnapshotClient(url);
  try {
    // After the computer starts, Docker and the database may need some minutes.
    for (const startedAt = Date.now(); ; ) {
      try {
        await client.$queryRawUnsafe('SELECT 1');
        break;
      } catch (error) {
        if (Date.now() - startedAt > WAIT_FOR_DATABASE_MS) throw new Error('The database is not running. (At school: is Docker Desktop open?)', { cause: error });
        await new Promise((done) => setTimeout(done, 15_000));
      }
    }
    const { manifest } = await takeSnapshot(client, {}, (lines) => writeArchive(partial, keyring.current, randomUUID(), lines));
    const checked = await checkSnapshotLines(readArchive(partial, keyring));
    if (checked.rowCount !== manifest.rowCount || manifest.rowCount === 0) throw new Error('The written file does not hold every row.');
    renameSync(partial, file);
    log(`OK ${manifest.rowCount} rows in ${manifest.tableCount} tables, ${Math.round(statSync(file).size / 1024)} KB: ${file}`);
  } finally {
    rmSync(partial, { force: true });
    await client.$disconnect();
  }
  // Only after a good new file.
  for (const old of readdirSync(folder).filter((name) => OWN_FILE.test(name)).sort().reverse().slice(KEEP)) rmSync(join(folder, old));
}

main().catch((error) => {
  try {
    log(`FAILED ${hide(error?.message ?? error)}`);
  } catch {
    console.error(hide(error?.message ?? error));
  }
  process.exitCode = 1;
});
