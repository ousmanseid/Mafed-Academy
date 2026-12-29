import { Body, Controller, Get, Optional, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Errors } from '@mafed/shared';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { PublicRoute } from '../auth/decorators/auth.decorators.js';
import { PublicRecruitmentService } from './public-recruitment.service.js';

@Controller('public/vacancies')
@PublicRoute()
export class PublicVacancyController {
  constructor(
    private readonly recruitment: PublicRecruitmentService,
    @Optional() private readonly rateLimiter?: RateLimiterService,
  ) {}

  /** Nobody is signed in here, so one address may only do this a limited number of times. */
  private limit(what: string, req: Request | undefined, max: number, seconds: number): void {
    const check = this.rateLimiter?.checkLimit(`vacancy-${what}:${req?.ip || 'unknown'}`, max, seconds);
    if (check && !check.isAllowed) throw Errors.rateLimitExceeded(check.resetSeconds);
  }

  @Get()
  async listPublicVacancies() {
    return await this.recruitment.listPublicVacancies();
  }

  @Get('track')
  async trackApplication(@Query('token') token?: string) {
    return await this.recruitment.trackPublicApplication(token || '');
  }

  @Post('track/lookup')
  async lookupApplication(@Body() body: { email: string; applicationCode: string }, @Req() req?: Request) {
    this.limit('lookup', req, 20, 300);
    return await this.recruitment.lookupPublicApplication(body);
  }

  @Post('track/request-link')
  async requestTrackingLink(@Body() body: { email: string; applicationCode: string }, @Req() req?: Request) {
    this.limit('link', req, 10, 600);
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
    @Req() req?: Request,
  ) {
    this.limit('answer', req, 20, 300);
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
  async submitApplication(@Param('id', ParseUUIDPipe) id: string, @Body() body: any, @Req() req?: Request) {
    this.limit('apply', req, 20, 3600);
    return await this.recruitment.submitPublicApplication(id, body);
  }
}
