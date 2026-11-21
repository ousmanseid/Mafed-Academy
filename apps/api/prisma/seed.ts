/**
 * MAFED Academy SMIS — Master Database Seed Script
 * Policy D-62: Deterministic synthetic Ethiopian institutional data.
 * Zero real student, parent, or financial data committed (SC-30).
 */

import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { CORE_SEED_PERSONAS } from './seed-data/personas.js';
import {
  SEED_ROLES,
  SEED_PERMISSIONS,
  SEED_GRADES,
  SEED_STREAMS,
  SEED_DEPARTMENTS,
  SEED_SUBJECTS,
  SEED_CLASSROOMS,
} from './seed-data/master-data.js';
import {
  SEED_ACADEMIC_YEAR,
  SEED_TERMS,
  SEED_CAMPAIGN,
  SEED_FEE_VERSION,
} from './seed-data/sample-data.js';

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL || process.env.DATABASE_URL,
    },
  },
});

// Verified Argon2id hash for 'Mafed2026!Pass'
const DEFAULT_PASSWORD_HASH = '$argon2id$v=19$m=65536,t=3,p=4$CoxtOa4iCb3CBU0ENT3PRQ$ytKGvWCpal4lAT4l6AecKfGM8f5rTM/+V7JbPabbwxo';

async function main() {
  console.log('🌱 Starting MAFED Academy SMIS Database Seed...');

  // 1. Roles & Permissions (MOD-01)
  console.log('-> Seeding Roles and Permissions...');
  for (const role of SEED_ROLES) {
    await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name, authorityBoundary: role.authorityBoundary },
      create: role,
    });
  }

  for (const perm of SEED_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { description: perm.description },
      create: perm,
    });
  }

  // 2. Academic Structure (MOD-06)
  console.log('-> Seeding Academic Years, Grades and Streams...');
  const academicYear = await prisma.academicYear.upsert({
    where: { code: SEED_ACADEMIC_YEAR.code },
    update: {},
    create: SEED_ACADEMIC_YEAR,
  });

  const term1 = await prisma.term.upsert({
    where: {
      academicYearId_sequenceNo: {
        academicYearId: academicYear.id,
        sequenceNo: 1,
      },
    },
    update: {},
    create: {
      ...SEED_TERMS[0]!,
      academicYearId: academicYear.id,
    },
  });

  const gradesMap = new Map<number, string>();
  for (const g of SEED_GRADES) {
    let grade = await prisma.grade.findFirst({ where: { gradeNumber: g.gradeNumber } });
    if (!grade) {
      grade = await prisma.grade.create({ data: g });
    }
    gradesMap.set(g.gradeNumber, grade.id);
  }

  const streamsMap = new Map<string, string>();
  for (const s of SEED_STREAMS) {
    const stream = await prisma.stream.upsert({
      where: { code: s.code },
      update: {},
      create: s,
    });
    streamsMap.set(s.code, stream.id);

    // Bind streams to Grades 11 and 12 (TC-024)
    for (const gNum of [11, 12]) {
      const gId = gradesMap.get(gNum);
      if (gId) {
        await prisma.streamGrade.upsert({
          where: { streamId_gradeId: { streamId: stream.id, gradeId: gId } },
          update: {},
          create: { streamId: stream.id, gradeId: gId },
        });
      }
    }
  }

  // Departments & Subjects
  console.log('-> Seeding Departments and Subjects...');
  const deptsMap = new Map<string, string>();
  for (const d of SEED_DEPARTMENTS) {
    const dept = await prisma.department.upsert({
      where: { code: d.code },
      update: {},
      create: d,
    });
    deptsMap.set(d.code, dept.id);
  }

  for (const sub of SEED_SUBJECTS) {
    const deptId = deptsMap.get(sub.deptCode);
    if (deptId) {
      await prisma.subject.upsert({
        where: { code: sub.code },
        update: {},
        create: {
          departmentId: deptId,
          code: sub.code,
          name: sub.name,
        },
      });
    }
  }

  // Classrooms
  for (const room of SEED_CLASSROOMS) {
    await prisma.classroom.upsert({
      where: { roomCode: room.roomCode },
      update: {},
      create: room,
    });
  }

  // 3. Personas & User Accounts (ACT-01..ACT-15)
  console.log('-> Seeding Human Personas and User Accounts (15 Independent Actors)...');
  for (const p of CORE_SEED_PERSONAS) {
    let person = await prisma.person.findFirst({
      where: { primaryEmail: p.email },
    });
    if (!person) {
      person = await prisma.person.create({
        data: {
          firstName: p.firstName,
          middleName: p.middleName,
          lastName: p.lastName,
          gender: p.gender,
          dateOfBirth: new Date(p.dateOfBirth),
          primaryPhone: p.phone,
          primaryEmail: p.email,
          addressJson: { city: 'Addis Ababa', subcity: p.addressSubcity },
        },
      });
    }

    let passwordHash = DEFAULT_PASSWORD_HASH;
    if (p.initialPassword) {
      passwordHash = await argon2.hash(p.initialPassword, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 4,
      });
    }

    const user = await prisma.userAccount.upsert({
      where: { username: p.username },
      update: {
        email: p.email,
        phone: p.phone,
        passwordHash,
        status: 'Active',
      },
      create: {
        personId: person.id,
        username: p.username,
        email: p.email,
        phone: p.phone,
        passwordHash,
        status: 'Active',
      },
    });

    // Assign Role
    const role = await prisma.role.findUnique({ where: { code: p.roleCode } });
    if (role) {
      const existingUserRole = await prisma.userRole.findFirst({
        where: { userId: user.id, roleId: role.id },
      });
      if (!existingUserRole) {
        await prisma.userRole.create({
          data: {
            userId: user.id,
            roleId: role.id,
          },
        });
      }
    }
  }

  // 4. System Configuration Initial Baseline (BR-034)
  console.log('-> Seeding System Configuration (BR-034)...');
  const configs = [
    { key: 'school.name', value: 'MAFED Academy', category: 'General' },
    { key: 'school.city', value: 'Addis Ababa', category: 'General' },
    { key: 'finance.currency', value: 'ETB', category: 'Finance' },
    { key: 'finance.default_periods', value: 10, category: 'Finance' },
    { key: 'keleme.enabled', value: true, category: 'AI' },
    { key: 'student_services.library', value: true, category: 'Services' },
    { key: 'student_services.transport', value: true, category: 'Services' },
    { key: 'student_services.digital_id', value: true, category: 'Services' },
  ];

  for (const cfg of configs) {
    await prisma.systemConfig.upsert({
      where: { key: cfg.key },
      update: { valueJson: cfg.value },
      create: {
        key: cfg.key,
        valueJson: cfg.value,
        category: cfg.category,
      },
    });
  }

  console.log('✅ MAFED Academy SMIS Database Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
