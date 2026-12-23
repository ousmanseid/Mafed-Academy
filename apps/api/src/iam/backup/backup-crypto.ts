import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';

/**
 * Encrypted snapshot file (format 2):
 *
 *   "MAFEDBK2" | header length (uint32) | header JSON | AES-256-GCM ciphertext | 16-byte tag
 *
 * The plaintext is gzip-compressed lines of JSON (see database-snapshot.ts). The header holds the key identifier and
 * the random 96-bit nonce and is authenticated with the data, so neither can be altered unnoticed. Everything is
 * streamed: the size of the database does not decide how much memory is used.
 */
const MAGIC = Buffer.from('MAFEDBK2', 'ascii');
const TAG_BYTES = 16;
const MAX_HEADER_BYTES = 16 * 1024;
export const BACKUP_FORMAT_VERSION = 2;
export const MIN_KEY_LENGTH = 32;

export interface ArchiveHeader {
  version: number;
  algorithm: 'aes-256-gcm';
  keyId: string;
  nonce: string;
  backupId: string;
  createdAt: string;
}

/** The archive cannot be trusted or opened. The message is safe to show. */
export class BackupArchiveError extends Error {}

export interface BackupKey {
  id: string;
  key: Buffer;
  /** Key of files written before format 2: a plain SHA-256 of the setting. */
  legacyKey: Buffer;
}

function deriveKey(raw: string): BackupKey {
  const derive = (info: string, bytes: number) => Buffer.from(hkdfSync('sha256', raw, 'mafed-backup', info, bytes));
  return {
    id: derive('key-id', 6).toString('hex'),
    key: derive('archive-encryption', 32),
    legacyKey: createHash('sha256').update(raw).digest(),
  };
}

/**
 * BACKUP_ENCRYPTION_KEY encrypts new snapshots. After a rotation the former key goes to
 * BACKUP_ENCRYPTION_PREVIOUS_KEYS (comma-separated), so older snapshots stay readable.
 */
export class BackupKeyring {
  readonly current: BackupKey | null;
  private readonly all: BackupKey[];

  constructor(env: Record<string, string | undefined> = process.env) {
    const current = env.BACKUP_ENCRYPTION_KEY?.trim() ?? '';
    const previous = (env.BACKUP_ENCRYPTION_PREVIOUS_KEYS ?? '').split(',').map((k) => k.trim());
    this.current = current.length >= MIN_KEY_LENGTH ? deriveKey(current) : null;
    this.all = [
      ...(this.current ? [this.current] : []),
      ...previous.filter((k) => k.length >= MIN_KEY_LENGTH).map(deriveKey),
    ];
  }

  find(keyId: string): BackupKey | null {
    return this.all.find((k) => k.id === keyId) ?? null;
  }

  get size(): number {
    return this.all.length;
  }

  legacyKeys(): Buffer[] {
    return this.all.map((k) => k.legacyKey);
  }
}

export interface WrittenArchive {
  sha256: string;
  byteSize: number;
}

/** Compresses, encrypts and writes the lines to `path`, which must not exist yet. */
export async function writeArchive(
  path: string,
  key: BackupKey,
  backupId: string,
  lines: AsyncIterable<string>,
): Promise<WrittenArchive> {
  const nonce = randomBytes(12);
  const header: ArchiveHeader = {
    version: BACKUP_FORMAT_VERSION,
    algorithm: 'aes-256-gcm',
    keyId: key.id,
    nonce: nonce.toString('base64'),
    backupId,
    createdAt: new Date().toISOString(),
  };
  const headerJson = Buffer.from(JSON.stringify(header), 'utf8');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(headerJson.length);
  const prefix = Buffer.concat([MAGIC, length, headerJson]);

  const cipher = createCipheriv('aes-256-gcm', key.key, nonce);
  cipher.setAAD(prefix);

  const hash = createHash('sha256');
  let byteSize = 0;
  const file = await open(path, 'wx', 0o600);
  try {
    const put = async (chunk: Buffer) => {
      hash.update(chunk);
      byteSize += chunk.length;
      await file.writeFile(chunk);
    };
    await put(prefix);
    await pipeline(Readable.from(lines), createGzip({ level: 6 }), cipher, async (source: AsyncIterable<Buffer>) => {
      for await (const chunk of source) await put(chunk);
    });
    await put(cipher.getAuthTag());
    await file.sync();
  } finally {
    await file.close();
  }
  return { sha256: hash.digest('hex'), byteSize };
}

export async function sha256OfFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** Reads the header; null for a file written before format 2. */
export async function readArchiveHeader(
  path: string,
): Promise<{ header: ArchiveHeader; prefix: Buffer; size: number } | null> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const start = Buffer.alloc(MAGIC.length + 4);
    const { bytesRead } = await file.read(start, 0, start.length, 0);
    if (bytesRead < start.length || !start.subarray(0, MAGIC.length).equals(MAGIC)) return null;
    const headerLength = start.readUInt32BE(MAGIC.length);
    if (headerLength > MAX_HEADER_BYTES || start.length + headerLength + TAG_BYTES > size) {
      throw new BackupArchiveError('The snapshot file is damaged or incomplete.');
    }
    const prefix = Buffer.alloc(start.length + headerLength);
    await file.read(prefix, 0, prefix.length, 0);
    let header: ArchiveHeader;
    try {
      header = JSON.parse(prefix.subarray(start.length).toString('utf8')) as ArchiveHeader;
    } catch {
      throw new BackupArchiveError('The snapshot file is damaged or has been changed.');
    }
    if (header?.version !== BACKUP_FORMAT_VERSION || header.algorithm !== 'aes-256-gcm') {
      throw new BackupArchiveError('The snapshot file uses a format this version of the system cannot read.');
    }
    return { header, prefix, size };
  } finally {
    await file.close();
  }
}

/**
 * Decrypts the archive line by line. The tag is checked only when the last byte has been read, so nothing read here
 * may be made permanent until the generator has finished without an error.
 */
export async function* readArchive(path: string, keyring: BackupKeyring): AsyncGenerator<string> {
  const opened = await readArchiveHeader(path);
  if (!opened) throw new BackupArchiveError('This is not a snapshot file this version of the system can restore.');
  const { header, prefix, size } = opened;
  const key = keyring.find(String(header.keyId));
  if (!key) {
    throw new BackupArchiveError(
      `The encryption key this snapshot was made with (key ${String(header.keyId).slice(0, 16)}) is not configured on the server.`,
    );
  }

  let decrypted: Promise<void> | null = null;
  try {
    const file = await open(path, 'r');
    const tag = Buffer.alloc(TAG_BYTES);
    try {
      await file.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
    } finally {
      await file.close();
    }
    const decipher = createDecipheriv('aes-256-gcm', key.key, Buffer.from(header.nonce, 'base64'), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(prefix);
    decipher.setAuthTag(tag);
    const stream = createGunzip({ chunkSize: 256 * 1024 });
    // An error of any stage destroys `stream`, which ends the loop below.
    decrypted = pipeline(createReadStream(path, { start: prefix.length, end: size - TAG_BYTES - 1 }), decipher, stream);
    decrypted.catch(() => undefined);

    let pending: Buffer[] = [];
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      let from = 0;
      for (let at = chunk.indexOf(10, from); at !== -1; at = chunk.indexOf(10, from)) {
        pending.push(chunk.subarray(from, at));
        const line = Buffer.concat(pending).toString('utf8');
        pending = [];
        from = at + 1;
        yield line;
      }
      if (from < chunk.length) pending.push(chunk.subarray(from));
    }
    await decrypted; // resolves only after the tag has been accepted
    if (pending.length > 0) throw new BackupArchiveError('The snapshot file is incomplete.');
  } catch (caught) {
    if (caught instanceof BackupArchiveError) throw caught;
    const err = decrypted ? await decrypted.then(() => caught, (reason: unknown) => reason) : caught;
    if (isArchiveDamage(err)) {
      throw new BackupArchiveError('The snapshot file is damaged or has been changed since it was made.');
    }
    throw err;
  }
}

function isArchiveDamage(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return (
    /unable to authenticate|unsupported state|invalid (tag|authentication|initialization)/i.test(e?.message ?? '') ||
    /^Z_|^ERR_CRYPTO|^ERR_STREAM_PREMATURE_CLOSE$/.test(e?.code ?? '')
  );
}

/** Files written before format 2 (nonce | tag | ciphertext of a pg_dump archive): true when one of the keys opens it. */
export async function verifyLegacyArchive(path: string, keyring: BackupKeyring): Promise<boolean> {
  for (const key of keyring.legacyKeys()) {
    const file = await open(path, 'r');
    const start = Buffer.alloc(12 + TAG_BYTES);
    try {
      const { bytesRead } = await file.read(start, 0, start.length, 0);
      if (bytesRead < start.length) return false;
    } finally {
      await file.close();
    }
    const decipher = createDecipheriv('aes-256-gcm', key, start.subarray(0, 12), { authTagLength: TAG_BYTES });
    decipher.setAuthTag(start.subarray(12));
    try {
      for await (const chunk of createReadStream(path, { start: start.length })) decipher.update(chunk as Buffer);
      decipher.final();
      return true;
    } catch {
      // Not this key, or damaged: the next key decides.
    }
  }
  return false;
}
