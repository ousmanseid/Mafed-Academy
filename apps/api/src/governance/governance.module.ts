import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';

// Services
import { InstitutionalPolicyService } from './institutional-policy.service.js';
import { DisciplinaryCaseService } from './disciplinary-case.service.js';
import { AccountRestrictionService } from './account-restriction.service.js';

// Controller
import { GovernanceController } from './governance.controller.js';

/**
 * Enterprise Governance & Policy Module (MOD-11)
 * Source Authority: ARCHITECTURE.md, WF-10, WF-14, WF-17, TC-058, SC-06, SC-07, UC-40, UC-48
 */
@Module({
  imports: [DatabaseModule, AuditModule, EventsModule],
  controllers: [GovernanceController],
  providers: [
    InstitutionalPolicyService,
    DisciplinaryCaseService,
    AccountRestrictionService,
  ],
  exports: [
    InstitutionalPolicyService,
    DisciplinaryCaseService,
    AccountRestrictionService,
  ],
})
export class GovernanceModule {}
