import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaService } from '../database/prisma.service.js';
import { PasswordService } from '../auth/password.service.js';
import { FileDownloadService } from '../storage/file-download.service.js';
import { BackupKeyring, readArchive, writeArchive } from './backup/backup-crypto.js';

type KeyState = 'Ready' | 'Development value' | 'Missing';

const DEVELOPMENT_VALUE = /dev_|_dev_|development|mock|placeholder|replace_in_production|change_me/i;

/**
 * What the Super Admin sees on the security page: which secrets are in place, and whether each protection works when
 * it is really used. Secrets live in the server's environment, so they are changed there and not from a web page.
 * No secret, and nothing derived from one except the snapshot key's identifier, is ever returned.
 */
@Injectable()
export class SecurityStatusService {
  private readonly logger = new Logger(SecurityStatusService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly passwords: PasswordService,
    private readonly fileLinks: FileDownloadService,
  ) {}

  async getStatus() {
    const [checks, passwords] = await Promise.all([this.runChecks(), this.passwordStorage()]);
    return { success: true, checkedAt: new Date(), keys: this.keys(), checks, passwords };
  }

  private keys() {
    const state = (name: string, minLength: number): KeyState => {
      const value = String(this.config.get<string>(name) ?? process.env[name] ?? '').trim();
      if (value.length < minLength) return 'Missing';
      return DEVELOPMENT_VALUE.test(value) ? 'Development value' : 'Ready';
    };
    const keyring = new BackupKeyring();
    return [
      {
        setting: 'BACKUP_ENCRYPTION_KEY',
        name: 'Database snapshots',
        purpose: 'Encrypts every database snapshot.',
        ifMissing: 'Snapshots cannot be made.',
        howToChange:
          'Move the old value to BACKUP_ENCRYPTION_PREVIOUS_KEYS, so earlier snapshots can still be opened, then set the new value.',
        state: state('BACKUP_ENCRYPTION_KEY', 32),
        keyId: keyring.current?.id ?? null,
        previousKeys: Math.max(0, keyring.size - (keyring.current ? 1 : 0)),
      },
      {
        setting: 'COOKIE_SIGNING_SECRET',
        name: 'Sign-in cookies',
        purpose: 'Signs the cookie that keeps people signed in.',
        ifMissing: 'The server does not start in production.',
        howToChange: 'Set a new value. Everyone has to sign in again.',
        state: state('COOKIE_SIGNING_SECRET', 16),
      },
      {
        setting: 'TOKEN_ENCRYPTION_KEY',
        name: 'Private file links',
        purpose: 'Signs the short-lived links used to open private documents.',
        ifMissing: 'The server does not start in production.',
        howToChange: 'Set a new value. Links already opened stop working and are made again when the page is reloaded.',
        state: state('TOKEN_ENCRYPTION_KEY', 32),
      },
      {
        setting: 'ID_CARD_SIGNING_SECRET',
        name: 'Student ID cards',
        purpose: 'Makes the code in the QR of each new student card.',
        ifMissing: 'A temporary value is used outside production. In production the server does not start.',
        howToChange: 'Set a new value. Cards already issued stay valid.',
        state: state('ID_CARD_SIGNING_SECRET', 32),
      },
      {
        setting: 'CHAPA_WEBHOOK_SECRET',
        name: 'Chapa payment notices',
        purpose: 'Proves that a payment notice really came from Chapa.',
        ifMissing: 'Notices from Chapa are refused. Payments are confirmed by asking Chapa directly.',
        howToChange: 'Set the same new value in the Chapa dashboard and on the server.',
        state: state('CHAPA_WEBHOOK_SECRET', 1),
      },
    ];
  }

  private async runChecks() {
    const checks: Array<{ name: string; description: string; run: () => Promise<boolean> }> = [
      {
        name: 'Passwords',
        description: 'A password is stored as a one-way Argon2id value: the right password is accepted and a wrong one refused.',
        run: async () => {
          const password = `Aa1!${randomBytes(12).toString('hex')}`;
          const hash = await this.passwords.hash(password);
          return (
            hash.startsWith('$argon2id$') &&
            (await this.passwords.verify(password, hash)) &&
            !(await this.passwords.verify(`${password}x`, hash))
          );
        },
      },
      {
        name: 'Snapshot encryption',
        description: 'A test file is encrypted and opened again, and a copy with one changed byte is refused.',
        run: () => this.checkArchive(),
      },
      {
        name: 'Private file links',
        description: 'A signed link opens its own file only; a link changed for another file is refused.',
        run: async () => {
          const fileId = randomUUID();
          const { token, expiresAt } = this.fileLinks.generateSignedToken(fileId, 1);
          this.fileLinks.verifyToken(fileId, token, expiresAt);
          try {
            this.fileLinks.verifyToken(randomUUID(), token, expiresAt);
            return false;
          } catch {
            return true;
          }
        },
      },
      {
        name: 'Audit trail',
        description: 'The database itself blocks changing or deleting audit records.',
        run: async () => {
          const rows = await this.prisma.$queryRaw<unknown[]>`
            SELECT 1 FROM pg_trigger WHERE tgname = 'trg_ic_14_audit_immutable' AND tgrelid = 'audit_log'::regclass AND tgenabled IN ('O', 'A')`;
          return rows.length > 0;
        },
      },
    ];
    return Promise.all(
      checks.map(async ({ name, description, run }) => {
        try {
          return { name, description, passed: await run() };
        } catch (err) {
          this.logger.error(`Security check "${name}" failed: ${(err as Error)?.message ?? 'unknown error'}`);
          return { name, description, passed: false };
        }
      }),
    );
  }

  private async checkArchive(): Promise<boolean> {
    const keyring = new BackupKeyring();
    if (!keyring.current) return false;
    const folder = await mkdtemp(join(tmpdir(), 'mafed-check-'));
    try {
      const path = join(folder, 'sample');
      const sample = randomBytes(64).toString('hex');
      await writeArchive(path, keyring.current, 'self-check', (async function* () {
        yield `${sample}\n`;
      })());
      const read = async () => {
        const lines: string[] = [];
        for await (const line of readArchive(path, keyring)) lines.push(line);
        return lines;
      };
      if ((await read())[0] !== sample) return false;
      const bytes = await readFile(path);
      bytes[bytes.length - 20]! ^= 1;
      await writeFile(path, bytes);
      return await read().then(
        () => false,
        () => true,
      );
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  private async passwordStorage() {
    const [row] = await this.prisma.$queryRaw<Array<{ protected: number; waiting: number; other: number; two_step: number }>>`
      SELECT count(*) FILTER (WHERE password_hash LIKE '$argon2id$%')::int AS protected,
             count(*) FILTER (WHERE password_hash LIKE '$pending_activation$%')::int AS waiting,
             count(*) FILTER (WHERE password_hash NOT LIKE '$argon2id$%' AND password_hash NOT LIKE '$pending_activation$%')::int AS other,
             count(*) FILTER (WHERE mfa_enabled)::int AS two_step
        FROM user_account`;
    return {
      protected: row?.protected ?? 0,
      waitingForActivation: row?.waiting ?? 0,
      other: row?.other ?? 0,
      twoStepSignIn: row?.two_step ?? 0,
    };
  }
}
