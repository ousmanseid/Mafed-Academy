import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Errors } from '@mafed/shared';
import { AuthRateLimit, RateLimiterGuard } from '../common/guards/rate-limiter.guard.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { AccountSmsService } from './account-sms.service.js';
import { PublicRoute } from './decorators/auth.decorators.js';

@Controller('accounts/sms-code')
export class AccountSmsController {
  constructor(
    private readonly codes: AccountSmsService,
    private readonly rateLimiter: RateLimiterService,
  ) {}

  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
  @Post()
  @HttpCode(HttpStatus.OK)
  async request(@Body() body: { identifier?: unknown }, @Req() req: Request) {
    const identifier = this.identifier(body);
    this.limit(`sms-code:${req.ip}`, 30, 3600);
    await this.codes.requestCode(identifier, meta(req));
    return { success: true, message: 'If this account can use SMS codes, a code is on its way to the phone number the school has for it.' };
  }

  @PublicRoute()
  @UseGuards(RateLimiterGuard)
  @AuthRateLimit()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verify(@Body() body: { identifier?: unknown; code?: unknown }, @Req() req: Request) {
    const identifier = this.identifier(body);
    this.limit(`sms-code-verify:${req.ip}`, 60, 3600);
    return this.codes.verifyCode(identifier, typeof body.code === 'string' ? body.code.trim() : '', meta(req));
  }

  private identifier(body: { identifier?: unknown } | undefined): string {
    const value = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
    if (value.length < 3 || value.length > 200) throw Errors.validation('Please enter your username or email address.');
    return value;
  }

  private limit(key: string, max: number, seconds: number) {
    const check = this.rateLimiter.checkLimit(key, max, seconds);
    if (!check.isAllowed) throw Errors.rateLimitExceeded(check.resetSeconds);
  }
}

const meta = (req: Request) => ({ ipAddress: req.ip, userAgent: req.headers['user-agent'] });
