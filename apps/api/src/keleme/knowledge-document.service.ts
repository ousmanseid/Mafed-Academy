import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import { KelemeCacheService } from './keleme-cache.service.js';
import { PdfExtractorService } from './pdf-extractor.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import {
  MAFED_BASELINE_KNOWLEDGE_UNITS,
  partitionSectionsIntoKnowledgeUnits,
  type MafedKnowledgeCollection,
} from './mafed-knowledge-pack.js';

export interface CreateKnowledgeDocumentDto {
  title: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  contentText?: string;
  rawContent?: string;
  module?: string;
  collectionName?: string;
  roleVisibility?: string[];
  effectiveFrom?: string | Date | null;
  effectiveTo?: string | Date | null;
  sourceUri?: string;
  sourceHash?: string;
  language?: string;
  conflictFlag?: boolean;
  unresolvedDecisionId?: string | null;
  supersedesDocumentId?: string | null;
  createdByUserId?: string;
}

export interface KnowledgeDocumentRecord {
  id: string;
  title: string;
  sourceOffice: string;
  audienceScope: string;
  module: string;
  collectionName: string;
  roleVisibility?: string[];
  versionNo: number;
  approvalStatus: 'Draft' | 'Approved' | 'Superseded' | 'Retired';
  approvedByUserId?: string | null;
  approvedAt?: Date | null;
  effectiveFrom?: Date | null;
  effectiveTo?: Date | null;
  supersededById?: string | null;
  sourceUri?: string | null;
  sourceHash?: string | null;
  language: string;
  conflictFlag: boolean;
  unresolvedDecisionId?: string | null;
  createdAt: Date;
  updatedAt?: Date;
  rawContent?: string;
  chunkCount?: number;
}

export interface IngestPdfOptions {
  title?: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope?: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  module?: string;
  collectionName?: MafedKnowledgeCollection;
  sourceUri?: string;
  effectiveFrom?: string | Date | null;
  effectiveTo?: string | Date | null;
  autoApprove?: boolean;
  partitionBySection?: boolean;
  supersedeMatchingTitles?: boolean;
  actorUserId?: string;
}

@Injectable()
export class KnowledgeDocumentService {
  private readonly logger = new Logger(KnowledgeDocumentService.name);
  private readonly documents = new Map<string, KnowledgeDocumentRecord>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: KelemeCacheService,
    @Optional() private readonly pdfExtractor?: PdfExtractorService,
    @Optional() private readonly chunker?: KnowledgeChunkerService,
  ) {}

  private hasDbModel(): boolean {
    return Boolean((this.prisma as any)?.aiKnowledgeDocument?.create);
  }

  private parseOptionalDate(input?: string | Date | null): Date | null {
    if (!input) return null;
    const d = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException(`Invalid date value: ${input}`);
    }
    return d;
  }

  private mapRecord(item: any, fallbackContent?: string): KnowledgeDocumentRecord {
    const roleVis = Array.isArray(item.roleVisibilityJson)
      ? item.roleVisibilityJson.map(String)
      : undefined;
    return {
      id: item.id,
      title: item.title,
      sourceOffice: item.sourceOffice,
      audienceScope: item.audienceScope,
      module: item.module || 'general',
      collectionName: item.collectionName || 'mafed_core_overview',
      roleVisibility: roleVis,
      versionNo: item.versionNo ?? 1,
      approvalStatus: (item.approvalStatus || 'Draft') as KnowledgeDocumentRecord['approvalStatus'],
      approvedByUserId: item.approvedByUserId ?? null,
      approvedAt: item.approvedAt ?? null,
      effectiveFrom: item.effectiveFrom ?? null,
      effectiveTo: item.effectiveTo ?? null,
      supersededById: item.supersededById ?? null,
      sourceUri: item.sourceUri ?? null,
      sourceHash: item.sourceHash ?? null,
      language: item.language || 'en',
      conflictFlag: Boolean(item.conflictFlag),
      unresolvedDecisionId: item.unresolvedDecisionId ?? null,
      createdAt: item.createdAt ?? new Date(),
      updatedAt: item.updatedAt ?? item.createdAt ?? new Date(),
      rawContent: item.rawContent ?? fallbackContent,
      chunkCount: typeof item._count?.knowledgeChunks === 'number' ? item._count.knowledgeChunks : item.chunkCount,
    };
  }

  async updateDocument(
    documentId: string,
    dto: Partial<CreateKnowledgeDocumentDto>,
  ): Promise<KnowledgeDocumentRecord> {
    const existing = await this.getDocumentById(documentId);
    if (!existing) {
      throw new NotFoundException(`Knowledge document not found: ${documentId}`);
    }

    const validOffices = ['Registrar', 'Finance', 'Academics', 'Director'];
    if (dto.sourceOffice && !validOffices.includes(dto.sourceOffice)) {
      throw new BadRequestException(`Invalid source office: ${dto.sourceOffice}`);
    }
    const validScopes = ['Public', 'Student', 'Parent', 'Staff', 'All'];
    if (dto.audienceScope && !validScopes.includes(dto.audienceScope)) {
      throw new BadRequestException(`Invalid audience scope: ${dto.audienceScope}`);
    }

    const nextTitle = dto.title !== undefined ? dto.title.trim() : existing.title;
    const nextContent =
      dto.contentText !== undefined || dto.rawContent !== undefined
        ? (dto.contentText ?? dto.rawContent ?? '').trim()
        : existing.rawContent ?? '';
    if (!nextTitle || !nextContent) {
      throw new BadRequestException('Document title and contentText are required.');
    }

    const nextOffice = dto.sourceOffice ?? existing.sourceOffice;
    const nextScope = dto.audienceScope ?? existing.audienceScope;
    const nextModule = dto.module !== undefined ? dto.module.trim() || 'general' : existing.module;
    const nextCollection = dto.collectionName !== undefined ? dto.collectionName.trim() || 'mafed_core_overview' : existing.collectionName;
    const nextEffectiveFrom = dto.effectiveFrom !== undefined ? this.parseOptionalDate(dto.effectiveFrom) : existing.effectiveFrom ?? null;
    const nextEffectiveTo = dto.effectiveTo !== undefined ? this.parseOptionalDate(dto.effectiveTo) : existing.effectiveTo ?? null;
    const nextHash = createHash('sha256').update(nextContent).digest('hex');
    const nextVersion = existing.versionNo + 1;

    if (!this.hasDbModel()) {
      const updatedMem: KnowledgeDocumentRecord = {
        ...existing,
        title: nextTitle,
        sourceOffice: nextOffice,
        audienceScope: nextScope,
        module: nextModule,
        collectionName: nextCollection,
        roleVisibility: dto.roleVisibility ?? existing.roleVisibility,
        effectiveFrom: nextEffectiveFrom,
        effectiveTo: nextEffectiveTo,
        sourceHash: nextHash,
        conflictFlag: dto.conflictFlag ?? existing.conflictFlag,
        unresolvedDecisionId: dto.unresolvedDecisionId !== undefined ? dto.unresolvedDecisionId : existing.unresolvedDecisionId,
        rawContent: nextContent,
        versionNo: nextVersion,
        updatedAt: new Date(),
      };
      this.documents.set(documentId, updatedMem);
      await this.cache?.invalidatePrefix('rag:');
      return updatedMem;
    }

    const updated = await this.prisma.aiKnowledgeDocument.update({
      where: { id: documentId },
      data: {
        title: nextTitle,
        sourceOffice: nextOffice,
        audienceScope: nextScope,
        module: nextModule,
        collectionName: nextCollection,
        roleVisibilityJson: (dto.roleVisibility ?? existing.roleVisibility ?? null) as any,
        effectiveFrom: nextEffectiveFrom,
        effectiveTo: nextEffectiveTo,
        sourceHash: nextHash,
        conflictFlag: dto.conflictFlag ?? existing.conflictFlag,
        unresolvedDecisionId: dto.unresolvedDecisionId !== undefined ? dto.unresolvedDecisionId : existing.unresolvedDecisionId,
        rawContent: nextContent,
        versionNo: nextVersion,
      },
      include: { _count: { select: { knowledgeChunks: true } } },
    });

    const record = this.mapRecord(updated, nextContent);
    this.documents.set(documentId, record);
    await this.cache?.invalidatePrefix('rag:');
    return record;
  }

  /**
   * Create a new draft knowledge document (SC-26, INT-12)
   */
  async createDocument(dto: CreateKnowledgeDocumentDto): Promise<KnowledgeDocumentRecord> {
    const validOffices = ['Registrar', 'Finance', 'Academics', 'Director'];
    if (!validOffices.includes(dto.sourceOffice)) {
      throw new BadRequestException(`Invalid source office: ${dto.sourceOffice}`);
    }

    const validScopes = ['Public', 'Student', 'Parent', 'Staff', 'All'];
    if (!validScopes.includes(dto.audienceScope)) {
      throw new BadRequestException(`Invalid audience scope: ${dto.audienceScope}`);
    }

    const title = (dto.title || '').trim();
    const rawContent = (dto.contentText ?? dto.rawContent ?? '').trim();
    if (!title) {
      throw new BadRequestException('Document title is required.');
    }
    if (!rawContent) {
      throw new BadRequestException('Document contentText is required.');
    }

    const module = (dto.module || 'general').trim();
    const collectionName = (dto.collectionName || 'mafed_core_overview').trim();
    const effectiveFrom = this.parseOptionalDate(dto.effectiveFrom);
    const effectiveTo = this.parseOptionalDate(dto.effectiveTo);
    const sourceHash = dto.sourceHash || createHash('sha256').update(rawContent).digest('hex');

    if (!this.hasDbModel()) {
      const id = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const record: KnowledgeDocumentRecord = {
        id,
        title,
        sourceOffice: dto.sourceOffice,
        audienceScope: dto.audienceScope,
        module,
        collectionName,
        roleVisibility: dto.roleVisibility,
        versionNo: 1,
        approvalStatus: 'Draft',
        approvedByUserId: null,
        approvedAt: null,
        effectiveFrom,
        effectiveTo,
        sourceUri: dto.sourceUri ?? null,
        sourceHash,
        language: dto.language || 'en',
        conflictFlag: Boolean(dto.conflictFlag),
        unresolvedDecisionId: dto.unresolvedDecisionId ?? null,
        createdAt: new Date(),
        rawContent,
      };
      this.documents.set(id, record);
      this.logger.log(`Knowledge document draft stored in test memory: ${id}`);
      return record;
    }

    let created: any;
    try {
      created = await this.prisma.aiKnowledgeDocument.create({
        data: {
          title,
          sourceOffice: dto.sourceOffice,
          audienceScope: dto.audienceScope,
          module,
          collectionName,
          roleVisibilityJson: (dto.roleVisibility && dto.roleVisibility.length > 0 ? dto.roleVisibility : undefined) as any,
          rawContent,
          versionNo: 1,
          approvalStatus: 'Draft',
          effectiveFrom,
          effectiveTo,
          sourceUri: dto.sourceUri ?? null,
          sourceHash,
          language: dto.language || 'en',
          conflictFlag: Boolean(dto.conflictFlag),
          unresolvedDecisionId: dto.unresolvedDecisionId ?? null,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2022' || /column|does not exist/i.test(String(err?.message || ''))) {
        created = await this.prisma.aiKnowledgeDocument.create({
          data: {
            title,
            sourceOffice: dto.sourceOffice,
            audienceScope: dto.audienceScope,
            rawContent,
            versionNo: 1,
            approvalStatus: 'Draft',
          },
        });
      } else {
        throw err;
      }
    }

    const record = this.mapRecord(created, rawContent);
    this.documents.set(record.id, record);
    this.logger.log(`Knowledge document draft created: ${record.id} (${record.title})`);
    return record;
  }

  /**
   * Approve a knowledge document for RAG ingestion (SC-26).
   * Optionally supersedes an explicit older document ID or prior approved version of the same title/collection.
   */
  async approveDocument(
    documentId: string,
    approvedByUserId: string,
    options: { supersedesDocumentId?: string; supersedeSameTitle?: boolean } = {},
  ): Promise<KnowledgeDocumentRecord> {
    const doc = await this.getDocumentById(documentId);
    if (!doc) {
      throw new NotFoundException(`Knowledge document not found: ${documentId}`);
    }

    const now = new Date();
    const approverUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(approvedByUserId)
      ? approvedByUserId
      : null;

    if (doc.approvalStatus === 'Approved') {
      return doc;
    }

    if (!this.hasDbModel()) {
      if (options.supersedesDocumentId) {
        await this.supersedeDocument(options.supersedesDocumentId, documentId);
      } else if (options.supersedeSameTitle) {
        for (const candidate of this.documents.values()) {
          if (candidate.id !== documentId && candidate.title === doc.title && candidate.approvalStatus === 'Approved') {
            await this.supersedeDocument(candidate.id, documentId);
          }
        }
      }
      doc.approvalStatus = 'Approved';
      doc.approvedByUserId = approvedByUserId;
      doc.approvedAt = now;
      if (!doc.effectiveFrom) doc.effectiveFrom = now;
      this.documents.set(documentId, doc);
      await this.cache?.invalidatePrefix('rag:');
      this.logger.log(`Knowledge document approved in test memory: ${documentId}`);
      return doc;
    }

    if (options.supersedesDocumentId) {
      await this.supersedeDocument(options.supersedesDocumentId, documentId);
    } else if (options.supersedeSameTitle) {
      const priorApproved = await this.prisma.aiKnowledgeDocument.findMany({
        where: {
          id: { not: documentId },
          title: doc.title,
          approvalStatus: 'Approved',
        },
        select: { id: true },
        take: 25,
      });
      for (const prior of priorApproved) {
        await this.supersedeDocument(prior.id, documentId);
      }
    }

    const updated = await this.prisma.aiKnowledgeDocument.update({
      where: { id: documentId },
      data: {
        approvalStatus: 'Approved',
        approvedByUserId: approverUuid ?? approvedByUserId,
        approvedAt: now,
        effectiveFrom: doc.effectiveFrom ?? now,
      },
    });

    const record = this.mapRecord(updated, doc.rawContent);
    this.documents.set(documentId, record);
    await this.cache?.invalidatePrefix('rag:');
    this.logger.log(`Knowledge document approved: ${documentId} by ${approvedByUserId}`);
    return record;
  }

  /**
   * Mark an older policy document as Superseded by a newer approved policy and delete stale chunks.
   */
  async supersedeDocument(oldDocumentId: string, newDocumentId: string): Promise<void> {
    const existing = await this.getDocumentById(oldDocumentId);
    if (!existing) return;

    if (!this.hasDbModel()) {
      existing.approvalStatus = 'Superseded';
      existing.supersededById = newDocumentId;
      existing.effectiveTo = new Date();
      this.documents.set(oldDocumentId, existing);
      await this.cache?.invalidatePrefix('rag:');
      return;
    }

    await this.prisma.aiKnowledgeDocument.update({
      where: { id: oldDocumentId },
      data: {
        approvalStatus: 'Superseded',
        supersededById: newDocumentId,
        effectiveTo: new Date(),
      },
    });

    if (typeof (this.prisma as any)?.knowledgeChunk?.deleteMany === 'function') {
      await this.prisma.knowledgeChunk.deleteMany({ where: { documentId: oldDocumentId } });
    }
    this.documents.delete(oldDocumentId);
    await this.cache?.invalidatePrefix('rag:');
  }

  /**
   * Retire an outdated knowledge document so it is excluded from RAG (SC-26)
   */
  async retireDocument(documentId: string): Promise<KnowledgeDocumentRecord> {
    const doc = await this.getDocumentById(documentId);
    if (!doc) {
      throw new NotFoundException(`Knowledge document not found: ${documentId}`);
    }

    if (!this.hasDbModel()) {
      doc.approvalStatus = 'Retired';
      doc.effectiveTo = new Date();
      this.documents.set(documentId, doc);
      await this.cache?.invalidatePrefix('rag:');
      return doc;
    }

    const updated = await this.prisma.aiKnowledgeDocument.update({
      where: { id: documentId },
      data: { approvalStatus: 'Retired', effectiveTo: new Date() },
    });

    if (typeof (this.prisma as any)?.knowledgeChunk?.deleteMany === 'function') {
      await this.prisma.knowledgeChunk.deleteMany({ where: { documentId } });
    }

    const record = this.mapRecord(updated, doc.rawContent);
    this.documents.set(documentId, record);
    await this.cache?.invalidatePrefix('rag:');
    this.logger.log(`Knowledge document retired: ${documentId}`);
    return record;
  }

  /**
   * Extract a PDF buffer, partition into collection/section documents (or single document), store in PostgreSQL,
   * and optionally approve + index chunks in one orchestrated call.
   */
  async ingestPdfBuffer(
    pdfBuffer: Buffer,
    options: IngestPdfOptions,
  ): Promise<{
    pageCount: number;
    sourceHash: string;
    warnings: string[];
    documents: KnowledgeDocumentRecord[];
    totalChunksIndexed: number;
  }> {
    const extractor = this.pdfExtractor ?? new PdfExtractorService();
    const extracted = await extractor.extractFromBuffer(pdfBuffer);
    if (!extracted.text.trim()) {
      throw new BadRequestException('PDF contains no extractable text content.');
    }

    const baseTitle = (options.title || 'Mafed Institutional Policy Document').trim();
    const sections = extractor.parseStructuredSections(extracted.text, baseTitle);
    const units =
      options.partitionBySection !== false && sections.length > 1
        ? partitionSectionsIntoKnowledgeUnits(sections, baseTitle, {
            sourceOffice: options.sourceOffice,
            audienceScope: options.audienceScope ?? 'All',
            module: options.module,
            collectionName: options.collectionName,
          })
        : [
            {
              title: baseTitle,
              collectionName: options.collectionName ?? 'mafed_core_overview',
              module: options.module ?? 'general',
              sourceOffice: options.sourceOffice,
              audienceScope: options.audienceScope ?? 'All',
              contentText: extracted.text,
            },
          ];

    const createdDocs: KnowledgeDocumentRecord[] = [];
    let totalChunksIndexed = 0;

    for (const unit of units) {
      const doc = await this.createDocument({
        title: unit.title,
        sourceOffice: unit.sourceOffice,
        audienceScope: options.audienceScope ?? unit.audienceScope,
        module: options.module ?? unit.module,
        collectionName: options.collectionName ?? unit.collectionName,
        roleVisibility: unit.roleVisibility,
        contentText: unit.contentText,
        sourceUri: options.sourceUri || 'uploaded-pdf',
        sourceHash: createHash('sha256').update(`${extracted.sourceHash}:${unit.title}`).digest('hex'),
        effectiveFrom: options.effectiveFrom,
        effectiveTo: options.effectiveTo,
        conflictFlag: unit.conflictFlag,
        unresolvedDecisionId: unit.unresolvedDecisionId,
        createdByUserId: options.actorUserId,
      });

      if (options.autoApprove && options.actorUserId) {
        const approved = await this.approveDocument(doc.id, options.actorUserId, {
          supersedeSameTitle: options.supersedeMatchingTitles !== false,
        });
        if (this.chunker && approved.rawContent) {
          const chunks = await this.chunker.chunkDocument(approved.id, approved.rawContent, approved.audienceScope, 780, 90, {
            module: approved.module,
            collectionName: approved.collectionName,
            roleVisibility: approved.roleVisibility,
          });
          totalChunksIndexed += chunks.length;
        }
        createdDocs.push(approved);
      } else {
        createdDocs.push(doc);
      }
    }

    await this.cache?.invalidatePrefix('rag:');
    return {
      pageCount: extracted.pageCount,
      sourceHash: extracted.sourceHash,
      warnings: extracted.warnings,
      documents: createdDocs,
      totalChunksIndexed,
    };
  }

  /**
   * Sync the canonical Mafed Academy Knowledge Base (either from the supplied PDF file if provided, or the verified baseline pack)
   * into approved, versioned, section-chunked RAG records idempotently.
   */
  async ingestBaselineKnowledgePack(
    actorUserId: string,
    pdfFilePath?: string,
  ): Promise<{ documentsCreated: number; documentsSkipped: number; totalChunksIndexed: number; mode: 'pdf' | 'baseline_pack' }> {
    if (pdfFilePath) {
      const extractor = this.pdfExtractor ?? new PdfExtractorService();
      const extracted = await extractor.extractFromFilePath(pdfFilePath);
      const sections = extractor.parseStructuredSections(extracted.text, 'Mafed Academy Keleme AI RAG Knowledge Base');
      const units = partitionSectionsIntoKnowledgeUnits(sections, 'Mafed Academy Keleme AI RAG Knowledge Base');
      return this.syncUnits(units, actorUserId, `file:${pdfFilePath}`, 'pdf');
    }

    return this.syncUnits(MAFED_BASELINE_KNOWLEDGE_UNITS, actorUserId, 'builtin:mafed-kb-v1.0', 'baseline_pack');
  }

  private async syncUnits(
    units: Array<{
      title: string;
      collectionName: MafedKnowledgeCollection;
      module: string;
      sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
      audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
      roleVisibility?: string[];
      contentText: string;
      conflictFlag?: boolean;
      unresolvedDecisionId?: string;
    }>,
    actorUserId: string,
    sourceUri: string,
    mode: 'pdf' | 'baseline_pack',
  ) {
    const existingDocs = await this.listAllDocuments();
    let documentsCreated = 0;
    let documentsSkipped = 0;
    let totalChunksIndexed = 0;

    for (const unit of units) {
      const contentHash = createHash('sha256').update(unit.contentText).digest('hex');
      const alreadySynced = existingDocs.find(
        (d) =>
          d.approvalStatus === 'Approved' &&
          d.title === unit.title &&
          d.sourceHash === contentHash &&
          (d.chunkCount ?? 1) > 0,
      );
      if (alreadySynced) {
        documentsSkipped += 1;
        continue;
      }

      const draft = await this.createDocument({
        title: unit.title,
        sourceOffice: unit.sourceOffice,
        audienceScope: unit.audienceScope,
        module: unit.module,
        collectionName: unit.collectionName,
        roleVisibility: unit.roleVisibility,
        contentText: unit.contentText,
        sourceUri,
        sourceHash: contentHash,
        effectiveFrom: new Date('2026-12-15T00:00:00Z'),
        conflictFlag: unit.conflictFlag,
        unresolvedDecisionId: unit.unresolvedDecisionId,
        createdByUserId: actorUserId,
      });

      const approved = await this.approveDocument(draft.id, actorUserId, { supersedeSameTitle: true });
      if (this.chunker && approved.rawContent) {
        const chunks = await this.chunker.chunkDocument(approved.id, approved.rawContent, approved.audienceScope, 780, 90, {
          module: approved.module,
          collectionName: approved.collectionName,
          roleVisibility: approved.roleVisibility,
        });
        totalChunksIndexed += chunks.length;
      }
      documentsCreated += 1;
    }

    await this.cache?.invalidatePrefix('rag:');
    return { documentsCreated, documentsSkipped, totalChunksIndexed, mode };
  }

  /**
   * Retrieve document by ID
   */
  async getDocumentById(documentId: string): Promise<KnowledgeDocumentRecord | null> {
    if (!this.hasDbModel()) {
      return this.documents.get(documentId) ?? null;
    }

    const found = await this.prisma.aiKnowledgeDocument.findUnique({
      where: { id: documentId },
      include: { _count: { select: { knowledgeChunks: true } } },
    });
    if (!found) return null;

    const cached = this.documents.get(documentId);
    const record = this.mapRecord(found, cached?.rawContent);
    this.documents.set(record.id, record);
    return record;
  }

  /**
   * List approved documents matching authorized audience scopes & optional caller role visibility (SC-25 / SC-26)
   */
  async listApprovedDocuments(
    allowedScopes?: string[],
    callerRoles?: string[],
    asOfDate = new Date(),
  ): Promise<KnowledgeDocumentRecord[]> {
    const normalizedScopes =
      allowedScopes && allowedScopes.length > 0
        ? Array.from(new Set([...allowedScopes, 'Public', 'All']))
        : ['Public', 'All'];

    if (!this.hasDbModel()) {
      return Array.from(this.documents.values()).filter((d) => {
        if (d.approvalStatus !== 'Approved') return false;
        if (!normalizedScopes.includes(d.audienceScope)) return false;
        if (d.effectiveFrom && d.effectiveFrom > asOfDate) return false;
        if (d.effectiveTo && d.effectiveTo < asOfDate) return false;
        if (d.roleVisibility && d.roleVisibility.length > 0 && callerRoles) {
          return d.roleVisibility.some((r) => callerRoles.includes(r));
        }
        return true;
      });
    }

    let list: any[] = [];
    try {
      list = await this.prisma.aiKnowledgeDocument.findMany({
        where: {
          approvalStatus: 'Approved',
          audienceScope: { in: normalizedScopes },
          AND: [
            { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: asOfDate } }] },
            { OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOfDate } }] },
          ],
        },
        orderBy: [{ versionNo: 'desc' }, { createdAt: 'desc' }],
        take: 500,
      });
    } catch (err: any) {
      if (err?.code === 'P2022' || /column|does not exist/i.test(String(err?.message || ''))) {
        list = await this.prisma.aiKnowledgeDocument.findMany({
          where: {
            approvalStatus: 'Approved',
            audienceScope: { in: normalizedScopes },
          },
          select: {
            id: true,
            title: true,
            sourceOffice: true,
            audienceScope: true,
            rawContent: true,
            versionNo: true,
            approvalStatus: true,
            approvedByUserId: true,
            createdAt: true,
          },
          orderBy: [{ versionNo: 'desc' }, { createdAt: 'desc' }],
          take: 500,
        });
      } else {
        throw err;
      }
    }

    return list
      .map((item) => this.mapRecord(item))
      .filter((doc) => {
        if (!doc.roleVisibility || doc.roleVisibility.length === 0 || !callerRoles) return true;
        return doc.roleVisibility.some((r) => callerRoles.includes(r));
      });
  }

  /**
   * List all documents across Draft, Approved, Superseded, and Retired for Director / SuperAdmin governance
   */
  async listAllDocuments(): Promise<KnowledgeDocumentRecord[]> {
    if (!this.hasDbModel()) {
      return Array.from(this.documents.values());
    }

    let list: any[] = [];
    try {
      list = await this.prisma.aiKnowledgeDocument.findMany({
        include: { _count: { select: { knowledgeChunks: true } } },
        orderBy: [{ createdAt: 'desc' }],
        take: 500,
      });
    } catch (err: any) {
      if (err?.code === 'P2022' || /column|does not exist/i.test(String(err?.message || ''))) {
        list = await this.prisma.aiKnowledgeDocument.findMany({
          select: {
            id: true,
            title: true,
            sourceOffice: true,
            audienceScope: true,
            rawContent: true,
            versionNo: true,
            approvalStatus: true,
            approvedByUserId: true,
            createdAt: true,
            _count: { select: { knowledgeChunks: true } },
          },
          orderBy: [{ createdAt: 'desc' }],
          take: 500,
        });
      } else {
        throw err;
      }
    }

    return list.map((item) => this.mapRecord(item));
  }
}
