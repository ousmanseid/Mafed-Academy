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
import { ActorCode } from '@mafed/shared';
import {
  AnnouncementService,
  CreateAnnouncementDto,
} from './announcement.service.js';
import {
  InstitutionalRequestService,
  SubmitRequestDto,
  AddCommentDto,
  RequestCategory,
  RequestPriority,
  RequestStatus,
} from './institutional-request.service.js';
import {
  NotificationDispatcherService,
  DispatchNotificationDto,
} from './notification-dispatcher.service.js';
import { AlumniService, RegisterAlumniDto } from './alumni.service.js';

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
    private readonly alumniService: AlumniService,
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
    @Query('gradeId') gradeId?: string,
  ) {
    return await this.announcementService.getAnnouncementsForFeed({
      isPublicOnly: isPublicOnly === 'true',
      gradeId,
    });
  }

  @Get('announcements/:id')
  @PublicRoute()
  async getAnnouncementById(@Param('id', ParseUUIDPipe) id: string) {
    return await this.announcementService.getAnnouncementById(id);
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
    return await this.requestService.addComment(id, dto, session.userId);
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
    const isStaff = [
      'ACT-01',
      'ACT-02',
      'ACT-03',
      'ACT-04',
      'ACT-06',
      'ACT-07',
      'ACT-08',
      'ACT-09',
      'ACT-10',
      'ACT-14',
    ].includes(session.primaryActor);

    return await this.requestService.getRequestById(id, isStaff);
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

  // ==========================================
  // ALUMNI RELATIONS (Public Directory & Registration)
  // ==========================================

  @Post('alumni/register')
  @PublicRoute()
  async registerAlumni(@Body() dto: RegisterAlumniDto) {
    return await this.alumniService.registerAlumni(dto);
  }

  @Get('alumni/public')
  @PublicRoute()
  async getPublicAlumni() {
    return await this.alumniService.getPublicAlumniData();
  }
}
