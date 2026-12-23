import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BackupKeyring, readArchive } from './backup-crypto.js';
import { checkSnapshotLines, openSnapshotClient, restoreSnapshot } from './database-snapshot.js';

/**
 * Operator recovery tool. See docs/RUNBOOK_DISASTER_RECOVERY.md.
 *
 *   node dist/iam/backup/restore-cli.js <snapshot file>             check the file only
 *   node dist/iam/backup/restore-cli.js <snapshot file> --restore   restore into the EMPTY database named in
 *                                                                   BACKUP_RESTORE_TARGET_URL and compare it
 *
 * BACKUP_ENCRYPTION_KEY (or BACKUP_ENCRYPTION_PREVIOUS_KEYS) must hold the key the snapshot was made with; it can also
 * be read from a file named in BACKUP_ENCRYPTION_KEY_FILE. No .env file is loaded, so the target is always explicit.
 */
async function main(): Promise<void> {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag !== undefined && flag !== '--restore')) {
    console.error('Usage: restore-cli <snapshot file> [--restore]');
    process.exitCode = 2;
    return;
  }
  const keyFile = process.env.BACKUP_ENCRYPTION_KEY_FILE?.trim();
  const keyring = new BackupKeyring({
    BACKUP_ENCRYPTION_KEY: keyFile ? readFileSync(keyFile, 'utf8') : process.env.BACKUP_ENCRYPTION_KEY,
    BACKUP_ENCRYPTION_PREVIOUS_KEYS: process.env.BACKUP_ENCRYPTION_PREVIOUS_KEYS,
  });
  if (keyring.size === 0) throw new Error('BACKUP_ENCRYPTION_KEY is not set (at least 32 characters).');

  const path = resolve(file);
  const manifest = await checkSnapshotLines(readArchive(path, keyring));
  console.log(`The file is intact: ${manifest.rowCount} rows in ${manifest.tableCount} tables.`);
  if (flag !== '--restore') return;

  const target = process.env.BACKUP_RESTORE_TARGET_URL?.trim();
  if (!target) throw new Error('BACKUP_RESTORE_TARGET_URL is not set. Name a new, empty database.');
  const client = openSnapshotClient(target);
  try {
    const { notes } = await restoreSnapshot(client, readArchive(path, keyring), { rehearsal: false });
    for (const note of notes) console.log(`Note: ${note}`);
    console.log(`Restored and compared: every one of the ${manifest.rowCount} rows, all sequences and the whole structure match.`);
  } finally {
    await client.$disconnect();
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Not restored: ${message.replace(/postgres(ql)?:\/\/\S+/gi, '[database address]')}`);
  process.exitCode = 1;
});
