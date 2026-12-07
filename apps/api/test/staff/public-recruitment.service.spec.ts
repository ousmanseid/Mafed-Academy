import { describe, expect, it, vi } from 'vitest';
import { PublicRecruitmentService } from '../../src/staff/public-recruitment.service.js';

describe('PublicRecruitmentService defensive DTO validation', () => {
  const service = new PublicRecruitmentService(
    {
      vacancy: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
      recruitmentApplication: { findFirst: vi.fn().mockResolvedValue(null), findUnique: vi.fn().mockResolvedValue(null) },
    } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  it('rejects undefined lookup payloads with validation error instead of TypeError', async () => {
    await expect(service.lookupPublicApplication(undefined as any)).rejects.toThrow(
      /valid applicant email address/i,
    );
    await expect(service.requestPublicTrackingLink(undefined as any)).rejects.toThrow(
      /email and application reference code are required/i,
    );
  });

  it('rejects undefined contract response payloads with validation error instead of TypeError', async () => {
    await expect(service.respondToContract(undefined as any)).rejects.toThrow(
      /secure contract link/i,
    );
    await expect(service.respondToPublicOffer(undefined as any)).rejects.toThrow(
      /secure contract link/i,
    );
  });
});
