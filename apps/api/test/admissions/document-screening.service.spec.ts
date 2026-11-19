import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DocumentScreeningService } from '../../src/admissions/document-screening.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';

describe('DocumentScreeningService Advisory Rules (INT-08, BR-031, TC-007)', () => {
  let service: DocumentScreeningService;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    mockPrisma = {
      documentFile: {
        findFirst: vi.fn(),
      },
    } as unknown as PrismaService;

    service = new DocumentScreeningService(mockPrisma);
  });

  it('approves unique document without raising advisory warnings', async () => {
    vi.spyOn(mockPrisma.documentFile, 'findFirst').mockResolvedValue(null);

    const result = await service.screenDocument({
      sha256Hex: 'abc123uniquehash456789012345678901234567890123456789012345678901',
      originalFilename: 'ministry_grade8_card.pdf',
      currentApplicationId: 'app_1',
      documentType: 'Grade8ExamCard',
      pathway: 'New',
    });

    expect(result.isFlagged).toBe(false);
    expect(result.advisoryNotes.length).toBe(0);
  });

  it('flags duplicate SHA-256 hash from another application as advisory warning without rejecting (BR-031, TC-007)', async () => {
    vi.spyOn(mockPrisma.documentFile, 'findFirst').mockResolvedValue({
      id: 'doc_existing',
      sha256Hex: 'reused_hash_123',
      applicationDocuments: [
        {
          application: {
            applicationNumber: 'APP-2025-0042',
          },
        },
      ],
    } as never);

    const result = await service.screenDocument({
      sha256Hex: 'reused_hash_123',
      originalFilename: 'transcript_copy.pdf',
      currentApplicationId: 'app_2',
      documentType: 'OfficialTranscript',
      pathway: 'Transfer',
    });

    // Strictly advisory (BR-031): Returns flag and notes, never throws an error
    expect(result.isFlagged).toBe(true);
    expect(result.advisoryNotes[0]).toContain("previously submitted in application 'APP-2025-0042'");
    expect(result.confidenceScore).toBe(0.85);
  });

  it('validates document checklist for New student pathway', () => {
    const incomplete = service.validateRequiredChecklist(['BirthCertificate'], 'New');
    expect(incomplete.isComplete).toBe(false);
    expect(incomplete.missingTypes).toContain('Grade8ExamCard');
    expect(incomplete.missingTypes).toContain('PriorReportCard');

    const complete = service.validateRequiredChecklist(
      ['BirthCertificate', 'Grade8ExamCard', 'PriorReportCard'],
      'New',
    );
    expect(complete.isComplete).toBe(true);
    expect(complete.missingTypes.length).toBe(0);
  });

  it('validates document checklist for Transfer student pathway', () => {
    const complete = service.validateRequiredChecklist(
      ['BirthCertificate', 'TransferLetter', 'ClearanceSlip', 'OfficialTranscript'],
      'Transfer',
    );
    expect(complete.isComplete).toBe(true);
  });
});
