import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { SessionConfirmationInterceptor } from './auth/session-confirmation.interceptor.js';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { AuditModule } from './audit/audit.module.js';
import { EventsModule } from './events/events.module.js';
import { AuthModule } from './auth/auth.module.js';
import { StorageModule } from './storage/storage.module.js';
import { AdmissionsModule } from './admissions/admissions.module.js';
import { StudentsModule } from './students/students.module.js';
import { ParentsModule } from './parents/parents.module.js';
import { AcademicsModule } from './academics/academics.module.js';
import { StaffModule } from './staff/staff.module.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { ExaminationsModule } from './examinations/examinations.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { GovernanceModule } from './governance/governance.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { CommunicationsModule } from './communications/communications.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { StudentServicesModule } from './student-services/student-services.module.js';
import { HealthModule } from './health/health.module.js';
import { KelemeModule } from './keleme/keleme.module.js';
import { IamModule } from './iam/iam.module.js';
import { PortalsModule } from './portals/portals.module.js';
import { SignaturesModule } from './signatures/signatures.module.js';
import { StudentExitModule } from './student-records/student-exit.module.js';
import { AcademicOperationsModule } from './academic-ops/academic-ops.module.js';
import { DirectorOpsModule } from './director-ops/director-ops.module.js';
import { ItSupportModule } from './it-support/it-support.module.js';
import { NotificationPreferencesModule } from './notification-preferences/notification-preferences.module.js';
import { SmisExceptionFilter } from './common/filters/smis-exception.filter.js';
import { ZodValidationPipe } from './common/pipes/zod-validation.pipe.js';
import { SecurityHeadersMiddleware } from './common/middleware/security-headers.middleware.js';
import { CsrfMiddleware } from './common/middleware/csrf.middleware.js';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor.js';
import { MutationEventsInterceptor } from './events/mutation-events.interceptor.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { RequestMetricsMiddleware } from './observability/request-metrics.middleware.js';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    ObservabilityModule,
    AuditModule,
    EventsModule,
    AuthModule,
    StorageModule,
    AdmissionsModule,
    StudentsModule,
    ParentsModule,
    AcademicsModule,
    StaffModule,
    AttendanceModule,
    ExaminationsModule,
    FinanceModule,
    GovernanceModule,
    ReportsModule,
    CommunicationsModule,
    MessagingModule,
    StudentServicesModule,
    HealthModule,
    KelemeModule,
    IamModule,
    PortalsModule,
    SignaturesModule,
    StudentExitModule,
    AcademicOperationsModule,
    DirectorOpsModule,
    ItSupportModule,
    NotificationPreferencesModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: SmisExceptionFilter,
    },
    {
      provide: APP_PIPE,
      useValue: new ZodValidationPipe(),
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: SessionConfirmationInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: IdempotencyInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: MutationEventsInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Request metrics run first so latency covers the security middleware and rejected (403/429) requests.
    consumer.apply(RequestMetricsMiddleware, SecurityHeadersMiddleware, CsrfMiddleware).forRoutes('*');
  }
}
