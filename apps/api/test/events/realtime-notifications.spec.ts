import { describe, expect, it, vi } from 'vitest';
import { firstValueFrom, filter, take, toArray, timeout } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import { RealtimeService } from '../../src/events/realtime.service.js';
import { NotificationDispatcherService } from '../../src/communications/notification-dispatcher.service.js';

function session(actorCode: ActorCode, userId: string, sessionRecordId?: string): any {
  return { actorCode, personId: `p-${userId}`, userId, roles: [actorCode], permissions: [], id: `tok-${userId}`, sessionRecordId };
}

function updates(service: RealtimeService, s: any) {
  return service.streamForSession(s).pipe(filter((m) => m.type === 'smis_update'));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Live notification delivery', () => {
  it('delivers a new-notification event only to its recipients, whatever their role', async () => {
    const service = new RealtimeService({} as any);
    const teacherA = firstValueFrom(updates(service, session(ActorCode.ACT_08, 'teacher-a')).pipe(take(1), toArray(), timeout(500)));
    const director = firstValueFrom(updates(service, session(ActorCode.ACT_03, 'director')).pipe(take(1), toArray(), timeout(300))).catch(() => 'none');
    const teacherB = firstValueFrom(updates(service, session(ActorCode.ACT_08, 'teacher-b')).pipe(take(1), toArray(), timeout(300))).catch(() => 'none');
    await sleep(10);

    service.pushNotifications(['teacher-a', 'teacher-a', null, '']);

    const got = await teacherA;
    expect(got).toHaveLength(1);
    expect((got[0]!.data as any).domain).toBe('notifications');
    // The director sees every domain, but never another user's notifications; teacher B is not a recipient.
    expect(await director).toBe('none');
    expect(await teacherB).toBe('none');
  });

  it('never sends the recipient list to the browser', async () => {
    const service = new RealtimeService({} as any);
    const pending = firstValueFrom(updates(service, session(ActorCode.ACT_11, 'stu-user')).pipe(take(1), timeout(500)));
    await sleep(10);
    service.pushNotifications(['stu-user', 'other-user']);
    const msg = await pending;
    expect(JSON.stringify(msg.data)).not.toContain('other-user');
    expect((msg.data as any).targetUserIds).toBeUndefined();
  });

  it('does nothing when there are no recipients', () => {
    const service = new RealtimeService({} as any);
    const spy = vi.spyOn(service, 'publish');
    service.pushNotifications([null, undefined, '']);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Live streams end with the session', () => {
  const LIVE = '11111111-1111-1111-1111-111111111111';
  const REVOKED = '22222222-2222-2222-2222-222222222222';

  it('closes the streams of revoked or expired sessions in one query and keeps the others', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ id: LIVE }]);
    const service = new RealtimeService({ $queryRaw: queryRaw } as any);
    let revokedDone = false;
    let liveDone = false;
    const subRevoked = service.streamForSession(session(ActorCode.ACT_08, 'u1', REVOKED)).subscribe({ complete: () => (revokedDone = true) });
    const subRevoked2 = service.streamForSession(session(ActorCode.ACT_08, 'u1', REVOKED)).subscribe(); // second tab
    const subLive = service.streamForSession(session(ActorCode.ACT_08, 'u2', LIVE)).subscribe({ complete: () => (liveDone = true) });
    expect(service.openStreamCount()).toBe(3);

    const closed = await service.recheckSessions();

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(closed).toBe(2);
    expect(revokedDone).toBe(true);
    expect(liveDone).toBe(false);
    expect(service.openStreamCount()).toBe(1);
    subLive.unsubscribe();
    subRevoked.unsubscribe();
    subRevoked2.unsubscribe();
    expect(service.openStreamCount()).toBe(0);
    service.onModuleDestroy();
  });

  it('keeps streams open when the check itself fails', async () => {
    const service = new RealtimeService({ $queryRaw: vi.fn().mockRejectedValue(new Error('db down')) } as any);
    const sub = service.streamForSession(session(ActorCode.ACT_08, 'u1', LIVE)).subscribe();
    expect(await service.recheckSessions()).toBe(0);
    expect(service.openStreamCount()).toBe(1);
    sub.unsubscribe();
    service.onModuleDestroy();
  });
});

describe('Notifications are pushed only after they are saved', () => {
  it('dispatch pushes after the transaction commits, and not when it fails', async () => {
    const order: string[] = [];
    const realtime = { pushNotifications: vi.fn(() => order.push('push')) };
    const tx = {
      notification: {
        create: vi.fn(async ({ data }: any) => ({ id: 'n1', ...data })),
      },
      notificationDelivery: { create: vi.fn(async ({ data }: any) => ({ id: 'd1', status: 'Pending', ...data })) },
    };
    let fail = false;
    const prisma: any = {
      userAccount: { findUnique: vi.fn().mockResolvedValue({ id: 'parent-user', status: 'Active', email: null }) },
      notificationPreference: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (fn: any) => {
        const r = await fn(tx);
        if (fail) throw new Error('commit failed');
        order.push('commit');
        return r;
      }),
    };
    const audit = { log: vi.fn().mockResolvedValue(undefined) };
    const service = new NotificationDispatcherService(prisma, audit as any, realtime as any);

    await service.dispatchNotification(
      { recipientUserId: 'parent-user', category: 'Academic', title: 'Results', body: 'Published.', channels: ['InApp'] } as any,
      'sender',
    );
    expect(order).toEqual(['commit', 'push']);
    expect(realtime.pushNotifications).toHaveBeenCalledWith(['parent-user']);

    fail = true;
    realtime.pushNotifications.mockClear();
    await expect(
      service.dispatchNotification(
        { recipientUserId: 'parent-user', category: 'Academic', title: 'Results', body: 'Published.', channels: ['InApp'] } as any,
        'sender',
      ),
    ).rejects.toThrow('commit failed');
    expect(realtime.pushNotifications).not.toHaveBeenCalled();
  });

  it('unread count uses one count query for the signed-in user', async () => {
    const count = vi.fn().mockResolvedValue(4);
    const service = new NotificationDispatcherService({ notification: { count } } as any, {} as any);
    expect(await service.getUnreadCount('me')).toEqual({ unreadCount: 4 });
    expect(count).toHaveBeenCalledWith({ where: { recipientUserId: 'me', readAt: null } });
  });
});
