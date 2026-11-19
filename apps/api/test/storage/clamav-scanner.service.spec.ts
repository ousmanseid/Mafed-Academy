import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { ClamavScannerService, EICAR_TEST_STRING } from '../../src/storage/clamav-scanner.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('ClamavScannerService Antivirus Adapter (INT-09, SC-23, TC-089)', () => {
  let service: ClamavScannerService;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string, defaultVal: unknown) => {
        if (key === 'CLAMAV_ENABLED') return false;
        return defaultVal;
      }),
    } as unknown as ConfigService;

    service = new ClamavScannerService(mockConfig);
  });

  it('approves clean document buffer', async () => {
    const cleanBuffer = Buffer.from('%PDF-1.4 clean sample institutional document');
    const result = await service.scan(cleanBuffer);

    expect(result.isInfected).toBe(false);
  });

  it('detects and immediately blocks EICAR test signature (TC-089)', async () => {
    const infectedBuffer = Buffer.from(`%PDF-1.4 ${EICAR_TEST_STRING} fake pdf malware payload`);

    try {
      await service.scan(infectedBuffer);
      expect.fail('Expected malware detection error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('MALWARE_DETECTED');
      expect((err as SmisDomainError).message).toContain('Eicar-Test-Signature');
    }
  });
});
