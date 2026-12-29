/**
 * Copies the backups of the Mafed server to the school computer, so that they survive the loss of the server.
 * Windows runs it every day (task "Mafed Academy server backup copy"); it can also be started by hand:
 *
 *   node scripts/fetch-server-backups.mjs
 *
 * It fetches only what is missing here, opens every new database backup completely, and compares every new uploaded
 * file. It never changes anything on the server and never removes anything here.
 * To open a backup: the key in backup-key.txt beside the copies, and docs/RUNBOOK_DISASTER_RECOVERY.md. Without that
 * key the backups are useless, so keep it in a second place too.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const folder = process.env.MAFED_COPY_DIR?.trim() || 'D:/Mafed Backups/server';
const server = process.env.MAFED_SERVER?.trim() || 'mafed@20.219.8.171';
const keyFile = process.env.MAFED_SERVER_KEY?.trim() || join(homedir(), '.ssh', 'mafed_azure');
const DATA = '/opt/mafed/data';
const WARN_AFTER_HOURS = 72;
const STAMP = join(folder, 'last-good-copy.txt');

const log = (text) => {
  const line = `${new Date().toLocaleString('sv-SE')} ${text}`;
  console.log(line);
  appendFileSync(join(folder, 'copy-log.txt'), `${line}\r\n`);
};

/** Runs one command on the server. The answer goes to `file`, or comes back as text. */
function remote(command, { file, input } = {}) {
  return new Promise((done, fail) => {
    const ssh = spawn('ssh', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=15', server, command]);
    const out = [];
    let problem = '';
    ssh.stdout.on('data', (part) => (file ? appendFileSync(file, part) : out.push(part)));
    ssh.stderr.on('data', (part) => (problem += part));
    ssh.on('error', fail);
    ssh.on('close', (code) => (code === 0 ? done(Buffer.concat(out).toString('utf8')) : fail(new Error(`the server did not answer correctly: ${problem.trim().slice(-200) || `code ${code}`}`))));
    ssh.stdin.on('error', () => {});
    ssh.stdin.end(input ?? '');
  });
}

const sha256 = (file) =>
  new Promise((done, fail) => {
    const hash = createHash('sha256');
    createReadStream(file).on('data', (part) => hash.update(part)).on('error', fail).on('end', () => done(hash.digest('hex')));
  });

/** Names from the server become paths here: only plain relative names are accepted. */
const safe = (name) => /^[\w][\w.@ -]*(\/[\w][\w.@ -]*)*$/.test(name);
const quote = (name) => `'${name}'`;

/** Fetches the files of one server folder that are missing here, each checked with the server's own checksum. */
async function fetchFolder(from, to, pattern) {
  const list = await remote(`sudo find ${DATA}/${from} -type f -name '${pattern}' -printf '%P\\t%s\\n'`);
  const all = list.split('\n').filter(Boolean).map((line) => line.split('\t'));
  const odd = all.filter(([name]) => !safe(name));
  if (odd.length) throw new Error(`${odd.length} file name(s) on the server were not understood`);
  const missing = all.filter(([name, size]) => !existsSync(join(to, name)) || statSync(join(to, name)).size !== Number(size)).map(([name]) => name);
  if (!missing.length) return { total: all.length, fetched: [] };
  const sums = await remote(`sudo sh -c 'cd ${DATA}/${from} && xargs -0 sha256sum'`, { input: missing.join('\0') + '\0' });
  const expected = new Map(sums.split('\n').filter(Boolean).map((line) => [line.slice(66), line.slice(0, 64)]));
  for (const name of missing) {
    const target = join(to, name);
    if (existsSync(target)) throw new Error(`${name} is here already but differs from the server; it was not replaced`);
    mkdirSync(dirname(target), { recursive: true });
    const partial = `${target}.partial`;
    rmSync(partial, { force: true });
    writeFileSync(partial, '');
    await remote(`sudo cat ${quote(`${DATA}/${from}/${name}`)}`, { file: partial });
    if ((await sha256(partial)) !== expected.get(name)) throw new Error(`${name} did not arrive complete`);
    renameSync(partial, target);
  }
  return { total: all.length, fetched: missing };
}

async function main() {
  mkdirSync(folder, { recursive: true });
  const database = await fetchFolder('backups/daily', join(folder, 'database'), '*.mafedbak');
  const uploads = await fetchFolder('uploads', join(folder, 'uploads'), '*');

  const code = (file) => import(pathToFileURL(join(root, 'apps/api/dist/iam/backup', file)).href);
  const { checkSnapshotLines } = await code('database-snapshot.js');
  const { BackupKeyring, readArchive } = await code('backup-crypto.js');
  const keyring = new BackupKeyring({ BACKUP_ENCRYPTION_KEY: readFileSync(join(folder, 'backup-key.txt'), 'utf8').trim() });
  const newest = (await remote(`sudo ls ${DATA}/backups/daily`)).split('\n').filter((name) => name.endsWith('.mafedbak')).sort().at(-1);
  if (!newest) throw new Error('there is no backup on the server');
  const checked = await checkSnapshotLines(readArchive(join(folder, 'database', newest), keyring));
  if (!checked.rowCount) throw new Error(`${newest} is empty`);

  const age = (Date.now() - new Date(newest.replace(/^mafed-(\S{10})_(\d\d)(\d\d)(\d\d).*$/, '$1T$2:$3:$4+03:00')).getTime()) / 3_600_000;
  if (!(age < 30)) throw new Error(`the newest backup on the server is ${Math.round(age)} hours old`);
  writeFileSync(STAMP, String(Date.now()));
  log(`OK ${newest}: ${checked.rowCount} rows open correctly. New here: ${database.fetched.length} backup(s), ${uploads.fetched.length} of ${uploads.total} uploaded file(s).`);
}

main().catch((error) => {
  mkdirSync(folder, { recursive: true });
  log(`FAILED ${String(error?.message ?? error).replace(/\s+/g, ' ').slice(0, 300)}`);
  const last = existsSync(STAMP) ? Number(readFileSync(STAMP, 'utf8')) : 0;
  // A window only when it has not worked for days: the computer is often simply offline.
  if (Date.now() - last > WARN_AFTER_HOURS * 3_600_000) {
    spawn('msg.exe', ['*', '/TIME:0', 'Mafed: for more than 3 days no backup was copied from the server to this computer. See D:\\Mafed Backups\\server\\copy-log.txt'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  }
  process.exitCode = 1;
});
