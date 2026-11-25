import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { OutboxService } from './outbox.service.js';
import { RealtimeService } from './realtime.service.js';
import { RealtimeController } from './realtime.controller.js';

@Global()
@Module({
  imports: [DatabaseModule],
  controllers: [RealtimeController],
  providers: [OutboxService, RealtimeService],
  exports: [OutboxService, RealtimeService],
})
export class EventsModule {}
