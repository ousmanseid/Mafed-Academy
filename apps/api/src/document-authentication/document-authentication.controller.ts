import { Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { DocumentAuthenticationService } from './document-authentication.service.js';

@Controller('admissions/applications')
@UseGuards(SmisAuthzGuard)
export class DocumentAuthenticationController {
  constructor(private readonly checks: DocumentAuthenticationService) {}

  /** Runs the automatic checks of one document again; the result arrives with the DOCUMENT_CHECKED event. */
  @Post(':id/documents/:documentId/check')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async checkAgain(
    @Param('id', ParseUUIDPipe) applicationId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentSession() session: SmisSession,
  ) {
    await this.checks.checkAgain(applicationId, documentId, session.userId);
    return { success: true, data: { status: 'Processing' } };
  }
}
