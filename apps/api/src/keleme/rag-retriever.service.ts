import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { KnowledgeDocumentService } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { KelemeCallerContext } from './keleme-rbac.guard.js';

export interface RetrievedChunkContext {
  documentId: string;
  documentTitle: string;
  sourceOffice: string;
  chunkIndex: number;
  contentText: string;
  relevanceScore: number;
}

export interface RagRetrievalResult {
  hasGroundedContext: boolean;
  retrievedChunks: RetrievedChunkContext[];
  assembledContextText: string;
  citedDocumentIds: string[];
}

@Injectable()
export class RagRetrieverService {
  private readonly logger = new Logger(RagRetrieverService.name);

  // In-memory approved documents & chunks repository for tests and development
  private readonly defaultKnowledgeBase: Array<{
    documentId: string;
    documentTitle: string;
    sourceOffice: string;
    audienceScope: string;
    chunks: string[];
  }> = [
    {
      documentId: 'kb-doc-001',
      documentTitle: 'MAFED Academy Admissions Policy & Prerequisite Guidelines (2017 E.C.)',
      sourceOffice: 'Registrar',
      audienceScope: 'Public',
      chunks: [
        'MAFED Academy offers admissions for Grades 9, 10, 11, and 12 across Natural Science STEM and Social Science tracks at Bole Campus, Addis Ababa.',
        'Prerequisites for Grade 9 admission include a certified Ministry of Education Grade 8 completion certificate, an official birth certificate, and an applicant pass score on the diagnostic entrance assessment.',
        'Admissions application fee is ETB 1,250.00 payable via Telebirr or Commercial Bank of Ethiopia (CBE Birr). Tuition fees must be paid following official registrar acceptance.',
      ],
    },
    {
      documentId: 'kb-doc-002',
      documentTitle: 'Tuition Fee Schedule, Settlement Timelines & Telebirr Channels',
      sourceOffice: 'Finance',
      audienceScope: 'Public',
      chunks: [
        'Tuition fees for regular secondary programs are ETB 4,500.00 per term for Grades 9-10 and ETB 5,200.00 per term for Grades 11-12 STEM programs.',
        'Payments can be made directly via Telebirr merchant code 882190 or CBE account 1000192847291. Official receipts are issued with unique identifier RCT-YYYY-NNNNNN.',
        'Tuition payments settled via bank deposit slip require Finance Officer reconciliation within 48 business hours.',
      ],
    },
    {
      documentId: 'kb-doc-003',
      documentTitle: 'Academic Calendar Milestones & Continuous Assessment Rules (Semester I)',
      sourceOffice: 'Academics',
      audienceScope: 'Student',
      chunks: [
        'The 2017 E.C. academic calendar commences in Meskerem (September) and concludes in Sene (June). Midterm examinations take place in Week 9.',
        'Continuous assessment weighting comprises Assignment 20%, Midterm Examination 30%, and Final Examination 50%. A total score of 50% is required to pass.',
        'Assessment scores once locked by the subject instructor cannot be altered without Department Head and School Director formal sign-off under integrity rule IC-05.',
      ],
    },
    {
      documentId: 'kb-doc-004',
      documentTitle: 'Faculty Code of Conduct, Attendance Marking & Leave Protocol',
      sourceOffice: 'Director',
      audienceScope: 'Staff',
      chunks: [
        'Teaching faculty must record period attendance within 15 minutes of lesson commencement.',
        'Faculty leave requests must be submitted at least 48 hours in advance through the HR console under workflow WF-07.',
        'Department heads conduct quarterly syllabus moderation and continuous assessment verification.',
      ],
    },
  ];

  constructor(
    private readonly prisma: PrismaService,
    private readonly docService: KnowledgeDocumentService,
    private readonly chunker: KnowledgeChunkerService
  ) {}

  /**
   * Retrieve grounded context strictly using smis_readonly_ai principles (SC-26, SC-27)
   */
  async retrieveGroundedContext(
    query: string,
    callerContext: KelemeCallerContext,
    topK = 3,
    minScoreThreshold = 0.2
  ): Promise<RagRetrievalResult> {
    const queryEmbedding = this.chunker.generateDeterministicEmbedding(query);
    const queryTerms = query.toLowerCase().split(/\W+/).filter((t) => t.length > 2);

    const candidates: RetrievedChunkContext[] = [];

    const allowedScopes = callerContext.allowedScopes || ['Public'];

    // Filter memory knowledge base by caller's allowed audience scopes
    for (const doc of this.defaultKnowledgeBase) {
      if (!allowedScopes.includes(doc.audienceScope) && doc.audienceScope !== 'Public') {
        continue;
      }

      for (let i = 0; i < doc.chunks.length; i++) {
        const chunkText = doc.chunks[i]!;
        const chunkEmbedding = this.chunker.generateDeterministicEmbedding(chunkText);
        const score = this.calculateSimilarity(queryEmbedding, chunkEmbedding, queryTerms, chunkText);

        if (score >= minScoreThreshold) {
          candidates.push({
            documentId: doc.documentId,
            documentTitle: doc.documentTitle,
            sourceOffice: doc.sourceOffice,
            chunkIndex: i,
            contentText: chunkText,
            relevanceScore: score,
          });
        }
      }
    }

    // Sort by relevance score descending
    candidates.sort((a, b) => b.relevanceScore - a.relevanceScore);
    const selectedChunks = candidates.slice(0, topK);

    if (selectedChunks.length === 0) {
      return {
        hasGroundedContext: false,
        retrievedChunks: [],
        assembledContextText: '',
        citedDocumentIds: [],
      };
    }

    const assembled = selectedChunks
      .map(
        (c) =>
          `[Source: "${c.documentTitle}" (${c.sourceOffice}) - Ref: ${c.documentId}#${c.chunkIndex}]\n${c.contentText}`
      )
      .join('\n\n');

    const citedDocIds = Array.from(new Set(selectedChunks.map((c) => c.documentId)));

    return {
      hasGroundedContext: true,
      retrievedChunks: selectedChunks,
      assembledContextText: assembled,
      citedDocumentIds: citedDocIds,
    };
  }

  /**
   * Cosine similarity combined with exact keyword match weighting
   */
  private calculateSimilarity(
    v1: number[],
    v2: number[],
    queryTerms: string[],
    chunkText: string
  ): number {
    let dot = 0;
    for (let i = 0; i < Math.min(v1.length, v2.length); i++) {
      dot += (v1[i] ?? 0) * (v2[i] ?? 0);
    }

    const lowerChunk = chunkText.toLowerCase();
    let keywordHits = 0;
    for (const term of queryTerms) {
      if (lowerChunk.includes(term)) {
        keywordHits += 1;
      }
    }

    const keywordBoost = queryTerms.length > 0 ? (keywordHits / queryTerms.length) * 0.5 : 0;
    return Math.min(Number((dot * 0.5 + keywordBoost).toFixed(4)), 1.0);
  }
}
