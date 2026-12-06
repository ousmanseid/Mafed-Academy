import { Controller, Sse, UseGuards } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { RealtimeService, type SseMessageEvent } from './realtime.service.js';

@Controller('realtime')
@UseGuards(SmisAuthzGuard)
export class RealtimeController {
  constructor(private readonly realtime: RealtimeService) {}

  @Sse('stream')
  @RequireActor(
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_05,
    ActorCode.ACT_06,
    ActorCode.ACT_07,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_13,
    ActorCode.ACT_14,
    ActorCode.ACT_15,
    ActorCode.ACT_16,
  )
  streamEvents(@CurrentSession() session: SmisSession): Observable<SseMessageEvent> {
    return this.realtime.streamForSession(session);
  }
}
