import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { PublicRoute } from '../auth/decorators/auth.decorators.js';
import { PublicRecruitmentService } from './public-recruitment.service.js';

@Controller('public/vacancies')
@PublicRoute()
export class PublicVacancyController {
  constructor(private readonly recruitment: PublicRecruitmentService) {}

  @Get()
  async listPublicVacancies() {
    return await this.recruitment.listPublicVacancies();
  }

  @Get('track')
  async trackApplication(@Query('token') token?: string) {
    return await this.recruitment.trackPublicApplication(token || '');
  }

  @Post('track/lookup')
  async lookupApplication(@Body() body: { email: string; applicationCode: string }) {
    return await this.recruitment.lookupPublicApplication(body);
  }

  @Post('track/request-link')
  async requestTrackingLink(@Body() body: { email: string; applicationCode: string }) {
    return await this.recruitment.requestPublicTrackingLink(body);
  }

  @Post('track/offer-response')
  async respondToOffer(
    @Body()
    body: {
      token?: string;
      email?: string;
      applicationCode?: string;
      decision: 'Accept' | 'Decline';
      note?: string;
    },
  ) {
    return await this.recruitment.respondToPublicOffer(body);
  }

  /** Candidate's own employment contract, resolved only from the secret link token. */
  @Get('contract')
  async getContract(@Query('token') token?: string) {
    return await this.recruitment.getContractByToken(token || '');
  }

  @Post('contract/respond')
  async respondToContract(
    @Body() body: { token?: string; decision: 'Accept' | 'Decline' | 'Reject'; note?: string },
  ) {
    return await this.recruitment.respondToContract({
      token: body?.token || '',
      decision: body?.decision,
      note: body?.note,
    });
  }

  @Get(':id')
  async getPublicVacancy(@Param('id', ParseUUIDPipe) id: string) {
    return await this.recruitment.getPublicVacancy(id);
  }

  @Post(':id/apply')
  async submitApplication(@Param('id', ParseUUIDPipe) id: string, @Body() body: any) {
    return await this.recruitment.submitPublicApplication(id, body);
  }
}
