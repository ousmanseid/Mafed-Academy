import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { SmisError, ErrorCode } from '@mafed/shared';

export interface CreateKnowledgeDocumentDto {
  title: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  contentText: string;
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
}

@Injectable()
export class KnowledgeDocumentService {
  private readonly logger = new Logger(KnowledgeDocumentService.name);

  // In-memory fallback repository for environments without direct DB connection
  private readonly documents = new Map<string, KnowledgeDocumentRecord>();

  constructor(private readonly prisma: PrismaService) {}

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

    try {
      const created = await this.prisma.aiKnowledgeDocument.create({
        data: {
          title: dto.title,
          sourceOffice: dto.sourceOffice,
          audienceScope: dto.audienceScope,
          versionNo: 1,
          approvalStatus: 'Draft',
        },
      });

      const record: KnowledgeDocumentRecord = {
        id: created.id,
        title: created.title,
        sourceOffice: created.sourceOffice,
        audienceScope: created.audienceScope,
        versionNo: created.versionNo,
        approvalStatus: created.approvalStatus as any,
        approvedByUserId: created.approvedByUserId,
        createdAt: created.createdAt,
        rawContent: dto.contentText,
      };

      this.documents.set(record.id, record);
      this.logger.log(`Knowledge document draft created: ${record.id} (${record.title})`);
      return record;
    } catch (err) {
      // In-memory fallback
      const id = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const record: KnowledgeDocumentRecord = {
        id,
        title: dto.title,
        sourceOffice: dto.sourceOffice,
        audienceScope: dto.audienceScope,
        versionNo: 1,
        approvalStatus: 'Draft',
        approvedByUserId: null,
        createdAt: new Date(),
        rawContent: dto.contentText,
      };
      this.documents.set(id, record);
      this.logger.log(`Knowledge document draft stored in-memory: ${id}`);
      return record;
    }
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

    try {
      const updated = await this.prisma.aiKnowledgeDocument.update({
        where: { id: documentId },
        data: {
          approvalStatus: 'Approved',
          approvedByUserId,
        },
      });

      const record: KnowledgeDocumentRecord = {
        id: updated.id,
        title: updated.title,
        sourceOffice: updated.sourceOffice,
        audienceScope: updated.audienceScope,
        versionNo: updated.versionNo,
        approvalStatus: 'Approved',
        approvedByUserId: updated.approvedByUserId,
        createdAt: updated.createdAt,
        rawContent: doc.rawContent,
      };

      this.documents.set(documentId, record);
      this.logger.log(`Knowledge document approved: ${documentId} by ${approvedByUserId}`);
      return record;
    } catch {
      doc.approvalStatus = 'Approved';
      doc.approvedByUserId = approvedByUserId;
      this.documents.set(documentId, doc);
      this.logger.log(`Knowledge document approved in-memory: ${documentId}`);
      return doc;
    }
  }

  /**
   * Retire an outdated knowledge document so it is excluded from RAG (SC-26)
   */
  async retireDocument(documentId: string): Promise<KnowledgeDocumentRecord> {
    const doc = await this.getDocumentById(documentId);
    if (!doc) {
      throw new NotFoundException(`Knowledge document not found: ${documentId}`);
    }

    try {
      const updated = await this.prisma.aiKnowledgeDocument.update({
        where: { id: documentId },
        data: { approvalStatus: 'Retired' },
      });

      const record: KnowledgeDocumentRecord = {
        ...doc,
        approvalStatus: 'Retired',
      };
      this.documents.set(documentId, record);
      this.logger.log(`Knowledge document retired: ${documentId}`);
      return record;
    } catch {
      doc.approvalStatus = 'Retired';
      this.documents.set(documentId, doc);
      return doc;
    }
  }

  /**
   * Retrieve document by ID
   */
  async getDocumentById(documentId: string): Promise<KnowledgeDocumentRecord | null> {
    const cached = this.documents.get(documentId);
    if (cached) return cached;

    try {
      const found = await this.prisma.aiKnowledgeDocument.findUnique({
        where: { id: documentId },
      });
      if (!found) return null;

      const record: KnowledgeDocumentRecord = {
        id: found.id,
        title: found.title,
        sourceOffice: found.sourceOffice,
        audienceScope: found.audienceScope,
        versionNo: found.versionNo,
        approvalStatus: found.approvalStatus as any,
        approvedByUserId: found.approvedByUserId,
        createdAt: found.createdAt,
      };
      this.documents.set(record.id, record);
      return record;
    } catch {
      return null;
    }
  }

  /**
   * List approved documents eligible for RAG retrieval matching audience scope
   */
  async listApprovedDocuments(audienceScope?: string): Promise<KnowledgeDocumentRecord[]> {
    try {
      const where: any = { approvalStatus: 'Approved' };
      if (audienceScope && audienceScope !== 'All') {
        where.audienceScope = { in: [audienceScope, 'All', 'Public'] };
      }

      const list = await this.prisma.aiKnowledgeDocument.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });

      return list.map((item) => ({
        id: item.id,
        title: item.title,
        sourceOffice: item.sourceOffice,
        audienceScope: item.audienceScope,
        versionNo: item.versionNo,
        approvalStatus: 'Approved',
        approvedByUserId: item.approvedByUserId,
        createdAt: item.createdAt,
      }));
    } catch {
      return Array.from(this.documents.values()).filter((d) => {
        if (d.approvalStatus !== 'Approved') return false;
        if (!audienceScope || audienceScope === 'All') return true;
        return d.audienceScope === audienceScope || d.audienceScope === 'All' || d.audienceScope === 'Public';
      });
    }
  }
}
