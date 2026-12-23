import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MessagingService, sanitizeBody, MAX_BODY_CHARS } from '../../src/messaging/messaging.service.js';

const ME = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const CONV = '33333333-3333-3333-3333-333333333333';

function build(over: { policy?: any; prisma?: any } = {}) {
  const order: string[] = [];
  const tx: any = {
    message: { create: vi.fn(async ({ data }: any) => ({ id: 'm1', ...data, createdAt: new Date('2026-12-15T10:00:00Z') })) },
    documentFile: { create: vi.fn(async ({ data }: any) => ({ id: 'doc1', ...data })) },
    messageAttachment: { create: vi.fn(async () => ({ id: 'att1' })) },
    conversation: {
      update: vi.fn(async () => ({})),
      create: vi.fn(async ({ data }: any) => ({ id: CONV, ...data })),
      findUnique: vi.fn(async () => null),
    },
    conversationParticipant: {
      update: vi.fn(async () => ({})),
      findMany: vi.fn(async () => [{ userId: ME }, { userId: OTHER }]),
    },
    $executeRaw: vi.fn(async () => 1),
  };
  const prisma: any = {
    conversationParticipant: {
      findUnique: vi.fn(async () => ({ id: 'p1', leftAt: null, lastReadAt: null })),
    },
    conversation: { findUnique: vi.fn(async () => null) },
    // A text message is saved by one atomic statement that returns the members to notify.
    $queryRaw: vi.fn(async () => {
      order.push('commit');
      return [{ participants: [ME, OTHER] }];
    }),
    $executeRaw: vi.fn(async () => 1),
    $transaction: vi.fn(async (fn: any) => {
      const r = await fn(tx);
      order.push('commit');
      return r;
    }),
    ...over.prisma,
  };
  const policy: any = {
    profile: vi.fn(async () => ({ userId: ME, personId: 'p', roles: ['ACT-08'], kind: 'staff' })),
    assertCanContact: vi.fn(async () => ({ contact: { name: 'Other', studentContextName: null }, studentContextId: null })),
    contacts: vi.fn(async () => []),
    ...over.policy,
  };
  const realtime = { pushConversation: vi.fn(() => order.push('push')) };
  const audit = { log: vi.fn(async () => undefined) };
  const fileValidation = {
    validate: vi.fn((buf: Buffer, mime: string, name: string) => ({ buffer: buf, mimeType: mime, originalName: name })),
  };
  const clamav = { scan: vi.fn(async () => ({ clean: true })) };
  const storage = { save: vi.fn(async (buf: Buffer) => ({ storageKey: 'k', sizeBytes: buf.length, sha256Checksum: 'a'.repeat(64) })) };
  const service = new MessagingService(prisma, policy, audit as any, realtime as any, fileValidation as any, clamav as any, storage as any);
  return { service, prisma, tx, policy, realtime, order, fileValidation, clamav, storage };
}

describe('Message text', () => {
  it('keeps plain text and line breaks, removes control and direction-override characters', () => {
    expect(sanitizeBody('  Hello\r\nclass\u0007\u202E!  ')).toBe('Hello\nclass!');
  });
  it('refuses messages over the limit', () => {
    expect(() => sanitizeBody('x'.repeat(MAX_BODY_CHARS + 1))).toThrow(/at most/);
  });
});

describe('MessagingService', () => {
  let ctx: ReturnType<typeof build>;
  beforeEach(() => {
    ctx = build();
  });

  it('pushes the new message to the members only after it is saved', async () => {
    const msg = await ctx.service.postMessage(ME, CONV, { body: 'See you at 9' });
    expect(msg.body).toBe('See you at 9');
    expect(ctx.order).toEqual(['commit', 'push']);
    expect(ctx.realtime.pushConversation).toHaveBeenCalledWith([ME, OTHER], CONV, 'message.created');
  });

  it('treats a conversation you are not in as not found, and saves nothing', async () => {
    ctx.prisma.conversationParticipant.findUnique.mockResolvedValueOnce(null);
    await expect(ctx.service.postMessage(ME, CONV, { body: 'hi' })).rejects.toThrow(/not found/i);
    ctx.prisma.conversationParticipant.findUnique.mockResolvedValueOnce({ id: 'p', leftAt: new Date(), lastReadAt: null });
    await expect(ctx.service.postMessage(ME, CONV, { body: 'hi' })).rejects.toThrow(/not found/i);
    expect(ctx.tx.message.create).not.toHaveBeenCalled();
    expect(ctx.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('refuses an empty message', async () => {
    await expect(ctx.service.postMessage(ME, CONV, { body: '   ' })).rejects.toThrow(/Write a message/);
  });

  it('limits how fast one user can send', async () => {
    for (let i = 0; i < 30; i++) await ctx.service.postMessage(ME, CONV, { body: `m${i}` });
    await expect(ctx.service.postMessage(ME, CONV, { body: 'one too many' })).rejects.toMatchObject({ httpStatus: 429 });
  });

  it('checks, scans and stores an attachment before saving the message', async () => {
    const content = Buffer.from('%PDF-1.4 test').toString('base64');
    const msg = await ctx.service.postMessage(ME, CONV, {
      body: '',
      attachment: { originalFilename: 'timetable.pdf', mimeType: 'application/pdf', contentBase64: `data:application/pdf;base64,${content}` },
    });
    expect(ctx.fileValidation.validate).toHaveBeenCalledWith(expect.any(Buffer), 'application/pdf', 'timetable.pdf');
    expect(ctx.clamav.scan).toHaveBeenCalled();
    expect(ctx.tx.documentFile.create.mock.calls[0][0].data.scanStatus).toBe('Clean');
    expect(msg.attachments).toEqual([{ id: 'att1', fileName: 'timetable.pdf', mimeType: 'application/pdf', sizeBytes: 13 }]);
  });

  it('starts a direct conversation only through the contact rules, one thread per pair', async () => {
    const res = await ctx.service.startConversation(ME, { recipientUserId: OTHER, body: 'Hello' });
    expect(ctx.policy.assertCanContact).toHaveBeenCalledWith(expect.objectContaining({ userId: ME }), OTHER, undefined);
    const created = ctx.tx.conversation.create.mock.calls[0][0].data;
    expect(created.threadKey).toBe(`direct:${[ME, OTHER].sort().join(':')}:-`);
    expect(created.kind).toBe('Direct');
    expect(res.conversationId).toBe(CONV);
  });

  it('does not create anything when the contact is refused', async () => {
    ctx.policy.assertCanContact.mockRejectedValueOnce(Object.assign(new Error('You are not allowed to contact this person.'), { httpStatus: 403 }));
    await expect(ctx.service.startConversation(ME, { recipientUserId: OTHER, body: 'Hello' })).rejects.toThrow(/not allowed/);
    expect(ctx.tx.conversation.create).not.toHaveBeenCalled();
    expect(ctx.tx.message.create).not.toHaveBeenCalled();
    expect(ctx.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('reuses the existing thread with the same person', async () => {
    ctx.prisma.conversation.findUnique.mockResolvedValueOnce({ id: 'existing' });
    const res = await ctx.service.startConversation(ME, { recipientUserId: OTHER, body: 'Again' });
    expect(res.conversationId).toBe('existing');
    expect(ctx.tx.conversation.create).not.toHaveBeenCalled();
  });

  it('a staff group may include staff members only', async () => {
    ctx.policy.contacts.mockResolvedValueOnce([{ userId: OTHER, kind: 'student' }]);
    await expect(
      ctx.service.createGroup(ME, { preset: 'staff', memberUserIds: [OTHER], subject: 'Planning' }),
    ).rejects.toThrow(/staff members only/);
  });

  it('only staff can open groups, and a preset group must be one you lead', async () => {
    ctx.policy.profile.mockResolvedValueOnce({ userId: ME, personId: 'p', roles: ['ACT-11'], kind: 'student' });
    await expect(ctx.service.createGroup(ME, { preset: 'staff', memberUserIds: [OTHER] })).rejects.toThrow(/Only staff/);

    ctx.prisma.$queryRaw = vi.fn(async () => []); // no department, grade or class led
    await expect(ctx.service.createGroup(ME, { preset: 'class', sectionId: 's', subjectId: 'x' })).rejects.toThrow(/do not lead/);
  });

  it('accounts without a messaging role cannot use messages', async () => {
    ctx.policy.profile.mockResolvedValueOnce(null);
    await expect(ctx.service.contacts(ME)).rejects.toThrow(/cannot use messages/);
  });
});
