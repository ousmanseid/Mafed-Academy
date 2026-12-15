import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import {
  MessagingService,
  type CreateGroupDto,
  type PostMessageDto,
  type StartConversationDto,
} from './messaging.service.js';

const ALL_ACTORS = [
  ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_05, ActorCode.ACT_06,
  ActorCode.ACT_07, ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_11, ActorCode.ACT_12,
  ActorCode.ACT_13, ActorCode.ACT_14, ActorCode.ACT_15, ActorCode.ACT_16,
];

/**
 * Messages between authorized users. Who may contact whom is decided by MessagingPolicyService; every read and
 * write also checks that the caller is a member of the conversation (otherwise it does not exist for them).
 */
@Controller('messaging')
@UseGuards(SmisAuthzGuard)
@RequireActor(...ALL_ACTORS)
export class MessagingController {
  constructor(
    private readonly messaging: MessagingService,
    private readonly storage: PrivateStorageAdapter,
  ) {}

  @Get('contacts')
  contacts(@CurrentSession() s: SmisSession, @Query('q') q?: string) {
    return this.messaging.contacts(s.userId, q);
  }

  @Get('group-options')
  groupOptions(@CurrentSession() s: SmisSession) {
    return this.messaging.groupOptions(s.userId);
  }

  @Get('unread-count')
  unreadCount(@CurrentSession() s: SmisSession) {
    return this.messaging.unreadCount(s.userId);
  }

  @Get('conversations')
  list(@CurrentSession() s: SmisSession, @Query('q') q?: string) {
    return this.messaging.listConversations(s.userId, q);
  }

  @Post('conversations')
  start(@CurrentSession() s: SmisSession, @Body() dto: StartConversationDto) {
    return this.messaging.startConversation(s.userId, dto);
  }

  @Post('groups')
  group(@CurrentSession() s: SmisSession, @Body() dto: CreateGroupDto) {
    return this.messaging.createGroup(s.userId, dto);
  }

  @Get('conversations/:id/messages')
  messages(
    @CurrentSession() s: SmisSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('before') before?: string,
  ) {
    return this.messaging.getMessages(s.userId, id, before);
  }

  @Post('conversations/:id/messages')
  post(@CurrentSession() s: SmisSession, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PostMessageDto) {
    return this.messaging.postMessage(s.userId, id, dto);
  }

  @Post('conversations/:id/read')
  read(@CurrentSession() s: SmisSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.messaging.markRead(s.userId, id);
  }

  @Get('attachments/:id')
  async attachment(@CurrentSession() s: SmisSession, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const doc = await this.messaging.attachmentFor(s.userId, id);
    const { stream, sizeBytes } = await this.storage.openReadStream(doc.storageKey);
    const safeName = doc.originalFilename.replace(/[^\w.\- ]+/g, '_');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Length', String(sizeBytes));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    stream.pipe(res);
  }
}
