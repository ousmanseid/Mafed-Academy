import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface CreateKnowledgeDocumentDto {
  title: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  contentText?: string;
  rawContent?: string;
  createdByUserId?: string;
}

export interface KnowledgeDocumentRecord {
  id: string;
  title: string;
  sourceOffice: string;
  audienceScope: string;
  versionNo: number;
  approvalStatus: 'Draft' | 'Approved' | 'Retired';
  approvedByUserId?: string | null;
  createdAt: Date;
  rawContent?: string;
  chunkCount?: number;
}

@Injectable()
export class KnowledgeDocumentService {
  private readonly logger = new Logger(KnowledgeDocumentService.name);

  // Used only in isolated unit tests that construct a minimal mockPrisma without aiKnowledgeDocument
  private readonly documents = new Map<string, KnowledgeDocumentRecord>();

  constructor(private readonly prisma: PrismaService) {}

  private hasDbModel(): boolean {
    return Boolean((this.prisma as any)?.aiKnowledgeDocument?.create);
  }

  private mapRecord(item: any, fallbackContent?: string): KnowledgeDocumentRecord {
    return {
      id: item.id,
      title: item.title,
      sourceOffice: item.sourceOffice,
      audienceScope: item.audienceScope,
      versionNo: item.versionNo,
      approvalStatus: item.approvalStatus as 'Draft' | 'Approved' | 'Retired',
      approvedByUserId: item.approvedByUserId,
      createdAt: item.createdAt,
      rawContent: item.rawContent ?? fallbackContent,
      chunkCount: typeof item._count?.knowledgeChunks === 'number' ? item._count.knowledgeChunks : item.chunkCount,
    };
  }

  async updateDocument(
    documentId: string,
    dto: Partial<Pick<CreateKnowledgeDocumentDto, 'title' | 'sourceOffice' | 'audienceScope' | 'contentText' | 'rawContent'>>,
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
    const nextVersion = existing.versionNo + 1;

    if (!this.hasDbModel()) {
      const updatedMem: KnowledgeDocumentRecord = {
        ...existing,
        title: nextTitle,
        sourceOffice: nextOffice,
        audienceScope: nextScope,
        rawContent: nextContent,
        versionNo: nextVersion,
      };
      this.documents.set(documentId, updatedMem);
      return updatedMem;
    }

    const updated = await this.prisma.aiKnowledgeDocument.update({
      where: { id: documentId },
      data: {
        title: nextTitle,
        sourceOffice: nextOffice,
        audienceScope: nextScope,
        rawContent: nextContent,
        versionNo: nextVersion,
      },
      include: { _count: { select: { knowledgeChunks: true } } },
    });

    const record = this.mapRecord(updated, nextContent);
    this.documents.set(documentId, record);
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

    if (!this.hasDbModel()) {
      const id = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const record: KnowledgeDocumentRecord = {
        id,
        title,
        sourceOffice: dto.sourceOffice,
        audienceScope: dto.audienceScope,
        versionNo: 1,
        approvalStatus: 'Draft',
        approvedByUserId: null,
        createdAt: new Date(),
        rawContent,
      };
      this.documents.set(id, record);
      this.logger.log(`Knowledge document draft stored in test memory: ${id}`);
      return record;
    }

    const created = await this.prisma.aiKnowledgeDocument.create({
      data: {
        title,
        sourceOffice: dto.sourceOffice,
        audienceScope: dto.audienceScope,
        rawContent,
        versionNo: 1,
        approvalStatus: 'Draft',
      },
    });

    const record = this.mapRecord(created, rawContent);
    this.documents.set(record.id, record);
    this.logger.log(`Knowledge document draft created: ${record.id} (${record.title})`);
    return record;
  }

  /**
   * Approve a knowledge document for RAG ingestion (SC-26)
   * Only approved documents can be chunked and indexed.
   */
  async approveDocument(documentId: string, approvedByUserId: string): Promise<KnowledgeDocumentRecord> {
    const doc = await this.getDocumentById(documentId);
    if (!doc) {
      throw new NotFoundException(`Knowledge document not found: ${documentId}`);
    }

    if (doc.approvalStatus === 'Approved') {
      return doc;
    }

    if (!this.hasDbModel()) {
      doc.approvalStatus = 'Approved';
      doc.approvedByUserId = approvedByUserId;
      this.documents.set(documentId, doc);
      this.logger.log(`Knowledge document approved in test memory: ${documentId}`);
      return doc;
    }

    const updated = await this.prisma.aiKnowledgeDocument.update({
      where: { id: documentId },
      data: {
        approvalStatus: 'Approved',
        approvedByUserId,
      },
    });

    const record = this.mapRecord(updated, doc.rawContent);
    this.documents.set(documentId, record);
    this.logger.log(`Knowledge document approved: ${documentId} by ${approvedByUserId}`);
    return record;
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
      this.documents.set(documentId, doc);
      return doc;
    }

    const updated = await this.prisma.aiKnowledgeDocument.update({
      where: { id: documentId },
      data: { approvalStatus: 'Retired' },
    });

    const record = this.mapRecord(updated, doc.rawContent);
    this.documents.set(documentId, record);
    this.logger.log(`Knowledge document retired: ${documentId}`);
    return record;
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
    });
    if (!found) return null;

    const cached = this.documents.get(documentId);
    const record = this.mapRecord(found, cached?.rawContent);
    this.documents.set(record.id, record);
    return record;
  }

  /**
   * List approved documents matching authorized audience scopes (SC-25 / SC-26)
   */
  async listApprovedDocuments(allowedScopes?: string[]): Promise<KnowledgeDocumentRecord[]> {
    const normalizedScopes =
      allowedScopes && allowedScopes.length > 0
        ? Array.from(new Set([...allowedScopes, 'Public', 'All']))
        : ['Public', 'All'];

    if (!this.hasDbModel()) {
      return Array.from(this.documents.values()).filter(
        (d) => d.approvalStatus === 'Approved' && normalizedScopes.includes(d.audienceScope),
      );
    }

    const list = await this.prisma.aiKnowledgeDocument.findMany({
      where: {
        approvalStatus: 'Approved',
        audienceScope: { in: normalizedScopes },
      },
      orderBy: { createdAt: 'desc' },
    });

    return list.map((item) => this.mapRecord(item));
  }

  /**
   * List all documents across Draft, Approved, and Retired for Director / SuperAdmin governance
   */
  async listAllDocuments(): Promise<KnowledgeDocumentRecord[]> {
    if (!this.hasDbModel()) {
      return Array.from(this.documents.values());
    }

    const list = await this.prisma.aiKnowledgeDocument.findMany({
      include: { _count: { select: { knowledgeChunks: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return list.map((item) => this.mapRecord(item));
  }
}
