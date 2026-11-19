import { Injectable, Logger } from '@nestjs/common';
import { RagRetrievalResult } from './rag-retriever.service.js';
import { KelemeCallerContext } from './keleme-rbac.guard.js';

export interface LlmGenerationRequest {
  prompt: string;
  ragResult: RagRetrievalResult;
  callerContext: KelemeCallerContext;
}

export interface LlmGenerationResponse {
  answerText: string;
  isEscalatedToOffice: boolean;
  escalationOffice?: string;
  escalationNotice?: string;
  citedDocumentIds: string[];
  confidenceScore: number;
}

@Injectable()
export class LlmAdapterService {
  private readonly logger = new Logger(LlmAdapterService.name);

  // Institutional Office Escalation Directory (ERR-13)
  private readonly officeEscalationMap: Record<
    string,
    { office: string; deskLocation: string; contactPhone: string; hours: string }
  > = {
    admissions: {
      office: 'Registrar & Admissions Office',
      deskLocation: 'Administration Building, Ground Floor, Bole Campus, Addis Ababa',
      contactPhone: '+251 11 661 7788',
      hours: 'Mon–Fri 8:00 AM – 5:00 PM (EAT)',
    },
    finance: {
      office: 'Finance & Bursar Office',
      deskLocation: 'Administration Building, 1st Floor, Bole Campus, Addis Ababa',
      contactPhone: '+251 11 661 7789',
      hours: 'Mon–Fri 8:30 AM – 4:30 PM (EAT)',
    },
    academics: {
      office: 'Academic Dean & Department Heads',
      deskLocation: 'Academic Wing B, Room 204, Bole Campus, Addis Ababa',
      contactPhone: '+251 11 661 7790',
      hours: 'Mon–Fri 8:00 AM – 4:00 PM (EAT)',
    },
    general: {
      office: 'MAFED Academy Administration Office',
      deskLocation: 'Main Reception, Bole Campus, Addis Ababa',
      contactPhone: '+251 11 661 7788',
      hours: 'Mon–Sat 8:00 AM – 5:00 PM (EAT)',
    },
  };

  /**
   * Generate authoritative response or escalate under ERR-13 (INT-11)
   */
  async generateResponse(request: LlmGenerationRequest): Promise<LlmGenerationResponse> {
    const { prompt, ragResult, callerContext } = request;

    // 1. Check if ungrounded query -> Trigger ERR-13 Office Escalation
    if (!ragResult.hasGroundedContext || ragResult.retrievedChunks.length === 0) {
      this.logger.warn(`Query ungrounded in approved knowledge documents: "${prompt}" -> ERR-13 Office Escalation`);
      return this.buildEscalationResponse(prompt);
    }

    // 2. Synthesize response based on grounded knowledge chunks
    const primaryChunk = ragResult.retrievedChunks[0]!;
    const citations = ragResult.retrievedChunks.map((c) => `[Source: ${c.documentTitle} (${c.sourceOffice})]`);

    let answer = `According to official MAFED Academy guidelines:\n\n`;

    // Extract core information from retrieved chunks
    for (const chunk of ragResult.retrievedChunks) {
      answer += `• ${chunk.contentText}\n`;
    }

    answer += `\n*Sources:* ${citations.join('; ')}`;

    return {
      answerText: answer.trim(),
      isEscalatedToOffice: false,
      citedDocumentIds: ragResult.citedDocumentIds,
      confidenceScore: primaryChunk.relevanceScore,
    };
  }

  /**
   * Build office escalation response when information is ungrounded (ERR-13)
   */
  buildEscalationResponse(prompt: string): LlmGenerationResponse {
    const lower = prompt.toLowerCase();
    let escalationTarget = this.officeEscalationMap.general!;

    if (lower.includes('fee') || lower.includes('tuition') || lower.includes('payment') || lower.includes('telebirr') || lower.includes('bank')) {
      escalationTarget = this.officeEscalationMap.finance!;
    } else if (lower.includes('admissions') || lower.includes('apply') || lower.includes('entrance') || lower.includes('transfer')) {
      escalationTarget = this.officeEscalationMap.admissions!;
    } else if (lower.includes('grade') || lower.includes('mark') || lower.includes('exam') || lower.includes('curriculum')) {
      escalationTarget = this.officeEscalationMap.academics!;
    }

    const answerText =
      `I cannot find an approved, verified institutional answer for this specific inquiry in MAFED Academy's official documentation.\n\n` +
      `Under institutional integrity policy ERR-13, this matter has been escalated for direct assistance to:\n` +
      `• Office: ${escalationTarget.office}\n` +
      `• Location: ${escalationTarget.deskLocation}\n` +
      `• Telephone: ${escalationTarget.contactPhone}\n` +
      `• Office Hours: ${escalationTarget.hours}\n\n` +
      `Please visit the office or contact them during operating hours for verified guidance.`;

    return {
      answerText,
      isEscalatedToOffice: true,
      escalationOffice: escalationTarget.office,
      escalationNotice: `Escalated under ERR-13 to ${escalationTarget.office}`,
      citedDocumentIds: [],
      confidenceScore: 0.0,
    };
  }
}
