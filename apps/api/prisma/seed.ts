/**
 * MAFED Academy SMIS — Reference-Data-Only Database Seed
 *
 * Zero-mock-data policy:
 * - Seeds institutional reference data only (roles, permissions, grades, streams,
 *   departments, subjects, classrooms, system configuration).
 * - NO demo users, NO synthetic students/parents/staff, NO sample payments,
 *   campaigns, fee schedules, announcements or timetables.
 * - The first administrator is created ONLY from explicitly supplied environment
 *   variables and must change the password on first login.
 *
 * Operational records must be created through the real actor workflows.
 */

import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { ActorCode } from '@mafed/shared';
import {
  SEED_ROLES,
  SEED_PERMISSIONS,
  SEED_ROLE_PERMISSIONS,
  SEED_GRADES,
  SEED_STREAMS,
  SEED_DEPARTMENTS,
  SEED_SUBJECTS,
  SEED_CLASSROOMS,
} from './seed-data/master-data.js';

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL || process.env.DATABASE_URL,
    },
  },
});

function cleanEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

async function main() {
  console.log('Seeding MAFED Academy reference data (no mock records)...');

  // Roles & permissions (institutional authority registry)
  const rolesMap = new Map<string, string>();
  for (const role of SEED_ROLES) {
    const r = await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name, authorityBoundary: role.authorityBoundary },
      create: role,
    });
    rolesMap.set(role.code, r.id);
  }
  const permsMap = new Map<string, string>();
  for (const perm of SEED_PERMISSIONS) {
    const p = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { description: perm.description },
      create: perm,
    });
    permsMap.set(perm.code, p.id);
  }
  const rolePermRows: Array<{ roleId: string; permissionId: string }> = [];
  for (const [roleCode, permCodes] of Object.entries(SEED_ROLE_PERMISSIONS)) {
    const roleId = rolesMap.get(roleCode);
    if (!roleId) continue;
    for (const permCode of permCodes) {
      const permissionId = permsMap.get(permCode);
      if (!permissionId) continue;
      rolePermRows.push({ roleId, permissionId });
    }
  }
  if (rolePermRows.length > 0) {
    await prisma.rolePermission.createMany({
      data: rolePermRows,
      skipDuplicates: true,
    });
  }

  // Academic structure reference data
  const gradesMap = new Map<number, string>();
  for (const grade of SEED_GRADES) {
    const existing = await prisma.grade.findFirst({ where: { gradeNumber: grade.gradeNumber } });
    const record = existing ?? (await prisma.grade.create({ data: grade }));
    gradesMap.set(grade.gradeNumber, record.id);
  }

  const streamsMap = new Map<string, string>();
  for (const stream of SEED_STREAMS) {
    const record = await prisma.stream.upsert({
      where: { code: stream.code },
      update: { name: stream.name },
      create: stream,
    });
    streamsMap.set(stream.code, record.id);
    for (const gradeNumber of [11, 12]) {
      const gradeId = gradesMap.get(gradeNumber);
      if (!gradeId) continue;
      await prisma.streamGrade.upsert({
        where: { streamId_gradeId: { streamId: record.id, gradeId } },
        update: {},
        create: { streamId: record.id, gradeId },
      });
    }
  }

  const departmentsMap = new Map<string, string>();
  for (const department of SEED_DEPARTMENTS) {
    const record = await prisma.department.upsert({
      where: { code: department.code },
      update: { name: department.name },
      create: department,
    });
    departmentsMap.set(department.code, record.id);
  }

  const subjectsMap = new Map<string, string>();
  for (const subject of SEED_SUBJECTS) {
    const departmentId = departmentsMap.get(subject.deptCode);
    if (!departmentId) continue;
    const record = await prisma.subject.upsert({
      where: { code: subject.code },
      // Re-seeding never re-activates a subject the Registrar deactivated (school curriculum policy).
      update: { name: subject.name, departmentId },
      create: { departmentId, code: subject.code, name: subject.name, isActive: true },
    });
    subjectsMap.set(subject.code, record.id);
  }

  // Ensure any non-closed academic year already has the baseline Ethiopian high-school curriculum catalog seeded idempotently.
  const openYears = await prisma.academicYear.findMany({ where: { status: { not: 'Closed' } }, select: { id: true } });
  const seedCatalog: Array<{ gradeNumber: number; streamCode: string | null; subjects: Array<[string, number, boolean?]> }> = [
    ...[9, 10].map((gradeNumber) => ({
      gradeNumber,
      streamCode: null,
      subjects: [
        ['ENG', 5], ['MTL', 3], ['MATH', 5], ['BIO', 3], ['CHEM', 3], ['PHYS', 3],
        ['GEOG', 3], ['HIST', 3], ['ECON', 2], ['CITZ', 2], ['IT', 2], ['HPE', 2],
      ] as Array<[string, number, boolean?]>,
    })),
    ...[11, 12].flatMap((gradeNumber) => [
      {
        gradeNumber,
        streamCode: 'NATURAL_SCIENCE',
        subjects: [
          ['ENG', 5], ['MATH', 5], ['BIO', 4], ['CHEM', 4], ['PHYS', 4], ['IT', 2], ['AGRI', 3],
        ] as Array<[string, number, boolean?]>,
      },
      {
        gradeNumber,
        streamCode: 'SOCIAL_SCIENCE',
        subjects: [
          // Agriculture is offered to Social Science only in select schools: present but inactive until the Registrar enables it.
          ['ENG', 5], ['MATH', 5], ['GEOG', 4], ['HIST', 4], ['ECON', 4], ['IT', 2], ['AGRI', 2, false],
        ] as Array<[string, number, boolean?]>,
      },
    ]),
  ];
  for (const ay of openYears) {
    const existingCurr = await prisma.curriculum.findMany({
      where: { academicYearId: ay.id, sectionId: null },
      select: { gradeId: true, streamId: true, subjectId: true },
    });
    const have = new Set(existingCurr.map((c) => `${c.gradeId}|${c.streamId ?? ''}|${c.subjectId}`));
    const toCreate: Array<{ academicYearId: string; gradeId: string; streamId: string | null; subjectId: string; semester: string; weeklyPeriods: number; passingMark: number; maxMarks: number; isActive: boolean }> = [];
    for (const entry of seedCatalog) {
      const gradeId = gradesMap.get(entry.gradeNumber);
      const streamId = entry.streamCode ? (streamsMap.get(entry.streamCode) ?? null) : null;
      if (!gradeId || (entry.streamCode && !streamId)) continue;
      for (const [code, weeklyPeriods, active = true] of entry.subjects) {
        const subjectId = subjectsMap.get(code);
        if (!subjectId) continue;
        const k = `${gradeId}|${streamId ?? ''}|${subjectId}`;
        if (have.has(k)) continue;
        have.add(k);
        toCreate.push({ academicYearId: ay.id, gradeId, streamId, subjectId, semester: 'Both', weeklyPeriods, passingMark: 50, maxMarks: 100, isActive: active });
      }
    }
    if (toCreate.length > 0) {
      await prisma.curriculum.createMany({ data: toCreate, skipDuplicates: true });
    }
  }

  for (const classroom of SEED_CLASSROOMS) {
    await prisma.classroom.upsert({
      where: { roomCode: classroom.roomCode },
      update: { building: classroom.building, capacity: classroom.capacity, roomType: classroom.roomType },
      create: classroom,
    });
  }

  // Configuration defaults — values are settings, not institutional records
  const configs: { key: string; value: string | number | boolean; category: string }[] = [
    { key: 'school.name', value: cleanEnv('SCHOOL_NAME') || 'MAFED Academy', category: 'General' },
    { key: 'school.city', value: cleanEnv('SCHOOL_CITY') || 'Addis Ababa', category: 'General' },
    { key: 'finance.currency', value: 'ETB', category: 'Finance' },
    { key: 'finance.default_periods', value: 10, category: 'Finance' },
    { key: 'keleme.enabled', value: cleanEnv('KELEME_AI_ENABLED') === 'true', category: 'AI' },
  ];
  for (const config of configs) {
    await prisma.systemConfig.upsert({
      where: { key: config.key },
      update: { valueJson: config.value },
      create: { key: config.key, valueJson: config.value, category: config.category },
    });
  }

  // Single one-time bootstrap administrator — never seeded without explicit secure input,
  // and permanently skipped once ACT-01 or iam.bootstrap_completed exists.
  const bootstrapFlag = await prisma.systemConfig.findUnique({ where: { key: 'iam.bootstrap_completed' } });
  const existingSuperAdmins = await prisma.userRole.count({
    where: { revokedAt: null, role: { code: ActorCode.ACT_01 }, user: { status: { not: 'Archived' } } },
  });

  const username = cleanEnv('BOOTSTRAP_ADMIN_USERNAME');
  const password = cleanEnv('BOOTSTRAP_ADMIN_PASSWORD');
  if (bootstrapFlag?.valueJson === true || existingSuperAdmins > 0) {
    console.log('Bootstrap already locked (ACT-01 present). Skipping administrator creation.');
  } else if (username && password) {
    if (password.length < 12) {
      throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters.');
    }
    const email = (cleanEnv('BOOTSTRAP_ADMIN_EMAIL') || `${username}@mafed.edu.et`).toLowerCase();
    const firstName = cleanEnv('BOOTSTRAP_ADMIN_FIRST_NAME') || 'System';
    const lastName = cleanEnv('BOOTSTRAP_ADMIN_LAST_NAME') || 'Administrator';

    let person = await prisma.person.findFirst({ where: { primaryEmail: email } });
    if (!person) {
      person = await prisma.person.create({
        data: {
          firstName,
          middleName: cleanEnv('BOOTSTRAP_ADMIN_MIDDLE_NAME') || '',
          lastName,
          gender: cleanEnv('BOOTSTRAP_ADMIN_GENDER') || 'UNSPECIFIED',
          primaryPhone: cleanEnv('BOOTSTRAP_ADMIN_PHONE') || '',
          primaryEmail: email,
        },
      });
    }

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const user = await prisma.userAccount.create({
      data: {
        personId: person.id,
        username: username.toLowerCase(),
        email,
        passwordHash,
        status: 'Active',
        mustChangePassword: true,
        isProtected: true,
        activatedAt: new Date(),
        department: 'Executive Governance',
      },
    });

    const role = await prisma.role.findUnique({ where: { code: ActorCode.ACT_01 } });
    if (!role) throw new Error('Super administrator role (ACT-01) was not seeded.');

    await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
    await prisma.systemConfig.upsert({
      where: { key: 'iam.bootstrap_completed' },
      update: { valueJson: true, updatedByUserId: user.id },
      create: {
        key: 'iam.bootstrap_completed',
        valueJson: true,
        category: 'Security',
        updatedByUserId: user.id,
      },
    });

    console.log('Bootstrap administrator provisioned from environment. Password rotation required on first login.');
  } else {
    console.warn(
      'No BOOTSTRAP_ADMIN_USERNAME/BOOTSTRAP_ADMIN_PASSWORD supplied — no administrator account created.'
    );
  }

  console.log('Reference data seed complete. Zero demo personas or sample operational records created.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
