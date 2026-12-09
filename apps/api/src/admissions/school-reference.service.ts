import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors, type SchoolReferenceLevel } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';

export const SCHOOL_REFERENCE_LEVELS: readonly SchoolReferenceLevel[] = ['PRIMARY', 'SECONDARY'];

export interface SchoolReferenceInput {
  name?: string;
  level?: string;
  subcity?: string | null;
  city?: string | null;
  ownership?: string | null;
  source?: string | null;
  isActive?: boolean;
}

/** Lowercase, single-spaced name used as the duplicate key per level. */
export function schoolNameKey(name: string): string {
  return String(name || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function parseSchoolLevel(raw: unknown): SchoolReferenceLevel | null {
  const v = String(raw ?? '').trim().toUpperCase();
  if (v === 'PRIMARY' || v === 'ELEMENTARY' || v === 'JUNIOR' || v === 'PRIMARY_SCHOOL') return 'PRIMARY';
  if (v === 'SECONDARY' || v === 'HIGH' || v === 'HIGH_SCHOOL' || v === 'PREPARATORY') return 'SECONDARY';
  return null;
}

function cleanText(v: unknown, max: number): string | null {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ');
  return t ? t.slice(0, max) : null;
}

/** Builds the search filter for the public picker: active schools of one level whose name contains every word. */
export function buildSchoolSearchWhere(level: SchoolReferenceLevel, q?: string | null): Prisma.SchoolReferenceWhereInput {
  const words = String(q ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);
  return {
    level,
    isActive: true,
    ...(words.length > 0 ? { AND: words.map((w) => ({ name: { contains: w, mode: 'insensitive' as const } })) } : {}),
  };
}

/**
 * Previous-school reference list (Parts 16 + 18). Real schools only: records are added, edited or imported by
 * the Registrar / Super Admin from the school's sourced lists; nothing is seeded. Applicants whose school is not
 * listed type its name, which is flagged on the application for Registrar review (never added automatically).
 */
@Injectable()
export class SchoolReferenceService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditLogService,
  ) {}

  async searchPublic(query: { level?: string; q?: string; limit?: string | number }) {
    const level = parseSchoolLevel(query.level);
    if (!level) throw Errors.validation("level must be 'PRIMARY' or 'SECONDARY'.");
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 50);
    const rows = await this.prisma.schoolReference.findMany({
      where: buildSchoolSearchWhere(level, query.q),
      select: { id: true, name: true, level: true, subcity: true, city: true },
      orderBy: { name: 'asc' },
      take: limit,
    });
    return { success: true, data: rows };
  }

  async listForStaff(query: { level?: string; q?: string; includeInactive?: string | boolean }) {
    const level = query.level ? parseSchoolLevel(query.level) : null;
    const includeInactive = query.includeInactive === true || query.includeInactive === 'true';
    const q = String(query.q ?? '').trim();
    const rows = await this.prisma.schoolReference.findMany({
      where: {
        ...(level ? { level } : {}),
        ...(includeInactive ? {} : { isActive: true }),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
      take: 1000,
    });
    return { success: true, data: rows };
  }

  private validated(input: SchoolReferenceInput, partial = false) {
    const name = input.name !== undefined ? cleanText(input.name, 200) : undefined;
    const level = input.level !== undefined ? parseSchoolLevel(input.level) : undefined;
    if (!partial || input.name !== undefined) {
      if (!name || name.length < 3) throw Errors.validation('School name (at least 3 characters) is required.');
    }
    if (!partial || input.level !== undefined) {
      if (!level) throw Errors.validation("School level must be 'PRIMARY' (primary / junior) or 'SECONDARY' (high school).");
    }
    return {
      ...(name ? { name, nameKey: schoolNameKey(name) } : {}),
      ...(level ? { level } : {}),
      ...(input.subcity !== undefined ? { subcity: cleanText(input.subcity, 80) } : {}),
      ...(input.city !== undefined ? { city: cleanText(input.city, 80) } : {}),
      ...(input.ownership !== undefined ? { ownership: cleanText(input.ownership, 40) } : {}),
      ...(input.source !== undefined ? { source: cleanText(input.source, 200) } : {}),
      ...(input.isActive !== undefined ? { isActive: Boolean(input.isActive) } : {}),
    };
  }

  private async assertNoDuplicate(level: string, nameKey: string, exceptId?: string) {
    const dup = await this.prisma.schoolReference.findFirst({
      where: { level, nameKey, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true, name: true },
    });
    if (dup) throw Errors.conflict(`'${dup.name}' is already on the ${level.toLowerCase()} school list.`, 'SCHOOL_REFERENCE_EXISTS');
  }

  async create(input: SchoolReferenceInput, actor: { userId: string; actorCode?: string }) {
    const data = this.validated(input) as Required<Pick<Prisma.SchoolReferenceCreateInput, 'name' | 'nameKey' | 'level'>> &
      Partial<Prisma.SchoolReferenceCreateInput>;
    await this.assertNoDuplicate(data.level, data.nameKey);
    const created = await this.prisma.schoolReference.create({
      data: { ...data, createdByUserId: actor.userId, updatedByUserId: actor.userId },
    });
    await this.audit?.log({
      entityType: 'SchoolReference',
      entityId: created.id,
      action: 'CREATE',
      actorUserId: actor.userId,
      actorCode: actor.actorCode || ActorCode.ACT_04,
      afterState: { name: created.name, level: created.level, subcity: created.subcity, source: created.source },
    });
    return { success: true, data: created };
  }

  async update(id: string, input: SchoolReferenceInput, actor: { userId: string; actorCode?: string }) {
    const existing = await this.prisma.schoolReference.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound('School not found.');
    const data = this.validated(input, true);
    const nextLevel = (data as any).level ?? existing.level;
    const nextKey = (data as any).nameKey ?? existing.nameKey;
    if (nextLevel !== existing.level || nextKey !== existing.nameKey) {
      await this.assertNoDuplicate(nextLevel, nextKey, id);
    }
    const updated = await this.prisma.schoolReference.update({
      where: { id },
      data: { ...data, updatedByUserId: actor.userId },
    });
    await this.audit?.log({
      entityType: 'SchoolReference',
      entityId: id,
      action: 'UPDATE',
      actorUserId: actor.userId,
      actorCode: actor.actorCode || ActorCode.ACT_04,
      beforeState: { name: existing.name, level: existing.level, isActive: existing.isActive },
      afterState: { name: updated.name, level: updated.level, isActive: updated.isActive },
    });
    return { success: true, data: updated };
  }

  /**
   * Imports a list of real schools (e.g. pasted from the Education Bureau's published list). Rows already on the
   * list (same level + name) are skipped; invalid rows are reported, never guessed.
   */
  async importMany(
    body: { schools?: SchoolReferenceInput[]; source?: string },
    actor: { userId: string; actorCode?: string },
  ) {
    const rows = Array.isArray(body?.schools) ? body.schools : [];
    if (rows.length === 0) throw Errors.validation('Provide at least one school to import.');
    if (rows.length > 2000) throw Errors.validation('Import at most 2,000 schools at a time.');
    const source = cleanText(body.source, 200);

    const errors: Array<{ row: number; message: string }> = [];
    const seen = new Set<string>();
    const candidates: Array<Prisma.SchoolReferenceCreateManyInput> = [];
    rows.forEach((r, idx) => {
      try {
        const v = this.validated({ ...r, source: r.source ?? source }) as any;
        const key = `${v.level}|${v.nameKey}`;
        if (seen.has(key)) return;
        seen.add(key);
        candidates.push({ ...v, createdByUserId: actor.userId, updatedByUserId: actor.userId });
      } catch (err: any) {
        errors.push({ row: idx + 1, message: String(err?.message || 'Invalid row') });
      }
    });

    const result = candidates.length
      ? await this.prisma.schoolReference.createMany({ data: candidates, skipDuplicates: true })
      : { count: 0 };
    await this.audit?.log({
      entityType: 'SchoolReference',
      entityId: actor.userId,
      action: 'IMPORT',
      actorUserId: actor.userId,
      actorCode: actor.actorCode || ActorCode.ACT_04,
      afterState: { received: rows.length, created: result.count, invalid: errors.length, source },
    });
    return {
      success: true,
      data: {
        received: rows.length,
        created: result.count,
        skippedExisting: candidates.length - result.count,
        invalid: errors,
      },
    };
  }

  /**
   * "My school is not listed" names typed by applicants, grouped for Registrar review (not yet matched to a
   * reference school).
   */
  async listUnlisted() {
    const apps = await this.prisma.application.findMany({
      where: { previousSchoolUnlisted: true, previousSchoolReferenceId: null },
      select: { id: true, applicationNumber: true, previousSchool: true, gradeLevel: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });
    const groups = new Map<
      string,
      { name: string; level: SchoolReferenceLevel; applications: Array<{ id: string; applicationNumber: string; gradeLevel: string | null }> }
    >();
    for (const a of apps) {
      const name = String(a.previousSchool || '').trim();
      if (!name) continue;
      const level: SchoolReferenceLevel = /\b9\b/.test(String(a.gradeLevel || '')) ? 'PRIMARY' : 'SECONDARY';
      const key = `${level}|${schoolNameKey(name)}`;
      const g = groups.get(key) ?? { name, level, applications: [] };
      g.applications.push({ id: a.id, applicationNumber: a.applicationNumber, gradeLevel: a.gradeLevel });
      groups.set(key, g);
    }
    return { success: true, data: Array.from(groups.values()) };
  }

  /**
   * Registrar decision on a typed school: match it to a reference school (existing, or one just added after
   * checking it is real). The applications that typed that name are linked to the reference school.
   */
  async resolveUnlisted(
    body: { name?: string; level?: string; schoolReferenceId?: string },
    actor: { userId: string; actorCode?: string },
  ) {
    const name = cleanText(body.name, 200);
    const level = parseSchoolLevel(body.level);
    if (!name || !level) throw Errors.validation('The typed school name and its level are required.');
    if (!body.schoolReferenceId) throw Errors.validation('Choose the reference school this name refers to.');
    const ref = await this.prisma.schoolReference.findUnique({ where: { id: body.schoolReferenceId } });
    if (!ref || ref.level !== level) throw Errors.validation('The reference school must exist and have the same level.');

    const candidates = await this.prisma.application.findMany({
      where: { previousSchoolUnlisted: true, previousSchoolReferenceId: null },
      select: { id: true, previousSchool: true, gradeLevel: true },
      take: 1000,
    });
    const key = schoolNameKey(name);
    const ids = candidates
      .filter((a) => schoolNameKey(a.previousSchool || '') === key)
      .filter((a) => (/\b9\b/.test(String(a.gradeLevel || '')) ? 'PRIMARY' : 'SECONDARY') === level)
      .map((a) => a.id);
    const updated = ids.length
      ? await this.prisma.application.updateMany({
          where: { id: { in: ids } },
          data: { previousSchoolReferenceId: ref.id, previousSchool: ref.name },
        })
      : { count: 0 };
    await this.audit?.log({
      entityType: 'SchoolReference',
      entityId: ref.id,
      action: 'RESOLVE_UNLISTED',
      actorUserId: actor.userId,
      actorCode: actor.actorCode || ActorCode.ACT_04,
      afterState: { typedName: name, level, applicationsLinked: updated.count },
    });
    return { success: true, data: { applicationsLinked: updated.count, school: ref } };
  }
}
