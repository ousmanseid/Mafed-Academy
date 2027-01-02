import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { validateEnv } from './env.config.js';
import { DatabaseModule } from '../database/database.module.js';
import { SystemConfigService } from './system-config.service.js';
import { SystemConfigController } from './system-config.controller.js';
import { TranslationsController } from './translations.controller.js';

@Global()
@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: (config) => validateEnv(config),
    }),
    DatabaseModule,
  ],
  controllers: [SystemConfigController, TranslationsController],
  providers: [SystemConfigService],
  exports: [SystemConfigService],
})
export class AppConfigModule {}

export { AppConfigModule as ConfigModule };
