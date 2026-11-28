import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  providerMode?: 'local_ollama' | 'gemini' | 'extractive_rag' | 'err13_escalation';
}

@Injectable()
export class LlmAdapterService {
  private readonly logger = new Logger(LlmAdapterService.name);

  // ERR-13 escalation targets are office names only. Contact details must come from CMS/config.
  private readonly officeEscalationMap: Record<string, string> = {
    admissions: 'Registrar & Admissions Office',
    finance: 'Finance & Bursar Office',
    academics: 'Academic Dean & Department Heads',
    general: 'MAFED Academy Administration Office',
  };

  constructor(@Optional() private readonly config?: ConfigService) {}

  private getSetting(key: string, fallback = ''): string {
    return (this.config?.get<string>(key) ?? process.env[key] ?? fallback).trim();
  }

  /**
   * Generate authoritative grounded response or escalate under ERR-13 (INT-11)
   */
  async generateResponse(request: LlmGenerationRequest): Promise<LlmGenerationResponse> {
    const { prompt, ragResult, callerContext } = request;

    // 1. Check if ungrounded query -> Trigger ERR-13 Office Escalation (no LLM hallucination allowed)
    if (!ragResult?.hasGroundedContext || !ragResult.retrievedChunks || ragResult.retrievedChunks.length === 0) {
      this.logger.warn(`Query ungrounded in approved knowledge documents: "${prompt}" -> ERR-13 Office Escalation`);
      return this.buildEscalationResponse(prompt);
    }

    const primaryChunk = ragResult.retrievedChunks[0]!;
    const citations = ragResult.retrievedChunks.map((c) => `[Source: ${c.documentTitle} (${c.sourceOffice})]`);
    const citedDocumentIds = ragResult.citedDocumentIds ?? Array.from(new Set(ragResult.retrievedChunks.map((c) => c.documentId)));

    // 2. Attempt configured LLM synthesis constrained strictly to retrieved chunks
    const provider = this.getSetting('KELEME_AI_PROVIDER', 'extractive');
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

    if (!isTestEnv && provider === 'local_ollama') {
      const ollamaText = await this.tryLocalOllama(prompt, ragResult.assembledContextText, callerContext.actorCode);
      if (ollamaText) {
        return {
          answerText: `${ollamaText.trim()}\n\n*Sources:* ${citations.join('; ')}`,
          isEscalatedToOffice: false,
          citedDocumentIds,
          confidenceScore: primaryChunk.relevanceScore,
          providerMode: 'local_ollama',
        };
      }
    } else if (!isTestEnv && provider === 'gemini') {
      const geminiText = await this.tryGemini(prompt, ragResult.assembledContextText, callerContext.actorCode);
      if (geminiText) {
        return {
          answerText: `${geminiText.trim()}\n\n*Sources:* ${citations.join('; ')}`,
          isEscalatedToOffice: false,
          citedDocumentIds,
          confidenceScore: primaryChunk.relevanceScore,
          providerMode: 'gemini',
        };
      }
    }

    // 3. Deterministic Grounded Extractive Synthesis (zero hallucination fallback when LLM daemon offline)
    let answer = 'According to official MAFED Academy guidelines:\n\n';
    for (const chunk of ragResult.retrievedChunks) {
      answer += `• ${chunk.contentText}\n`;
    }
    answer += `\n*Sources:* ${citations.join('; ')}`;

    return {
      answerText: answer.trim(),
      isEscalatedToOffice: false,
      citedDocumentIds,
      confidenceScore: primaryChunk.relevanceScore,
      providerMode: 'extractive_rag',
    };
  }

  private async tryLocalOllama(prompt: string, contextText: string, actorCode: string | number): Promise<string | null> {
    const endpoint = this.getSetting('KELEME_LOCAL_ENDPOINT');
    if (!endpoint) return null;
    const model = this.getSetting('KELEME_OLLAMA_MODEL', 'llama3.2');

    try {
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          model,
          stream: false,
          prompt: [
            `You are Keleme, read-only institutional assistant for MAFED Academy (caller scope: ${actorCode}).`,
            'Answer strictly and exclusively using the verified excerpts below. Do not invent facts, numbers, contacts, or actions.',
            `Verified excerpts:\n${contextText}`,
            `Question: ${prompt}`,
          ].join('\n\n'),
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { response?: string };
      return data?.response?.trim() ? data.response : null;
    } catch {
      return null;
    }
  }

  private async tryGemini(prompt: string, contextText: string, actorCode: string | number): Promise<string | null> {
    const apiKey = this.getSetting('KELEME_AI_API_KEY');
    if (!apiKey) return null;
    const model = this.getSetting('KELEME_GEMINI_MODEL', 'gemini-2.0-flash');

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: [
                    `You are Keleme, read-only institutional assistant for MAFED Academy (caller scope: ${actorCode}).`,
                    'Answer strictly and exclusively using the verified excerpts below. Do not invent facts, contacts, or write operations.',
                    `Verified excerpts:\n${contextText}`,
                    `Question: ${prompt}`,
                  ].join('\n\n'),
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    } catch {
      return null;
    }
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
      `• Office: ${escalationTarget}\n\n` +
      `Please use the official contact channels published on the MAFED Academy website for verified guidance.`;

    return {
      answerText,
      isEscalatedToOffice: true,
      escalationOffice: escalationTarget,
      escalationNotice: `Escalated under ERR-13 to ${escalationTarget}`,
      citedDocumentIds: [],
      confidenceScore: 0.0,
      providerMode: 'err13_escalation',
    };
  }
}
