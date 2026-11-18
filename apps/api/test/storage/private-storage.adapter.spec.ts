import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { PrivateStorageAdapter } from '../../src/storage/private-storage.adapter.js';
import { SmisDomainError } from '@mafed/shared';

describe('PrivateStorageAdapter (SC-24, TC-090)', () => {
  let adapter: PrivateStorageAdapter;
  let mockConfig: ConfigService;
  const testStorageDir = path.resolve('./storage/test_storage_uploads');

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'LOCAL_STORAGE_ROOT') return testStorageDir;
        return undefined;
      }),
    } as unknown as ConfigService;

    adapter = new PrivateStorageAdapter(mockConfig);
  });

  afterEach(async () => {
    try {
      await fs.rm(testStorageDir, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  it('persists file with random storage key and accurate SHA-256 checksum', async () => {
    const buffer = Buffer.from('%PDF-1.4 test certificate content');
    const result = await adapter.save(buffer, 'grade_10_cert.pdf');

    expect(result.storageKey).toMatch(/^file_\d+_[a-f0-9]+\.pdf$/);
    expect(result.sizeBytes).toBe(buffer.length);
    expect(result.sha256Checksum.length).toBe(64); // SHA-256

    // Read back
    const readBuffer = await adapter.read(result.storageKey);
    expect(readBuffer.toString('utf8')).toBe(buffer.toString('utf8'));
  });

  it('strictly blocks path traversal attempts in storage keys (TC-090)', async () => {
    const maliciousKeys = [
      '../../etc/passwd',
      '..\\..\\windows\\win.ini',
      'subfolder/file.pdf',
      '../storage/private_uploads/file.pdf',
    ];

    for (const key of maliciousKeys) {
      expect(() => adapter.resolveSafePath(key)).toThrow(SmisDomainError);
    }
  });

  it('returns uniform 404 when reading a non-existent file', async () => {
    await expect(adapter.read('file_non_existent.pdf')).rejects.toThrow(SmisDomainError);
  });

  it('deletes stored file successfully', async () => {
    const buffer = Buffer.from('temp data');
    const saved = await adapter.save(buffer, 'temp.txt');

    await adapter.delete(saved.storageKey);
    await expect(adapter.read(saved.storageKey)).rejects.toThrow(SmisDomainError);
  });
});
