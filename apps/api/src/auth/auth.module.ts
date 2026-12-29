import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ConfigModule } from '../config/config.module.js';
import { PasswordService } from './password.service.js';
import { AccountService } from './account.service.js';
import { SessionService } from './session.service.js';
import { MfaService } from './mfa.service.js';
import { SmisAuthzGuard } from './guards/smis-authz.guard.js';
import { AuthController } from './auth.controller.js';
import { AccountController } from './account.controller.js';
import { AccountSmsController } from './account-sms.controller.js';
import { AccountSmsService } from './account-sms.service.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';

@Global()
@Module({
  imports: [DatabaseModule, AuditModule, ConfigModule],
  controllers: [AuthController, AccountController, AccountSmsController],
  providers: [
    PasswordService,
    AccountService,
    AccountSmsService,
    SessionService,
    MfaService,
    SmisAuthzGuard,
    RateLimiterService,
  ],
  exports: [
    PasswordService,
    AccountService,
    SessionService,
    MfaService,
    SmisAuthzGuard,
    RateLimiterService,
  ],
})
export class AuthModule { }
