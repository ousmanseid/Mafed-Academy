import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';
import { SchemaDriftCheckService } from './schema-drift-check.service.js';

@Global()
@Module({
  providers: [PrismaService, SchemaDriftCheckService],
  exports: [PrismaService, SchemaDriftCheckService],
})
export class DatabaseModule {}
