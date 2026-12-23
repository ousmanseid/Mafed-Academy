import { describe, expect, it, vi } from 'vitest';
import { firstValueFrom, filter, lastValueFrom, of, take, toArray, timeout, throwError } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import { RealtimeService } from '../../src/events/realtime.service.js';
import { MutationEventsInterceptor, domainsForPath } from '../../src/events/mutation-events.interceptor.js';

function ctx(method: string, url: string, statusCode = 200, actorCode = ActorCode.ACT_06): any {
  return {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({ method, originalUrl: url, userSession: { actorCode } }),
      getResponse: () => ({ statusCode }),
    }),
  };
}

describe('domainsForPath', () => {
  it('maps write routes to the dashboards they affect (longest prefix wins)', () => {
    expect(domainsForPath('/api/v1/hr/vacancies/1/approve')).toEqual(['hr']);
    expect(domainsForPath('/api/v1/staff/123')).toEqual(['hr']);
    expect(domainsForPath('/api/v1/registrar/guardians/invite')).toEqual(['parents', 'registrar']);
    expect(domainsForPath('/api/v1/registrar/students/1/previous-records')).toEqual(['registrar', 'students']);
    expect(domainsForPath('/api/v1/examinations/marks/submit')).toEqual(['academics', 'results']);
    expect(domainsForPath('/api/v1/finance/billing/x?y=1')).toEqual(['finance']);
    expect(domainsForPath('/api/v1/admissions/applications')).toEqual(['admissions']);
  });
  it('ignores routes that change nothing shared, and read-like writes', () => {
    expect(domainsForPath('/api/v1/auth/login')).toEqual([]);
    expect(domainsForPath('/api/v1/keleme/chat/stream')).toEqual([]);
    expect(domainsForPath('/api/v1/messaging/conversations')).toEqual([]);
    expect(domainsForPath('/api/v1/finance/billing/preview')).toEqual([]);
    expect(domainsForPath('/api/v1/hrx/thing')).toEqual([]);
  });
});

describe('MutationEventsInterceptor', () => {
  it('publishes a broad event after a successful write, none after a read or a failure', async () => {
    const realtime = { publish: vi.fn() } as any;
    const i = new MutationEventsInterceptor(realtime);
    await lastValueFrom(i.intercept(ctx('POST', '/api/v1/hr/employees'), { handle: () => of({ ok: true }) }));
    expect(realtime.publish).toHaveBeenCalledWith(expect.objectContaining({ domain: 'hr', broad: true, actorCode: ActorCode.ACT_06 }));
    realtime.publish.mockClear();
    await lastValueFrom(i.intercept(ctx('GET', '/api/v1/hr/employees'), { handle: () => of({}) }));
    await lastValueFrom(i.intercept(ctx('POST', '/api/v1/hr/employees', 422), { handle: () => of({}) }));
    await expect(
      lastValueFrom(i.intercept(ctx('POST', '/api/v1/hr/employees'), { handle: () => throwError(() => new Error('x')) })),
    ).rejects.toThrow('x');
    expect(realtime.publish).not.toHaveBeenCalled();
  });
});

describe('broad events and scoping', () => {
  async function collect(service: RealtimeService, s: any, publish: () => void, count: number) {
    const pending = firstValueFrom(
      service.streamForSession(s).pipe(filter((m) => m.type === 'smis_update'), take(count), toArray(), timeout(1000)),
    );
    await new Promise((r) => setTimeout(r, 10));
    publish();
    return pending;
  }

  it('delivers hr events to the HR Officer and Director', async () => {
    for (const actor of [ActorCode.ACT_06, ActorCode.ACT_03]) {
      const service = new RealtimeService({} as any);
      const events = await collect(
        service,
        { actorCode: actor, personId: 'p', userId: 'u' },
        () => service.publish({ domain: 'hr', action: 'POST write', broad: true }),
        1,
      );
      expect((events[0]!.data as any).domain).toBe('hr');
    }
  });

  it('never sends broad events to students (they only get events about their own records)', async () => {
    const prisma = { student: { findUnique: vi.fn().mockResolvedValue({ id: 'stu-own' }) } };
    const service = new RealtimeService(prisma as any);
    const events = await collect(
      service,
      { actorCode: ActorCode.ACT_11, personId: 'p', userId: 'u' },
      () => {
        service.publish({ domain: 'academics', action: 'POST write', broad: true });
        service.publish({ domain: 'academics', action: 'RESULTS_PUBLISHED', targetStudentId: 'stu-own' });
      },
      1,
    );
    expect((events[0]!.data as any).action).toBe('RESULTS_PUBLISHED');
  });
});
