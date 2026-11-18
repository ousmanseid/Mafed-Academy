import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { AuditModule } from './audit/audit.module.js';
import { EventsModule } from './events/events.module.js';
import { AuthModule } from './auth/auth.module.js';
import { StorageModule } from './storage/storage.module.js';
import { AdmissionsModule } from './admissions/admissions.module.js';
import { StudentsModule } from './students/students.module.js';
import { ParentsModule } from './parents/parents.module.js';
import { SmisExceptionFilter } from './common/filters/smis-exception.filter.js';
import { ZodValidationPipe } from './common/pipes/zod-validation.pipe.js';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    AuditModule,
    EventsModule,
    AuthModule,
    StorageModule,
    AdmissionsModule,
    StudentsModule,
    ParentsModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: SmisExceptionFilter,
    },
    {
      provide: APP_PIPE,
      useClass: ZodValidationPipe,
    },
  ],
})
export class AppModule {}
