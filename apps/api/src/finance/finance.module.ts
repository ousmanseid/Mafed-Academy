import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { EventsModule } from '../events/events.module.js';

// Services & Adapters
import { FeeVersionService } from './fee-version.service.js';
import { FeeItemService } from './fee-item.service.js';
import { MonthlyObligationService } from './monthly-obligation.service.js';
import { FeeDistributionService } from './fee-distribution.service.js';
import { PaymentInitiationService } from './payment-initiation.service.js';
import { TelebirrAdapter } from './telebirr.adapter.js';
import { CbeBirrAdapter } from './cbe-birr.adapter.js';
import { BankDirectTransferAdapter } from './bank-transfer.adapter.js';
import { PaymentAllocationService } from './payment-allocation.service.js';
import { ReceiptService } from './receipt.service.js';
import { RefundAdjustmentService } from './refund-adjustment.service.js';
import { ChapaClient } from './chapa/chapa.client.js';
import { ChapaPaymentService } from './chapa/chapa-payment.service.js';
import { ApplicantChapaController, ChapaController, ChapaWebhookController } from './chapa/chapa.controller.js';

// Controllers
import { FinanceController } from './finance.controller.js';
import { FeeBillingController } from './fee-billing.controller.js';
import { FeeBillingService } from './fee-billing.service.js';
import { FeeIntegrityService } from './fee-integrity.service.js';
import { FeeReminderService } from './fee-reminder.service.js';
import { PaymentWebhookController } from './payment-webhook.controller.js';

/**
 * Enterprise Finance & Student Billing Module (MOD-10)
 * Source Authority: ARCHITECTURE.md, BR-006, BR-007, BR-012, BR-023..BR-025,
 * IC-07..IC-13, P-6, P-7, SC-14..SC-18, SC-29
 */
@Module({
  imports: [DatabaseModule, AuditModule, EventsModule],
  controllers: [FinanceController, FeeBillingController, PaymentWebhookController, ChapaController, ChapaWebhookController, ApplicantChapaController],
  providers: [
    FeeVersionService,
    FeeItemService,
    MonthlyObligationService,
    PaymentInitiationService,
    TelebirrAdapter,
    CbeBirrAdapter,
    BankDirectTransferAdapter,
    PaymentAllocationService,
    ReceiptService,
    RefundAdjustmentService,
    ChapaClient,
    ChapaPaymentService,
    FeeBillingService,
    FeeIntegrityService,
    FeeReminderService,
    FeeDistributionService,
  ],
  exports: [
    FeeBillingService,
    FeeDistributionService,
    FeeVersionService,
    FeeItemService,
    MonthlyObligationService,
    PaymentInitiationService,
    TelebirrAdapter,
    CbeBirrAdapter,
    BankDirectTransferAdapter,
    PaymentAllocationService,
    ReceiptService,
    RefundAdjustmentService,
    ChapaClient,
    ChapaPaymentService,
  ],
})
export class FinanceModule {}
