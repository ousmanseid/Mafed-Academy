import { describe, expect, it, vi } from 'vitest';
import { firstValueFrom, filter, take, toArray, timeout } from 'rxjs';
import { ActorCode } from '@mafed/shared';
import { RealtimeService } from '../../src/events/realtime.service.js';

function session(actorCode: ActorCode, personId = 'person-1'): any {
  return { actorCode, personId, userId: 'user-1', roles: [actorCode], permissions: [] };
}

async function collect(service: RealtimeService, s: any, publish: () => void, count: number) {
  const stream = service.streamForSession(s).pipe(
    filter((m) => m.type === 'smis_update'),
    take(count),
    toArray(),
    timeout(1000),
  );
  const pending = firstValueFrom(stream);
  await new Promise((r) => setTimeout(r, 10)); // allow scope resolution + subscription
  publish();
  return pending;
}

describe('RealtimeService event scoping', () => {
  it('delivers only the student’s own targeted events (privacy + no refetch storms)', async () => {
    const prisma = { student: { findUnique: vi.fn().mockResolvedValue({ id: 'stu-own' }) } };
    const service = new RealtimeService(prisma as any);

    const events = await collect(
      service,
      session(ActorCode.ACT_11),
      () => {
        service.publish({ domain: 'students', action: 'STUDENT_ENROLLED', targetStudentId: 'stu-other' });
        service.publish({ domain: 'students', action: 'STUDENT_ENROLLED', targetStudentId: 'stu-own' });
        service.publish({ domain: 'academics', action: 'CURRICULUM_UPDATED' });
      },
      2,
    );

    const payloads = events.map((e) => e.data as any);
    expect(payloads.map((p) => p.targetStudentId ?? null)).toEqual(['stu-own', null]);
  });

  it('limits parents to their linked children', async () => {
    const prisma = {
      parentStudentLink: { findMany: vi.fn().mockResolvedValue([{ studentId: 'child-1' }]) },
    };
    const service = new RealtimeService(prisma as any);

    const events = await collect(
      service,
      session(ActorCode.ACT_12),
      () => {
        service.publish({ domain: 'results', action: 'PUBLISHED', targetStudentId: 'someone-else' });
        service.publish({ domain: 'results', action: 'PUBLISHED', targetStudentId: 'child-1' });
      },
      1,
    );
    expect((events[0]!.data as any).targetStudentId).toBe('child-1');
  });

  it('keeps full domain visibility for staff actors', async () => {
    const service = new RealtimeService({} as any);
    const events = await collect(
      service,
      session(ActorCode.ACT_04),
      () => {
        service.publish({ domain: 'students', action: 'STUDENT_ENROLLED', targetStudentId: 'a' });
        service.publish({ domain: 'students', action: 'STUDENT_ENROLLED', targetStudentId: 'b' });
      },
      2,
    );
    expect(events).toHaveLength(2);
  });
});
