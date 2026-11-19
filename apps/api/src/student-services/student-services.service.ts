import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';

export interface CreateLostFoundDto {
  itemTitle: string;
  foundLocation: string;
}

export interface RequestOfficialDocumentDto {
  studentId: string;
  docType: 'Transcript' | 'EnrollmentCertificate' | 'Recommendation';
}

/**
 * Enterprise Digital Student Services Auxiliary Service (MOD-14, FR-023)
 * Source Authority: ARCHITECTURE.md, FR-023, TBD-19
 *
 * Manages official document requests, lost & found registry, transport routes, and library resources.
 */
@Injectable()
export class StudentServicesService {
  private readonly logger = new Logger(StudentServicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Request an official school document (Transcript, Certificate)
   */
  async requestDocument(dto: RequestOfficialDocumentDto, requestedByUserId: string) {
    if (!['Transcript', 'EnrollmentCertificate', 'Recommendation'].includes(dto.docType)) {
      throw Errors.validation(`Invalid document type '${dto.docType}'.`);
    }

    const student = await this.prisma.student.findUnique({
      where: { id: dto.studentId },
    });

    if (!student) {
      throw Errors.notFound(`Student ${dto.studentId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const docRequest = await tx.documentRequest.create({
        data: {
          studentId: dto.studentId,
          requestedByUserId,
          docType: dto.docType,
          status: 'Submitted',
        },
      });

      await this.audit.log(
        {
          actorUserId: requestedByUserId,
          action: 'DOCUMENT_REQUESTED',
          entityType: 'DocumentRequest',
          entityId: docRequest.id,
          details: {
            studentId: dto.studentId,
            docType: dto.docType,
          },
        },
        tx,
      );

      return docRequest;
    });
  }

  /**
   * List document requests for student or requester
   */
  async listDocumentRequests(studentId?: string, requestedByUserId?: string) {
    return await this.prisma.documentRequest.findMany({
      where: {
        studentId,
        requestedByUserId,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Log a found item in the institutional lost-and-found registry
   */
  async logLostFoundItem(dto: CreateLostFoundDto, loggedByUserId: string) {
    if (!dto.itemTitle || dto.itemTitle.trim().length < 3) {
      throw Errors.validation('Item title must be at least 3 characters.');
    }

    if (!dto.foundLocation || dto.foundLocation.trim().length === 0) {
      throw Errors.validation('Found location is required.');
    }

    return await this.prisma.lostFoundItem.create({
      data: {
        itemTitle: dto.itemTitle.trim(),
        foundLocation: dto.foundLocation.trim(),
        status: 'Logged',
        loggedByUserId,
      },
    });
  }

  /**
   * Claim a lost-and-found item
   */
  async claimLostFoundItem(itemId: string, claimantUserId: string) {
    const item = await this.prisma.lostFoundItem.findUnique({
      where: { id: itemId },
    });

    if (!item) {
      throw Errors.notFound(`Lost & found item ${itemId} not found.`);
    }

    return await this.prisma.lostFoundItem.update({
      where: { id: itemId },
      data: { status: 'Claimed' },
    });
  }

  /**
   * List active lost-and-found items
   */
  async listLostFoundItems(status = 'Logged') {
    return await this.prisma.lostFoundItem.findMany({
      where: { status },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * List transport routes
   */
  async listTransportRoutes() {
    return await this.prisma.transportInformation.findMany();
  }

  /**
   * Search library catalog resources
   */
  async searchLibraryResources(query?: string) {
    return await this.prisma.libraryResource.findMany({
      where: query
        ? {
            OR: [
              { title: { contains: query, mode: 'insensitive' } },
              { author: { contains: query, mode: 'insensitive' } },
            ],
            isActive: true,
          }
        : { isActive: true },
    });
  }
}
