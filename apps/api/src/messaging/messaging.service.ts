import { randomUUID } from 'node:crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { MessagingPolicyService, type MessagingProfile } from './messaging-policy.service.js';

export interface AttachmentInput {
  originalFilename: string;
  mimeType: string;
  contentBase64: string;
}
export interface StartConversationDto {
  recipientUserId: string;
  studentContextId?: string | null;
  subject?: string | null;
  body?: string | null;
  attachment?: AttachmentInput | null;
}
export interface CreateGroupDto {
  preset: 'department' | 'grade' | 'class' | 'staff';
  departmentId?: string;
  gradeId?: string;
  sectionId?: string;
  subjectId?: string;
  memberUserIds?: string[];
  subject?: string | null;
  body?: string | null;
}
export interface PostMessageDto {
  body?: string | null;
  attachment?: AttachmentInput | null;
}

export const MAX_BODY_CHARS = 4000;
const MAX_GROUP_MEMBERS = 300;
const MAX_ADHOC_MEMBERS = 50;
const PAGE_SIZE = 50;
/** Sending limit per user: messages per rolling minute. */
const SEND_LIMIT_PER_MINUTE = 30;

/** Plain text only: no control characters (other than new lines and tabs), trimmed, at most MAX_BODY_CHARS. */
export function sanitizeBody(raw: string | null | undefined): string {
  const text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g, '')
    .trim();
  if (text.length > MAX_BODY_CHARS) {
    throw Errors.validation(`A message can be at most ${MAX_BODY_CHARS} characters.`, undefined, 'MESSAGE_TOO_LONG');
  }
  return text;
}

export interface GroupOption {
  preset: CreateGroupDto['preset'];
  key: string;
  label: string;
  departmentId?: string;
  gradeId?: string;
  sectionId?: string;
  subjectId?: string;
}

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);
  private readonly sendLog = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: MessagingPolicyService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly fileValidation?: FileValidationService,
    @Optional() private readonly clamav?: ClamavScannerService,
    @Optional() private readonly storage?: PrivateStorageAdapter,
  ) {}

  async me(userId: string): Promise<MessagingProfile> {
    const profile = await this.policy.profile(userId);
    if (!profile || profile.kind === 'none') {
      throw Errors.forbidden('Your account cannot use messages.', 'MESSAGING_NOT_ALLOWED');
    }
    return profile;
  }

  // ---------------------------------------------------------------- contacts and groups

  async contacts(userId: string, q?: string) {
    const me = await this.me(userId);
    return this.policy.contacts(me, { q });
  }

  /** The preset groups this staff member may open (their department, grade staff, classes) plus a staff group. */
  async groupOptions(userId: string): Promise<GroupOption[]> {
    // The groups are only returned once the caller is known to be staff.
    const [me, options] = await Promise.all([this.me(userId), this.ledGroups(userId)]);
    return me.kind === 'staff' ? options : [];
  }

  private async ledGroups(userId: string): Promise<GroupOption[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{ preset: string; department_id: string | null; grade_id: string | null; section_id: string | null; subject_id: string | null; label: string }>
    >`
      WITH me_emp AS (SELECT e.id FROM employee e JOIN user_account ua ON ua.person_id = e.person_id WHERE ua.id = ${userId}::uuid),
      cur AS (SELECT id FROM academic_year WHERE is_current LIMIT 1),
      appt AS (
        SELECT a.* FROM appointment a WHERE a.employee_id IN (SELECT id FROM me_emp) AND a.status = 'Active'
          AND a.start_date <= CURRENT_DATE AND a.end_date >= CURRENT_DATE)
      SELECT 'department' AS preset, d.id::text AS department_id, NULL::text AS grade_id, NULL::text AS section_id,
             NULL::text AS subject_id, d.name || ' department' AS label
      FROM appt a JOIN department d ON d.id = a.department_id WHERE a.appointment_type = 'DepartmentHead'
      UNION
      SELECT 'grade', NULL, g.id::text, NULL, NULL, g.name || ' teachers'
      FROM appt a JOIN grade g ON g.id = a.grade_id WHERE a.appointment_type = 'HeadOfGrade'
      UNION
      SELECT 'class', NULL, NULL, s.id::text, sub.id::text, g.name || ' · ' || s.name || ' — ' || sub.name
      FROM teacher_assignment ta JOIN section s ON s.id = ta.section_id JOIN grade g ON g.id = s.grade_id
      JOIN subject sub ON sub.id = ta.subject_id
      WHERE ta.is_active AND ta.employee_id IN (SELECT id FROM me_emp) AND ta.academic_year_id IN (SELECT id FROM cur)
      ORDER BY 1, 6`;
    const options: GroupOption[] = rows.map((r) => ({
      preset: r.preset as GroupOption['preset'],
      key:
        r.preset === 'department'
          ? `dept:${r.department_id}`
          : r.preset === 'grade'
            ? `grade:${r.grade_id}`
            : `class:${r.section_id}:${r.subject_id}`,
      label: r.label,
      departmentId: r.department_id ?? undefined,
      gradeId: r.grade_id ?? undefined,
      sectionId: r.section_id ?? undefined,
      subjectId: r.subject_id ?? undefined,
    }));
    options.push({ preset: 'staff', key: 'staff', label: 'Staff group (choose members)' });
    return options;
  }

  /** Current members of a preset group, computed from the school's records (never from the client). */
  private async presetMembers(option: GroupOption): Promise<string[]> {
    let rows: Array<{ user_id: string }>;
    if (option.preset === 'department') {
      rows = await this.prisma.$queryRaw`
        SELECT DISTINCT ua.id::text AS user_id FROM employee e JOIN user_account ua ON ua.person_id = e.person_id
        WHERE e.department_id = ${option.departmentId}::uuid AND e.employment_status = 'Active' AND ua.status = 'Active'`;
    } else if (option.preset === 'grade') {
      rows = await this.prisma.$queryRaw`
        SELECT DISTINCT ua.id::text AS user_id
        FROM teacher_assignment ta JOIN section s ON s.id = ta.section_id
        JOIN employee e ON e.id = ta.employee_id JOIN user_account ua ON ua.person_id = e.person_id
        WHERE s.grade_id = ${option.gradeId}::uuid AND ta.is_active AND ua.status = 'Active'
          AND ta.academic_year_id IN (SELECT id FROM academic_year WHERE is_current)`;
    } else if (option.preset === 'class') {
      rows = await this.prisma.$queryRaw`
        SELECT ua.id::text AS user_id
        FROM student_enrollment se JOIN student st ON st.id = se.student_id JOIN user_account ua ON ua.person_id = st.person_id
        WHERE se.section_id = ${option.sectionId}::uuid AND se.status IN ('Active', 'Repeating') AND ua.status = 'Active'
          AND se.academic_year_id IN (SELECT id FROM academic_year WHERE is_current)
        UNION
        SELECT ua.id::text FROM teacher_assignment ta JOIN employee e ON e.id = ta.employee_id
        JOIN user_account ua ON ua.person_id = e.person_id
        WHERE ta.section_id = ${option.sectionId}::uuid AND ta.subject_id = ${option.subjectId}::uuid AND ta.is_active
          AND ua.status = 'Active' AND ta.academic_year_id IN (SELECT id FROM academic_year WHERE is_current)`;
    } else {
      rows = [];
    }
    return rows.map((r) => r.user_id);
  }

  async createGroup(userId: string, dto: CreateGroupDto) {
    const me = await this.me(userId);
    if (me.kind !== 'staff') throw Errors.forbidden('Only staff can start group conversations.', 'MESSAGING_NOT_ALLOWED');
    let members: string[];
    let threadKey: string | null;
    let subject = (dto.subject ?? '').trim().slice(0, 160);
    if (dto.preset === 'staff') {
      const wanted = [...new Set((dto.memberUserIds ?? []).filter((id) => id && id !== userId))];
      if (wanted.length === 0) throw Errors.validation('Choose at least one member.');
      if (wanted.length > MAX_ADHOC_MEMBERS) throw Errors.validation(`A staff group can have at most ${MAX_ADHOC_MEMBERS} members.`);
      const allowed = await this.policy.contacts(me, { userIds: wanted });
      const staffIds = new Set(allowed.filter((c) => c.kind === 'staff').map((c) => c.userId));
      const refused = wanted.filter((id) => !staffIds.has(id));
      if (refused.length > 0) {
        throw Errors.forbidden('A staff group can include staff members only.', 'MESSAGING_NOT_ALLOWED');
      }
      if (!subject) throw Errors.validation('Give the group a name.');
      members = [userId, ...wanted];
      threadKey = null;
    } else {
      const options = await this.ledGroups(userId);
      const option = options.find(
        (o) =>
          o.preset === dto.preset &&
          (dto.preset !== 'department' || o.departmentId === dto.departmentId) &&
          (dto.preset !== 'grade' || o.gradeId === dto.gradeId) &&
          (dto.preset !== 'class' || (o.sectionId === dto.sectionId && o.subjectId === dto.subjectId)),
      );
      if (!option) throw Errors.forbidden('You do not lead this group.', 'MESSAGING_NOT_ALLOWED');
      members = [...new Set([userId, ...(await this.presetMembers(option))])];
      if (members.length > MAX_GROUP_MEMBERS) throw Errors.validation('This group is too large for a conversation.');
      threadKey = option.key;
      subject = subject || option.label;
    }

    const conversation = await this.prisma.$transaction(async (tx) => {
      let conv = threadKey ? await tx.conversation.findUnique({ where: { threadKey } }) : null;
      if (!conv) {
        conv = await tx.conversation.create({
          data: { subject, kind: 'Group', threadKey, createdByUserId: userId },
        });
      }
      await this.syncParticipants(tx, conv.id, members, dto.preset !== 'staff');
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'MESSAGING_GROUP_OPENED',
          entityType: 'Conversation',
          entityId: conv.id,
          details: { preset: dto.preset, members: members.length },
        },
        tx,
      );
      return conv;
    });
    const body = sanitizeBody(dto.body);
    if (body) await this.send(me, conversation.id, { body }, true);
    else this.realtime?.pushConversation(members, conversation.id, 'conversation.created');
    return { conversationId: conversation.id, members: members.length };
  }

  /** Adds missing members; for preset groups, members no longer in the group (left the class, etc.) leave it. */
  private async syncParticipants(tx: Pick<Prisma.TransactionClient, '$executeRaw'>, conversationId: string, members: string[], removeOthers: boolean) {
    if (members.length > 0) {
      await tx.$executeRaw`
        INSERT INTO conversation_participant (id, conversation_id, user_id)
        SELECT gen_random_uuid(), ${conversationId}::uuid, u FROM UNNEST(${members}::uuid[]) AS u
        ON CONFLICT (conversation_id, user_id) DO UPDATE SET left_at = NULL`;
    }
    if (removeOthers) {
      await tx.$executeRaw`
        UPDATE conversation_participant SET left_at = now()
        WHERE conversation_id = ${conversationId}::uuid AND left_at IS NULL AND NOT (user_id = ANY(${members}::uuid[]))`;
    }
  }

  // ---------------------------------------------------------------- direct conversations

  async startConversation(userId: string, dto: StartConversationDto) {
    const me = await this.me(userId);
    if (!dto?.recipientUserId) throw Errors.validation('Choose who to send the message to.');
    const body = sanitizeBody(dto.body);
    if (!body && !dto.attachment) throw Errors.validation('Write a message or attach a file.');
    const { contact, studentContextId } = await this.policy.assertCanContact(me, dto.recipientUserId, dto.studentContextId);
    const pair = [userId, dto.recipientUserId].sort().join(':');
    const threadKey = `direct:${pair}:${studentContextId ?? '-'}`;
    const subject =
      (dto.subject ?? '').trim().slice(0, 160) ||
      (contact.studentContextName ? `About ${contact.studentContextName}` : 'Direct message');

    let conversationId: string;
    const existing = await this.prisma.conversation.findUnique({ where: { threadKey }, select: { id: true } });
    if (existing) {
      conversationId = existing.id;
      await this.syncParticipants(this.prisma, existing.id, [userId, dto.recipientUserId], false);
    } else {
      try {
        conversationId = await this.prisma.$transaction(async (tx) => {
          const conv = await tx.conversation.create({
            data: { subject, kind: 'Direct', threadKey, studentContextId, createdByUserId: userId },
          });
          await this.syncParticipants(tx, conv.id, [userId, dto.recipientUserId], false);
          return conv.id;
        });
      } catch (err) {
        // Two first messages at once: the other request created the thread; use it.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          const again = await this.prisma.conversation.findUnique({ where: { threadKey }, select: { id: true } });
          if (!again) throw err;
          conversationId = again.id;
        } else {
          throw err;
        }
      }
    }
    // The recipient (and child) was checked just above, so the thread's contact rule is not evaluated again.
    const message = await this.send(me, conversationId, { body, attachment: dto.attachment }, true);
    return { conversationId, message };
  }

  // ---------------------------------------------------------------- messages

  private async assertStillAllowed(me: MessagingProfile, conversationId: string) {
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { kind: true, createdByUserId: true, studentContextId: true, participants: { where: { leftAt: null }, select: { userId: true } } },
    });
    if (!conv || conv.kind !== 'Direct' || conv.createdByUserId !== me.userId) return;
    const others = conv.participants.map((p) => p.userId).filter((id) => id !== me.userId);
    if (!others.length) return;
    const reachable = await this.policy.contacts(me, { userIds: others });
    const ok = others.every((id) =>
      reachable.some((c) => c.userId === id && (!conv.studentContextId || c.studentContextId === conv.studentContextId)),
    );
    if (!ok) throw Errors.forbidden('You are no longer allowed to message this person.', 'MESSAGING_NOT_ALLOWED');
  }

  /** The caller's active membership, or 404 (a conversation you are not in does not exist for you). */
  private async membership(userId: string, conversationId: string) {
    const p = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { id: true, leftAt: true, lastReadAt: true },
    });
    if (!p || p.leftAt) throw Errors.notFound('Conversation not found.');
    return p;
  }

  private checkSendRate(userId: string) {
    const now = Date.now();
    const recent = (this.sendLog.get(userId) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= SEND_LIMIT_PER_MINUTE) throw Errors.rateLimitExceeded(60);
    recent.push(now);
    this.sendLog.set(userId, recent);
    if (this.sendLog.size > 5000) {
      for (const [k, v] of this.sendLog) {
        if (v.every((t) => now - t >= 60_000)) this.sendLog.delete(k);
      }
    }
  }

  async postMessage(userId: string, conversationId: string, dto: PostMessageDto) {
    const membership = this.membership(userId, conversationId);
    membership.catch(() => undefined);
    const me = await this.me(userId);
    await membership;
    return this.send(me, conversationId, dto, false);
  }

  /** Saves and pushes a message. `contactChecked`: the caller has just verified the membership's contact rule. */
  private async send(me: MessagingProfile, conversationId: string, dto: PostMessageDto, contactChecked: boolean) {
    const userId = me.userId;
    // A student, guardian or applicant may keep writing in a thread they started only while the other person is
    // still someone they are allowed to contact (a teacher moved to another section, for example). A thread a
    // staff member started can always be answered.
    if (!contactChecked && me.kind !== 'staff') await this.assertStillAllowed(me, conversationId);
    const body = sanitizeBody(dto.body);
    if (!body && !dto.attachment) throw Errors.validation('Write a message or attach a file.');
    this.checkSendRate(userId);

    // Attachments go through the same checks as every upload: size, type, file signature, virus scan.
    let stored: { storageKey: string; originalName: string; mimeType: string; sizeBytes: number; sha256: string } | null = null;
    if (dto.attachment) {
      if (!this.fileValidation || !this.storage) throw Errors.validation('Attachments are not available.');
      const a = dto.attachment;
      if (!a.contentBase64 || !a.originalFilename || !a.mimeType) {
        throw Errors.validation('The attachment needs a file name, type and content.');
      }
      const raw = a.contentBase64.includes(',') ? a.contentBase64.split(',').pop() || '' : a.contentBase64;
      const validated = this.fileValidation.validate(Buffer.from(raw, 'base64'), a.mimeType, a.originalFilename);
      if (this.clamav) await this.clamav.scan(validated.buffer);
      const saved = await this.storage.save(validated.buffer, validated.originalName);
      stored = {
        storageKey: saved.storageKey,
        originalName: validated.originalName,
        mimeType: validated.mimeType,
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256Checksum,
      };
    }

    const result = stored
      ? await this.saveWithAttachment(userId, conversationId, body, stored)
      : { ...(await this.saveText(userId, conversationId, body)), attachment: null };
    // After commit: every participant's open pages (the sender's other tabs too) load the new message.
    this.realtime?.pushConversation(result.participants, conversationId, 'message.created');
    return {
      id: result.message.id,
      conversationId,
      senderUserId: userId,
      body: result.message.bodySanitized,
      createdAt: result.message.createdAt.toISOString(),
      attachments: result.attachment ? [result.attachment] : [],
    };
  }

  /**
   * A text message in one atomic statement (the message, the thread's activity time and the sender's read
   * position), returning the members to notify: one round trip instead of a six-statement transaction.
   */
  private async saveText(userId: string, conversationId: string, body: string) {
    const id = randomUUID();
    const createdAt = new Date();
    const rows = await this.prisma.$queryRaw<Array<{ participants: string[] }>>`
      WITH msg AS (
        INSERT INTO message (id, conversation_id, sender_user_id, body_sanitized, created_at)
        VALUES (${id}::uuid, ${conversationId}::uuid, ${userId}::uuid, ${body}, ${createdAt}::timestamptz)),
      conv AS (UPDATE conversation SET last_message_at = ${createdAt}::timestamptz WHERE id = ${conversationId}::uuid),
      mine AS (
        UPDATE conversation_participant SET last_read_at = ${createdAt}::timestamptz
        WHERE conversation_id = ${conversationId}::uuid AND user_id = ${userId}::uuid)
      SELECT COALESCE(array_agg(cp.user_id::text), '{}') AS participants FROM conversation_participant cp
      WHERE cp.conversation_id = ${conversationId}::uuid AND cp.left_at IS NULL`;
    return { message: { id, bodySanitized: body, createdAt }, participants: rows[0]?.participants ?? [] };
  }

  private saveWithAttachment(
    userId: string,
    conversationId: string,
    body: string,
    stored: { storageKey: string; originalName: string; mimeType: string; sizeBytes: number; sha256: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const message = await tx.message.create({ data: { conversationId, senderUserId: userId, bodySanitized: body } });
      const doc = await tx.documentFile.create({
        data: {
          storageKey: stored.storageKey,
          originalFilename: stored.originalName,
          mimeType: stored.mimeType,
          byteSize: BigInt(stored.sizeBytes),
          sha256Hex: stored.sha256,
          scanStatus: 'Clean',
          uploadedByUserId: userId,
        },
      });
      const att = await tx.messageAttachment.create({ data: { messageId: message.id, documentFileId: doc.id } });
      const attachment = { id: att.id, fileName: stored.originalName, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes };
      await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: message.createdAt } });
      await tx.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastReadAt: message.createdAt },
      });
      const participants = await tx.conversationParticipant.findMany({
        where: { conversationId, leftAt: null },
        select: { userId: true },
      });
      return { message, attachment, participants: participants.map((p) => p.userId) };
    });
  }

  /** The caller's conversations, newest activity first, with unread counts. Search: subject, members, messages. */
  async listConversations(userId: string, q?: string) {
    const term = (q ?? '').trim();
    const like = term ? `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const list = this.prisma.$queryRaw<
      Array<{
        id: string; subject: string; kind: string; student_context_id: string | null; last_message_at: Date;
        unread: bigint; last_body: string | null; last_sender: string | null; last_at: Date | null; has_attachment: boolean | null;
      }>
    >`
      SELECT c.id::text, c.subject, c.kind, c.student_context_id::text, c.last_message_at,
             (SELECT count(*) FROM message m WHERE m.conversation_id = c.id AND m.sender_user_id <> ${userId}::uuid
                AND m.created_at > COALESCE(cp.last_read_at, '-infinity'::timestamptz)) AS unread,
             lm.body_sanitized AS last_body, lm.sender_user_id::text AS last_sender, lm.created_at AS last_at,
             EXISTS (SELECT 1 FROM message_attachment ma WHERE ma.message_id = lm.id) AS has_attachment
      FROM conversation_participant cp
      JOIN conversation c ON c.id = cp.conversation_id
      LEFT JOIN LATERAL (
        SELECT m.id, m.body_sanitized, m.sender_user_id, m.created_at FROM message m
        WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) lm ON TRUE
      WHERE cp.user_id = ${userId}::uuid AND cp.left_at IS NULL
        ${like
          ? Prisma.sql`AND (c.subject ILIKE ${like}
              OR EXISTS (SELECT 1 FROM conversation_participant op JOIN user_account oua ON oua.id = op.user_id
                         JOIN person opp ON opp.id = oua.person_id
                         WHERE op.conversation_id = c.id
                           AND (opp.first_name || ' ' || opp.last_name ILIKE ${like}
                                OR opp.first_name || ' ' || opp.middle_name || ' ' || opp.last_name ILIKE ${like}
                                OR oua.username ILIKE ${like}
                                OR EXISTS (SELECT 1 FROM student sx WHERE sx.person_id = opp.id AND sx.student_code ILIKE ${like})
                                OR EXISTS (SELECT 1 FROM employee ex WHERE ex.person_id = opp.id AND ex.employee_code ILIKE ${like})))
              OR EXISTS (SELECT 1 FROM message sm WHERE sm.conversation_id = c.id AND sm.body_sanitized ILIKE ${like}))`
          : Prisma.empty}
      ORDER BY c.last_message_at DESC
      LIMIT 100`;
    // Everything is read at once and only returned once the caller is known to be allowed to use messages.
    const [, rows, people] = await Promise.all([
      this.me(userId),
      list,
      term
        ? this.participantsOf([])
        : this.participantsOf(Prisma.sql`
            SELECT c.id FROM conversation_participant mine JOIN conversation c ON c.id = mine.conversation_id
            WHERE mine.user_id = ${userId}::uuid AND mine.left_at IS NULL ORDER BY c.last_message_at DESC LIMIT 100`),
    ]);
    // A search (or a conversation created between the two reads) loads its members by id.
    const missing = rows.map((r) => r.id).filter((id) => !people.has(id));
    if (missing.length > 0) {
      for (const [id, members] of await this.participantsOf(missing)) people.set(id, members);
    }
    return rows.map((r) => {
      const members = people.get(r.id) ?? [];
      const others = members.filter((m) => m.userId !== userId);
      return {
        id: r.id,
        kind: r.kind,
        subject: r.subject,
        title: r.kind === 'Direct' ? (others[0]?.name ?? r.subject) : r.subject,
        studentContextId: r.student_context_id,
        memberCount: members.length,
        others: others.slice(0, 5),
        unreadCount: Number(r.unread),
        lastMessage: r.last_at
          ? {
              body: (r.last_body ?? '').slice(0, 140),
              fromMe: r.last_sender === userId,
              hasAttachment: !!r.has_attachment,
              createdAt: r.last_at.toISOString(),
            }
          : null,
        lastMessageAt: r.last_message_at.toISOString(),
      };
    });
  }

  /** Current members per conversation, for the given ids or for a subquery that selects conversation ids. */
  private async participantsOf(conversationIds: string[] | Prisma.Sql) {
    const map = new Map<string, Array<{ userId: string; name: string; label: string; username: string | null; code: string | null; detail: string | null; lastReadAt: string | null }>>();
    if (Array.isArray(conversationIds) && conversationIds.length === 0) return map;
    const scope = Array.isArray(conversationIds)
      ? Prisma.sql`cp.conversation_id = ANY(${conversationIds}::uuid[])`
      : Prisma.sql`cp.conversation_id IN (${conversationIds})`;
    const rows = await this.prisma.$queryRaw<
      Array<{
        conversation_id: string;
        user_id: string;
        name: string;
        label: string | null;
        username: string | null;
        code: string | null;
        detail: string | null;
        last_read_at: Date | null;
      }>
    >`
      SELECT cp.conversation_id::text, cp.user_id::text,
             trim(concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)) AS name,
             (SELECT r.name FROM user_role ur JOIN role r ON r.id = ur.role_id
               WHERE ur.user_id = cp.user_id AND ur.revoked_at IS NULL ORDER BY r.code LIMIT 1) AS label,
             ua.username,
             COALESCE(st.student_code, e.employee_code) AS code,
             COALESCE(
               (SELECT g.name || COALESCE(' · ' || sec.name, '')
                  FROM student_enrollment se JOIN academic_year y ON y.id = se.academic_year_id AND y.is_current
                  JOIN grade g ON g.id = se.grade_id LEFT JOIN section sec ON sec.id = se.section_id
                 WHERE se.student_id = st.id AND se.status IN ('Active', 'Repeating') LIMIT 1),
               NULLIF(trim(concat_ws(' · ', NULLIF(e.job_title, ''), d.name)), '')
             ) AS detail,
             cp.last_read_at
      FROM conversation_participant cp
      JOIN user_account ua ON ua.id = cp.user_id
      JOIN person p ON p.id = ua.person_id
      LEFT JOIN student st ON st.person_id = ua.person_id
      LEFT JOIN employee e ON e.person_id = ua.person_id
      LEFT JOIN department d ON d.id = e.department_id
      WHERE ${scope} AND cp.left_at IS NULL
      ORDER BY p.first_name, p.last_name`;
    for (const r of rows) {
      const list = map.get(r.conversation_id) ?? [];
      list.push({
        userId: r.user_id,
        name: r.name,
        label: r.label ?? '',
        username: r.username ?? null,
        code: r.code ?? null,
        detail: r.detail ?? null,
        lastReadAt: r.last_read_at?.toISOString() ?? null,
      });
      map.set(r.conversation_id, list);
    }
    return map;
  }

  /** One page of messages (newest PAGE_SIZE before `before`), oldest first, with the members' read positions. */
  async getMessages(userId: string, conversationId: string, before?: string) {
    const beforeDate = before && !Number.isNaN(Date.parse(before)) ? new Date(before) : null;
    const membership = this.membership(userId, conversationId);
    membership.catch(() => undefined);
    // Read together with the access checks; discarded when a check fails.
    const content = Promise.all([
      this.prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { id: true, subject: true, kind: true, studentContextId: true, createdByUserId: true },
      }),
      this.prisma.message.findMany({
        where: { conversationId, ...(beforeDate ? { createdAt: { lt: beforeDate } } : {}) },
        orderBy: { createdAt: 'desc' },
        take: PAGE_SIZE + 1,
        select: {
          id: true,
          senderUserId: true,
          bodySanitized: true,
          createdAt: true,
          attachments: { select: { id: true, documentFileId: true } },
        },
      }),
      this.participantsOf([conversationId]),
    ]);
    content.catch(() => undefined);
    await this.me(userId);
    await membership;
    const [conversation, page, people] = await content;
    if (!conversation) throw Errors.notFound('Conversation not found.');
    const hasMore = page.length > PAGE_SIZE;
    const messages = page.slice(0, PAGE_SIZE).reverse();
    const docIds = messages.flatMap((m) => m.attachments.map((a) => a.documentFileId));
    const docs = docIds.length
      ? await this.prisma.documentFile.findMany({
          where: { id: { in: docIds } },
          select: { id: true, originalFilename: true, mimeType: true, byteSize: true },
        })
      : [];
    const docById = new Map(docs.map((d) => [d.id, d]));
    const members = people.get(conversationId) ?? [];
    const others = members.filter((m) => m.userId !== userId);
    return {
      conversation: {
        id: conversation.id,
        kind: conversation.kind,
        subject: conversation.subject,
        title: conversation.kind === 'Direct' ? (others[0]?.name ?? conversation.subject) : conversation.subject,
        studentContextId: conversation.studentContextId,
        members,
      },
      hasMore,
      messages: messages.map((m) => ({
        id: m.id,
        senderUserId: m.senderUserId,
        fromMe: m.senderUserId === userId,
        body: m.bodySanitized,
        createdAt: m.createdAt.toISOString(),
        attachments: m.attachments.map((a) => {
          const d = docById.get(a.documentFileId);
          return { id: a.id, fileName: d?.originalFilename ?? 'file', mimeType: d?.mimeType ?? '', sizeBytes: Number(d?.byteSize ?? 0) };
        }),
        // Read by every other member (direct: "Seen").
        seenByAll:
          m.senderUserId === userId &&
          others.length > 0 &&
          others.every((o) => o.lastReadAt !== null && Date.parse(o.lastReadAt) >= m.createdAt.getTime()),
      })),
    };
  }

  async markRead(userId: string, conversationId: string) {
    const [, latest, participants] = await Promise.all([
      this.membership(userId, conversationId),
      this.prisma.message.findFirst({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.conversationParticipant.findMany({
        where: { conversationId, leftAt: null },
        select: { userId: true },
      }),
    ]);
    const at = latest?.createdAt ?? new Date();
    const updated = await this.prisma.conversationParticipant.updateMany({
      where: { conversationId, userId, OR: [{ lastReadAt: null }, { lastReadAt: { lt: at } }] },
      data: { lastReadAt: at },
    });
    if (updated.count > 0) {
      // Senders see "Seen"; the reader's other tabs update their unread badge.
      this.realtime?.pushConversation(participants.map((p) => p.userId), conversationId, 'conversation.read');
    }
    return { conversationId, lastReadAt: at.toISOString() };
  }

  /** Unread messages across all the caller's conversations (for the sidebar badge). */
  async unreadCount(userId: string) {
    const rows = await this.prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM conversation_participant cp
      JOIN message m ON m.conversation_id = cp.conversation_id
      WHERE cp.user_id = ${userId}::uuid AND cp.left_at IS NULL AND m.sender_user_id <> ${userId}::uuid
        AND m.created_at > COALESCE(cp.last_read_at, '-infinity'::timestamptz)`;
    return { unreadCount: Number(rows[0]?.n ?? 0) };
  }

  /** An attachment of a conversation the caller is in. */
  async attachmentFor(userId: string, attachmentId: string) {
    const att = await this.prisma.messageAttachment.findUnique({
      where: { id: attachmentId },
      select: { documentFileId: true, message: { select: { conversationId: true } } },
    });
    if (!att) throw Errors.notFound('File not found.');
    const [, doc] = await Promise.all([
      this.membership(userId, att.message.conversationId),
      this.prisma.documentFile.findUnique({ where: { id: att.documentFileId } }),
    ]);
    if (!doc || doc.scanStatus !== 'Clean') throw Errors.notFound('File not found.');
    return doc;
  }
}
