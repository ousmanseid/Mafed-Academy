import { forwardRef, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';
import { ConfigModule } from '../config/config.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { PortalsModule } from '../portals/portals.module.js';
import { AdmissionCampaignService } from './admission-campaign.service.js';
import { SeatCapacityService } from './seat-capacity.service.js';
import { AdmissionApplicationService } from './admission-application.service.js';
import { DocumentScreeningService } from './document-screening.service.js';
import { DocumentVerificationService } from './document-verification.service.js';
import { TransferVerificationService } from './transfer-verification.service.js';
import { EntranceAssessmentService } from './entrance-assessment.service.js';
import { AdmissionDecisionService } from './admission-decision.service.js';
import { SeatReservationService } from './seat-reservation.service.js';
import { OfferAcceptanceService } from './offer-acceptance.service.js';
import { AdmissionsController } from './admissions.controller.js';
import { SchoolReferenceController } from './school-reference.controller.js';
import { SchoolReferenceService } from './school-reference.service.js';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    EventsModule,
    ConfigModule,
    StorageModule,
    forwardRef(() => PortalsModule),
  ],
  controllers: [AdmissionsController, SchoolReferenceController],
  providers: [
    AdmissionCampaignService,
    SeatCapacityService,
    AdmissionApplicationService,
    DocumentScreeningService,
    DocumentVerificationService,
    TransferVerificationService,
    EntranceAssessmentService,
    AdmissionDecisionService,
    SeatReservationService,
    OfferAcceptanceService,
    SchoolReferenceService,
  ],
  exports: [
    AdmissionCampaignService,
    SeatCapacityService,
    AdmissionApplicationService,
    DocumentScreeningService,
    DocumentVerificationService,
    TransferVerificationService,
    EntranceAssessmentService,
    AdmissionDecisionService,
    SeatReservationService,
    OfferAcceptanceService,
  ],
})
export class AdmissionsModule {}
