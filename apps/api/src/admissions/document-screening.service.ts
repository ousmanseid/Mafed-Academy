import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface ScreeningResult {
  isFlagged: boolean;
  advisoryNotes: string[];
  confidenceScore: number; // 0.0 to 1.0
}

/**
 * Enterprise Advisory Document Fraud Screening Service
 * Source Authority: INT-08, BR-031, TC-007
 *
 * Rule BR-031:
 * Automated fraud detection outputs are STRICTLY ADVISORY.
 * The system MUST NOT auto-reject applications.
 * The human Admissions Officer (ACT-04) retains ultimate verification authority.
 */
@Injectable()
export class DocumentScreeningService {
  private readonly logger = new Logger(DocumentScreeningService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Evaluates an uploaded document for potential reuse, duplicate hashes, or anomalies
   */
  async screenDocument(params: {
    sha256Hex: string;
    originalFilename: string;
    currentApplicationId: string;
    documentType: string;
    pathway: 'New' | 'Transfer';
  }): Promise<ScreeningResult> {
    const advisoryNotes: string[] = [];
    let isFlagged = false;
    let confidenceScore = 1.0;

    // 1. Check for duplicate certificate SHA-256 hash in prior applications (INT-08, TC-007)
    const duplicateDoc = await this.prisma.documentFile.findFirst({
      where: {
        sha256Hex: params.sha256Hex,
        applicationDocuments: {
          some: {
            applicationId: { not: params.currentApplicationId },
          },
        },
      },
      include: {
        applicationDocuments: {
          include: {
            application: true,
          },
        },
      },
    });

    if (duplicateDoc) {
      isFlagged = true;
      confidenceScore = 0.85;
      const priorAppNumber =
        duplicateDoc.applicationDocuments[0]?.application.applicationNumber || 'another application';
      advisoryNotes.push(
        `Advisory Warning (BR-031): Identical file hash previously submitted in application '${priorAppNumber}'. Potential certificate reuse.`,
      );
    }

    // 2. Filename heuristic checks
    const lowerName = params.originalFilename.toLowerCase();
    if (lowerName.includes('sample') || lowerName.includes('fake') || lowerName.includes('template')) {
      isFlagged = true;
      advisoryNotes.push(
        'Advisory Warning: Filename contains template or sample keywords. Manual verification recommended.',
      );
    }

    this.logger.debug(
      `Document screening completed for app ${params.currentApplicationId}: flagged=${isFlagged}, notes=${advisoryNotes.length}`,
    );

    return {
      isFlagged,
      advisoryNotes,
      confidenceScore,
    };
  }

  /**
   * Verifies required document checklist completeness based on pathway
   */
  validateRequiredChecklist(
    uploadedDocTypes: string[],
    pathway: 'New' | 'Transfer',
  ): { isComplete: boolean; missingTypes: string[] } {
    const requiredForNew = ['BirthCertificate', 'Grade8ExamCard', 'PriorReportCard'];
    const requiredForTransfer = ['BirthCertificate', 'TransferLetter', 'ClearanceSlip', 'OfficialTranscript'];

    const targetList = pathway === 'Transfer' ? requiredForTransfer : requiredForNew;
    const uploadedSet = new Set(uploadedDocTypes);

    const missingTypes = targetList.filter((docType) => !uploadedSet.has(docType));

    return {
      isComplete: missingTypes.length === 0,
      missingTypes,
    };
  }
}
