import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AppConfigModule } from './config/config.module.js';
import { SmisExceptionFilter } from './common/filters/smis-exception.filter.js';

@Module({
  imports: [
    AppConfigModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: SmisExceptionFilter,
    },
  ],
})
export class AppModule {}
