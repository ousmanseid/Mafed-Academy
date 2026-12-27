import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AnnouncementService } from '../../src/communications/announcement.service.js';
import { OutboxEventType } from '@mafed/shared';

describe('AnnouncementService (MOD-13, WF-15, TC-052, SC-19, EV-11)', () => {
  let service: AnnouncementService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      announcement: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    service = new AnnouncementService(mockPrisma, mockAudit, mockOutbox);
  });

  it('enforces SC-19: sanitizes script tags, dangerous attributes, and javascript URLs', () => {
    const maliciousHtml =
      '<h3>Welcome to MAFED</h3><script>alert("pwned")</script><p onclick="stealCookies()">Details <a href="javascript:evil()">Click</a></p><iframe src="http://evil.com"></iframe>';

    const clean = service.sanitizeContent(maliciousHtml);

    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('alert');
    expect(clean).not.toContain('<iframe>');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<h3>Welcome to MAFED</h3>');
    expect(clean).toContain('Details');
  });

  it('creates announcement draft with sanitized body and audit log (WF-15)', async () => {
    mockPrisma.announcement.create.mockImplementation(async ({ data }: any) => ({
      id: 'ann-1',
      ...data,
      createdAt: new Date(),
    }));

    const result = await service.createDraft(
      {
        title: 'End of Term Examination Schedule',
        body: '<p>The schedule for <strong>Term 1</strong> is now active.</p>',
        audienceScope: 'AllAuthenticated',
      },
      'director-1',
    );

    expect(result.id).toBe('ann-1');
    expect(result.status).toBe('Draft');
    expect(result.audienceScope).toBe('AllAuthenticated');
    expect(result.bodySanitized).toContain('<strong>Term 1</strong>');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ANNOUNCEMENT_DRAFTED',
        entityId: 'ann-1',
      }),
      expect.anything(),
    );
  });

  it('publishes announcement and emits EV-11 transactional event (TC-052, EV-11)', async () => {
    mockPrisma.announcement.findUnique.mockResolvedValue({
      id: 'ann-1',
      title: 'School Closure Notice',
      status: 'Draft',
      audienceScope: 'Public',
      audienceFilterJson: null,
    });

    mockPrisma.announcement.update.mockImplementation(async ({ data }: any) => ({
      id: 'ann-1',
      title: 'School Closure Notice',
      status: 'Published',
      audienceScope: 'Public',
      publishedAt: data.publishedAt,
    }));

    const result = await service.publishAnnouncement('ann-1', 'director-1');

    expect(result.status).toBe('Published');
    expect(result.publishedAt).toBeInstanceOf(Date);

    // Verify EV-11 event emitted
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
        aggregateId: 'ann-1',
        payload: expect.objectContaining({
          announcementId: 'ann-1',
          title: 'School Closure Notice',
          audienceScope: 'Public',
        }),
      }),
      expect.anything(),
    );

    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ANNOUNCEMENT_PUBLISHED',
      }),
      expect.anything(),
    );
  });

  it('rejects publishing an already published announcement', async () => {
    mockPrisma.announcement.findUnique.mockResolvedValue({
      id: 'ann-1',
      status: 'Published',
    });

    await expect(service.publishAnnouncement('ann-1', 'director-1')).rejects.toThrow(
      /Announcement is already published/,
    );
  });

  it('shows the public website only open public news and never an outside link', async () => {
    const past = new Date(Date.now() - 86_400_000);
    const row = (id: string, audienceFilterJson: unknown = null) => ({
      id,
      title: id,
      bodySanitized: 'Body',
      audienceScope: 'Public',
      status: 'Published',
      publishedAt: past,
      audienceFilterJson,
    });
    const rows = [
      row('closed-vacancy', { category: 'Vacancy', deadlineDate: '2020-01-01', pinned: true }),
      row('open-vacancy', { category: 'Vacancy', deadlineDate: '2999-01-01', pinned: true, applyPath: '//evil.example' }),
      row('plain'),
      row('pinned', { pinned: true }),
    ];
    mockPrisma.announcement.findMany.mockImplementation(async ({ where }: any) =>
      where.id ? rows.filter((r) => where.id.in.includes(r.id)) : rows,
    );

    const list = await service.listPublicNews({ page: 1, pageSize: 9 });
    expect(list.items.map((i) => i.id)).toEqual(['pinned', 'open-vacancy', 'plain']);
    expect(list.items[1]!.applyPath).toBeNull();
    expect(mockPrisma.announcement.findMany.mock.calls[0][0].where).toMatchObject({
      status: 'Published',
      audienceScope: 'Public',
    });
    await expect(service.getPublicNewsItem('closed-vacancy')).rejects.toMatchObject({ httpStatus: 404 });
  });
});
