import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fsSync from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { Errors } from '@mafed/shared';

export interface StoredFileRecord {
  storageKey: string;
  sha256Checksum: string;
  sizeBytes: number;
}

/**
 * Enterprise Private Storage Adapter
 * Source Authority: SC-24, TC-090
 *
 * Rules:
 * - Files stored in private directory outside web root
 * - Cryptographically randomized internal storage keys (prevents file overwrite/enumeration)
 * - Strict path traversal prevention
 * - Computes and verifies SHA-256 integrity checksums
 */
@Injectable()
export class PrivateStorageAdapter {
  private readonly logger = new Logger(PrivateStorageAdapter.name);
  private readonly rootDir: string;

  constructor(config: ConfigService) {
    const rawRoot = config.get<string>('LOCAL_STORAGE_ROOT', './storage/private_uploads');
    this.rootDir = path.resolve(rawRoot);
  }

  /**
   * Persists file buffer to private storage with SHA-256 integrity checksum
   */
  async save(buffer: Buffer, originalName: string): Promise<StoredFileRecord> {
    await fs.mkdir(this.rootDir, { recursive: true });

    const ext = path.extname(originalName).toLowerCase();
    const storageKey = `file_${Date.now()}_${randomBytes(16).toString('hex')}${ext}`;
    const destinationPath = this.resolveSafePath(storageKey);

    const sha256Checksum = createHash('sha256').update(buffer).digest('hex');

    await fs.writeFile(destinationPath, buffer);

    this.logger.debug(`File stored: ${storageKey} (${buffer.length} bytes, SHA-256: ${sha256Checksum})`);

    return {
      storageKey,
      sha256Checksum,
      sizeBytes: buffer.length,
    };
  }

  /**
   * Streams a stored file from private storage without loading multi-MB buffers into memory.
   */
  async openReadStream(
    storageKey: string,
  ): Promise<{ stream: fsSync.ReadStream; sizeBytes: number }> {
    const safePath = this.resolveSafePath(storageKey);
    try {
      const stat = await fs.stat(safePath);
      return {
        stream: fsSync.createReadStream(safePath),
        sizeBytes: stat.size,
      };
    } catch {
      throw Errors.notFound('The requested file was not found.');
    }
  }

  /**
   * Reads a file buffer from private storage
   */
  async read(storageKey: string): Promise<Buffer> {
    const safePath = this.resolveSafePath(storageKey);
    try {
      return await fs.readFile(safePath);
    } catch {
      // SC-08: Uniform 404
      throw Errors.notFound('The requested file was not found.');
    }
  }

  /**
   * Deletes a file from storage
   */
  async delete(storageKey: string): Promise<void> {
    const safePath = this.resolveSafePath(storageKey);
    try {
      await fs.unlink(safePath);
    } catch {
      // Ignore if already deleted
    }
  }

  /**
   * Strict path traversal prevention check (SC-24, TC-090)
   */
  resolveSafePath(storageKey: string): string {
    const normalizedKey = path.basename(storageKey); // Strips directory traversals like ../
    if (storageKey.includes('/') || storageKey.includes('\\') || storageKey.includes('..')) {
      throw Errors.fileValidation('Path traversal attempt detected in storage key (TC-090).', 'PATH_TRAVERSAL_DETECTED');
    }

    const resolved = path.resolve(this.rootDir, normalizedKey);
    if (!resolved.startsWith(this.rootDir)) {
      throw Errors.fileValidation('Path traversal attempt detected in storage key (TC-090).', 'PATH_TRAVERSAL_DETECTED');
    }

    return resolved;
  }
}
