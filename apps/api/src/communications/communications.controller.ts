import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import type { AnnouncementReader } from './announcement.service.js';
import { MessagingPolicyService } from '../messaging/messaging-policy.service.js';

/** Actors who draft and approve announcements (same list as POST announcements). */
const ANNOUNCEMENT_MANAGERS = [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04];

/** Actors who work the institutional request queue (same list as GET requests/queue). */
const REQUEST_HANDLERS: ReadonlySet<string> = new Set([
  ActorCode.ACT_01,
  ActorCode.ACT_03,
  ActorCode.ACT_04,
  ActorCode.ACT_07,
]);
import {
  AnnouncementService,
  type CreateAnnouncementDto,
} from './announcement.service.js';
import {
  InstitutionalRequestService,
  type SubmitRequestDto,
  type AddCommentDto,
  type RequestCategory,
  type RequestPriority,
  type RequestStatus,
} from './institutional-request.service.js';
import {
  NotificationDispatcherService,
  type DispatchNotificationDto,
} from './notification-dispatcher.service.js';

function readerOf(session: SmisSession): AnnouncementReader {
  const roleCodes = [...new Set<string>([session.actorCode, ...(session.roles ?? [])])];
  return { personId: session.personId, roleCodes, seesAll: ANNOUNCEMENT_MANAGERS.some((a) => roleCodes.includes(a)) };
}

/**
 * Enterprise Multichannel Communications Controller (MOD-13, UC-35..UC-38)
 * Source Authority: ARCHITECTURE.md, WF-15, WF-17, TC-052, TC-053, TC-054, SC-19, EV-11
 */
@Controller('communications')
@UseGuards(SmisAuthzGuard)
export class CommunicationsController {
  constructor(
    private readonly announcementService: AnnouncementService,
    private readonly requestService: InstitutionalRequestService,
    private readonly notificationDispatcher: NotificationDispatcherService,
    private readonly messagingPolicy: MessagingPolicyService,
  ) {}

  // ==========================================
  // ANNOUNCEMENTS (WF-15, TC-052, SC-19, EV-11)
  // ==========================================

  @Post('announcements')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async createAnnouncementDraft(
    @Body() dto: CreateAnnouncementDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.announcementService.createDraft(dto, session.userId);
  }

  @Post('announcements/:id/publish')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_01)
  async publishAnnouncement(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.announcementService.publishAnnouncement(id, session.userId);
  }

  @Post('announcements/:id/withdraw')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_01)
  async withdrawAnnouncement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.announcementService.withdrawAnnouncement(
      id,
      reason,
      session.userId,
    );
  }

  @Get('announcements/feed')
  @PublicRoute()
  async getAnnouncementsFeed(
    @Query('isPublicOnly') isPublicOnly?: string,
    /** No longer used: the grades come from the reader's own records. */
    @Query('gradeId') _gradeId?: string,
    @CurrentSession() session?: SmisSession,
  ) {
    return await this.announcementService.getAnnouncementsForFeed({
      // Visitors who are not signed in only ever get public notices, whatever the query says.
      isPublicOnly: isPublicOnly === 'true' || !session?.userId,
      reader: session?.userId ? readerOf(session) : undefined,
    });
  }

  @Get('announcements/:id')
  @PublicRoute()
  async getAnnouncementById(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session?: SmisSession) {
    const announcement: any = await this.announcementService.getAnnouncementById(id);
    const reader = session?.userId ? readerOf(session) : null;
    if (reader?.seesAll) return announcement;
    // Everyone else: published only, and only when it is for them.
    const visible =
      announcement?.status === 'Published' &&
      (announcement.audienceScope === 'Public' ||
        (!!reader && (announcement.audienceScope === 'AllAuthenticated' || (await this.announcementService.isReadableBy(id, reader)))));
    if (!visible) throw Errors.notFound(`Announcement ${id} not found.`);
    return announcement;
  }

  // ==========================================
  // INSTITUTIONAL REQUESTS (WF-17, TC-054, TC-072)
  // ==========================================

  @Post('requests')
  @RequireActor(
    ActorCode.ACT_12,
    ActorCode.ACT_11,
    ActorCode.ACT_08,
    ActorCode.ACT_07,
    ActorCode.ACT_04,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async submitRequest(
    @Body() dto: SubmitRequestDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.requestService.submitRequest(dto, session.userId);
  }

  @Post('requests/:id/assign')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_07,
    ActorCode.ACT_01,
  )
  async assignRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('ownerUserId', ParseUUIDPipe) ownerUserId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.requestService.assignRequest(id, ownerUserId, session.userId);
  }

  @Post('requests/:id/comments')
  async addComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddCommentDto,
    @CurrentSession() session: SmisSession,
  ) {
    const { canSeeInternal } = await this.loadRequestForViewer(id, session);
    // Only request handlers and the assigned owner may write internal notes.
    return await this.requestService.addComment(
      id,
      { ...dto, isInternalNote: canSeeInternal ? (dto?.isInternalNote ?? false) : false },
      session.userId,
    );
  }

  @Post('requests/:id/resolve')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_07,
    ActorCode.ACT_01,
  )
  async resolveRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('summary') summary: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.requestService.resolveRequest(id, summary, session.userId);
  }

  @Post('requests/:id/close')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_07,
    ActorCode.ACT_01,
  )
  async closeRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.requestService.closeRequest(id, reason, session.userId);
  }

  @Get('requests/my-requests')
  async getMyRequests(@CurrentSession() session: SmisSession) {
    return await this.requestService.listUserRequests(session.userId);
  }

  @Get('requests/queue')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_07,
    ActorCode.ACT_01,
  )
  async getStaffQueue(
    @Query('category') category?: RequestCategory,
    @Query('priority') priority?: RequestPriority,
    @Query('status') status?: RequestStatus,
    @Query('ownerUserId') ownerUserId?: string,
  ) {
    return await this.requestService.listStaffQueue({
      category,
      priority,
      status,
      ownerUserId,
    });
  }

  @Get('requests/:id')
  async getRequestById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    const { request, canSeeInternal } = await this.loadRequestForViewer(id, session);
    if (canSeeInternal) return request;
    return { ...request, comments: (request.comments ?? []).filter((c: any) => !c.isInternalNote) };
  }

  /**
   * A request is visible to the queue handlers, its assigned owner and its submitter only; anyone
   * else gets the same 404 as for a missing request. Internal notes: handlers and assigned owner.
   */
  private async loadRequestForViewer(id: string, session: SmisSession) {
    const request: any = await this.requestService.getRequestById(id, true);
    const isHandler = REQUEST_HANDLERS.has(session?.actorCode);
    const isAssignee = !!request.ownerUserId && request.ownerUserId === session?.userId;
    const isSubmitter = request.submittedByUserId === session?.userId;
    if (!isHandler && !isAssignee && !isSubmitter) {
      throw Errors.notFound(`Institutional request ${id} not found.`);
    }
    return { request, canSeeInternal: isHandler || isAssignee };
  }

  // ==========================================
  // NOTIFICATIONS (TC-053, EV-11)
  // ==========================================

  @Post('notifications/dispatch')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_07,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_01,
  )
  async dispatchNotification(
    @Body() dto: DispatchNotificationDto,
    @CurrentSession() session: SmisSession,
  ) {
    // A free-text notice may go only to someone the sender is allowed to contact (same rules as messages),
    // about a child that contact concerns. Before, any of these roles could notify any user.
    const me = await this.messagingPolicy.profile(session.userId);
    if (!me || me.kind === 'none') throw Errors.forbidden('Your account cannot send notifications.', 'MESSAGING_NOT_ALLOWED');
    await this.messagingPolicy.assertCanContact(me, dto.recipientUserId, dto.studentContextId ?? null);
    return await this.notificationDispatcher.dispatchNotification(dto, session.userId);
  }

  @Get('notifications')
  async getUserNotifications(
    @CurrentSession() session: SmisSession,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return await this.notificationDispatcher.getUserNotifications(
      session.userId,
      unreadOnly === 'true',
    );
  }

  @Get('notifications/unread-count')
  async getUnreadNotificationCount(@CurrentSession() session: SmisSession) {
    return await this.notificationDispatcher.getUnreadCount(session.userId);
  }

  @Post('notifications/:id/read')
  async markNotificationAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.notificationDispatcher.markAsRead(id, session.userId);
  }

  @Post('notifications/read-all')
  async markAllNotificationsAsRead(@CurrentSession() session: SmisSession) {
    return await this.notificationDispatcher.markAllAsRead(session.userId);
  }
}
