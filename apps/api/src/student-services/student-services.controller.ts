import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode } from '@mafed/shared';
import { DigitalStudentCardService } from './digital-student-card.service.js';
import {
  StudentServicesService,
  type CreateLostFoundDto,
  type DocumentRequestTransitionDto,
  type RequestOfficialDocumentDto,
} from './student-services.service.js';

/**
 * Enterprise Digital Student Services Controller (MOD-14, FR-023, UC-46)
 * Source Authority: ARCHITECTURE.md, FR-023, TC-064, TC-065, TBD-19
 */
@Controller('student-services')
@UseGuards(SmisAuthzGuard)
export class StudentServicesController {
  constructor(
    private readonly idCardService: DigitalStudentCardService,
    private readonly servicesService: StudentServicesService,
  ) {}

  // ==========================================
  // DIGITAL ID CARDS (FR-023, TC-064, TC-065)
  // ==========================================

  @Get('id-cards')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_03,
  )
  async listDigitalCards(
    @Query('q') q?: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('registrationStatus') registrationStatus?: string,
    @Query('cardStatus') cardStatus?: string,
  ) {
    return await this.idCardService.listCardsForRegistrar({
      q,
      academicYearId,
      gradeId,
      sectionId,
      registrationStatus,
      cardStatus,
    });
  }

  @Post('id-cards/issue')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_03,
  )
  async issueDigitalCard(
    @Body('studentEnrollmentId', ParseUUIDPipe) studentEnrollmentId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.idCardService.issueDigitalCard(
      studentEnrollmentId,
      session.userId,
    );
  }

  @Post('id-cards/reissue')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_03,
  )
  async reissueDigitalCard(
    @Body('studentEnrollmentId', ParseUUIDPipe) studentEnrollmentId: string,
    @Body('reason') reason: string | undefined,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.idCardService.reissueDigitalCard(
      studentEnrollmentId,
      reason,
      session.userId,
    );
  }

  @Get('id-cards/verify/:cardSerial')
  @PublicRoute()
  async verifyDigitalCard(
    @Param('cardSerial') cardSerial: string,
    @Query('tokenHashPrefix') tokenHashPrefix?: string,
  ) {
    return await this.idCardService.verifyDigitalCard(cardSerial, tokenHashPrefix);
  }

  @Post('id-cards/:cardSerial/revoke')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_01)
  async revokeDigitalCard(
    @Param('cardSerial') cardSerial: string,
    @Body('reason') reason: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.idCardService.revokeCard(cardSerial, reason, session.userId);
  }

  // ==========================================
  // DOCUMENT REQUESTS (MOD-14)
  // ==========================================

  @Post('documents/request')
  @RequireActor(
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_04,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
  )
  async requestDocument(
    @Body() dto: RequestOfficialDocumentDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.servicesService.requestDocument(dto, session);
  }

  /**
   * Registry staff (ACT-01/02/04) see every request; students, guardians and other callers only their own.
   * Filters: status (Submitted|Processing|Issued|Rejected|Open|All), docType, category (academic|inquiry),
   * q (student name or code), studentId, page, pageSize (max 100).
   */
  @Get('documents')
  async listDocuments(
    @CurrentSession() session: SmisSession,
    @Query('status') status?: string,
    @Query('docType') docType?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
    @Query('studentId') studentId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return await this.servicesService.listDocumentRequests(session, {
      status,
      docType,
      category,
      q,
      studentId,
      page,
      pageSize,
    });
  }

  @Get('documents/:id')
  async getDocumentRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.servicesService.getDocumentRequest(id, session);
  }

  @Get('documents/:id/file')
  async getIssuedDocumentLink(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.servicesService.getIssuedDocumentLink(id, session);
  }

  /** Registrar decision: Processing, Issued (optional issuedFileId) or Rejected (note = mandatory reason). */
  @Post('documents/:id/status')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async transitionDocumentRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DocumentRequestTransitionDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.servicesService.transitionDocumentRequest(id, body, session);
  }

  // ==========================================
  // LOST & FOUND REGISTRY (MOD-14)
  // ==========================================

  @Post('lost-found')
  async logLostFoundItem(
    @Body() dto: CreateLostFoundDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.servicesService.logLostFoundItem(dto, session.userId);
  }

  @Get('lost-found')
  @PublicRoute()
  async listLostFoundItems(@Query('status') status?: string) {
    return await this.servicesService.listLostFoundItems(status);
  }

  @Post('lost-found/:id/claim')
  async claimLostFoundItem(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.servicesService.claimLostFoundItem(id, session.userId);
  }

  // ==========================================
  // TRANSPORT & LIBRARY (MOD-14)
  // ==========================================

  @Get('transport/routes')
  @PublicRoute()
  async listTransportRoutes() {
    return await this.servicesService.listTransportRoutes();
  }

  @Get('library/resources')
  @PublicRoute()
  async searchLibraryResources(@Query('q') query?: string) {
    return await this.servicesService.searchLibraryResources(query);
  }
}
