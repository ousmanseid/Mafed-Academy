/**
 * Made-up school for the TEST COPY (scripts/test-copy.mjs). It refuses every other database.
 * All people are invented; the password below only works in the test copy on this computer.
 */
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(resolve(process.cwd(), 'package.json')); // runs in apps/api
const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');

export const TEST_PASSWORD = 'MafedTest2026!';
const date = (s) => new Date(`${s}T00:00:00.000Z`);

/** The year must exist before the reference data, which adds its courses. */
export async function seedYear(url) {
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    await prisma.academicYear.create({
      data: {
        code: '2026-2027', name: '2026/2027 Academic Year', startDate: date('2026-09-01'), endDate: date('2027-06-30'), isCurrent: true, status: 'Active',
        terms: { create: [
          { name: 'Semester 1', sequenceNo: 1, startDate: date('2026-09-01'), endDate: date('2027-01-30') },
          { name: 'Semester 2', sequenceNo: 2, startDate: date('2027-01-31'), endDate: date('2027-06-30') },
        ] },
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

export async function seedSchool(url) {
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const passwordHash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 });
    const by = async (model, key) => new Map((await prisma[model].findMany()).map((r) => [r[key], r.id]));
    const [roles, depts, subjects, grades, streams] = await Promise.all([by('role', 'code'), by('department', 'code'), by('subject', 'code'), by('grade', 'gradeNumber'), by('stream', 'code')]);
    const year = await prisma.academicYear.findFirstOrThrow({ where: { isCurrent: true }, include: { terms: { orderBy: { sequenceNo: 'asc' } } } });

    let n = 0;
    const person = async (username, firstName, lastName, role, extra = {}) => {
      n += 1;
      const contact = { phone: `09000000${String(n).padStart(2, '0')}`, email: `${username}@mafed.test` };
      const p = await prisma.person.create({
        data: { firstName, middleName: 'Test', lastName, gender: n % 2 ? 'Female' : 'Male', dateOfBirth: extra.born ?? date('1985-05-05'), primaryPhone: contact.phone, primaryEmail: contact.email },
      });
      const user = await prisma.userAccount.create({
        data: { personId: p.id, username, ...contact, passwordHash, status: 'Active', activatedAt: new Date(), isProtected: role === 'ACT-01', userRoles: { create: { roleId: roles.get(role) } } },
      });
      return { person: p.id, user: user.id };
    };
    const staff = async (username, firstName, lastName, role, jobTitle, dept) => {
      const who = await person(username, firstName, lastName, role);
      const e = await prisma.employee.create({ data: { personId: who.person, employeeCode: `TEST-${String(n).padStart(3, '0')}`, jobTitle, departmentId: dept ? depts.get(dept) : null, hireDate: date('2025-09-01') } });
      return { ...who, employee: e.id };
    };

    await staff('test.admin', 'Aster', 'Admin', 'ACT-01', 'Super Admin');
    const director = await staff('test.director', 'Dawit', 'Director', 'ACT-03', 'School Director');
    const registrar = await staff('test.registrar', 'Rahel', 'Registrar', 'ACT-04', 'Registrar');
    await staff('test.accountant', 'Abel', 'Accountant', 'ACT-07', 'Accountant');
    const mathTeacher = await staff('test.teacher.math', 'Meron', 'Teacher', 'ACT-08', 'Mathematics Teacher', 'MATH');
    const physicsTeacher = await staff('test.teacher.physics', 'Fikru', 'Teacher', 'ACT-08', 'Physics Teacher', 'NAT_SCI');
    const mathHead = await staff('test.head.math', 'Hana', 'Department', 'ACT-09', 'Head of Mathematics', 'MATH');
    const scienceHead = await staff('test.head.science', 'Samuel', 'Department', 'ACT-09', 'Head of Natural Sciences', 'NAT_SCI');
    const grade9Head = await staff('test.head.grade9', 'Genet', 'Grade', 'ACT-10', 'Head of Grade 9');
    const grade10Head = await staff('test.head.grade10', 'Tesfaye', 'Grade', 'ACT-10', 'Head of Grade 10');

    // Appointments run for ten years, so a tester can move through several school years.
    const term = { status: 'Active', startDate: date('2026-09-01'), endDate: date('2036-08-31'), approvedByUserId: director.user };
    await prisma.appointment.createMany({ data: [
      { employeeId: mathHead.employee, appointmentType: 'DepartmentHead', departmentId: depts.get('MATH'), ...term },
      { employeeId: scienceHead.employee, appointmentType: 'DepartmentHead', departmentId: depts.get('NAT_SCI'), ...term },
      { employeeId: grade9Head.employee, appointmentType: 'HeadOfGrade', gradeId: grades.get(9), ...term },
      { employeeId: grade10Head.employee, appointmentType: 'HeadOfGrade', gradeId: grades.get(10), ...term },
    ] });

    // Grade 9 keeps two courses, so entering a whole year of marks by hand stays short.
    const short = [subjects.get('MATH'), subjects.get('PHYS')];
    await prisma.curriculum.updateMany({ where: { academicYearId: year.id, gradeId: grades.get(9), subjectId: { notIn: short } }, data: { isActive: false } });
    const courses = async (g) => (await prisma.curriculum.findMany({ where: { academicYearId: year.id, gradeId: grades.get(g), isActive: true } })).map((c) => c.subjectId);
    for (const g of [9, 10, 11, 12]) {
      const taught = await prisma.curriculum.findMany({ where: { academicYearId: year.id, gradeId: grades.get(g) }, distinct: ['subjectId'], select: { subjectId: true } });
      await prisma.subjectGrade.createMany({ data: taught.map((c) => ({ subjectId: c.subjectId, gradeId: grades.get(g) })), skipDuplicates: true });
    }
    const section = async (g, name, stream) => (await prisma.section.create({ data: { academicYearId: year.id, gradeId: grades.get(g), streamId: stream ? streams.get(stream) : null, name, capacity: 40 } })).id;
    const s9 = await section(9, 'Section A');
    const s10 = await section(10, 'Section A');
    await section(11, 'Section A', 'NATURAL_SCIENCE');
    await section(11, 'Section B', 'SOCIAL_SCIENCE');
    await prisma.teacherAssignment.createMany({ data: [s9, s10].flatMap((sectionId) => [
      { academicYearId: year.id, sectionId, subjectId: subjects.get('MATH'), employeeId: mathTeacher.employee },
      { academicYearId: year.id, sectionId, subjectId: subjects.get('PHYS'), employeeId: physicsTeacher.employee },
    ]) });

    const student = async (username, firstName, g, sectionId, courseIds) => {
      const who = await person(username, firstName, 'Student', 'ACT-11', { born: date(g === 9 ? '2012-03-10' : '2011-03-10') });
      const s = await prisma.student.create({ data: { personId: who.person, studentCode: `TEST/${String(n).padStart(4, '0')}/26`, enrolledByUserId: registrar.user } });
      const e = await prisma.studentEnrollment.create({ data: { studentId: s.id, academicYearId: year.id, gradeId: grades.get(g), sectionId, status: 'Active', admissionSemester: 1, enrolledAt: date('2026-09-01') } });
      await prisma.studentCourseRegistration.createMany({ data: courseIds.flatMap((subjectId) => ['Semester 1', 'Semester 2'].map((semester) => ({ studentId: s.id, studentEnrollmentId: e.id, academicYearId: year.id, gradeId: grades.get(g), sectionId, subjectId, semester, registeredByUserId: registrar.user }))) });
      return { id: s.id, enrollment: e.id };
    };
    const courses9 = await courses(9);
    const courses10 = await courses(10);
    for (const [i, name] of ['Liya', 'Natnael', 'Sara'].entries()) await student(`test.grade9.${i + 1}`, name, 9, s9, courses9);
    const tenth = [];
    for (const [username, name, mark, math] of [
      ['test.grade10.pass1', 'Bethel', 86, 90],
      ['test.grade10.pass2', 'Yonas', 74, 68],
      ['test.grade10.pass3', 'Mahlet', 63, 58],
      ['test.grade10.fail1', 'Kidus', 61, 38],
      ['test.grade10.fail2', 'Eden', 42, 55],
    ]) tenth.push({ ...(await student(username, name, 10, s10, courses10)), mark, math });

    const guardianUser = await person('test.parent', 'Almaz', 'Parent', 'ACT-12');
    const guardian = await prisma.guardian.create({ data: { personId: guardianUser.person, preferredChannel: 'InApp' } });
    await prisma.parentStudentLink.create({ data: { guardianId: guardian.id, studentId: tenth[0].id, relationshipType: 'Mother', verificationStatus: 'Verified', academicAccess: true, financialAccess: true, notificationAccess: true, isPrimary: true, verifiedByUserId: registrar.user, verifiedAt: new Date() } });

    // Grade 9: both semesters open for marks. Grade 10: both semesters finished and published.
    const parts = [['Test', 20], ['Assignment', 20], ['Final Examination', 60]];
    for (const t of year.terms) {
      for (const g of [9, 10]) {
        const exam = await prisma.examination.create({ data: { academicYearId: year.id, termId: t.id, gradeId: grades.get(g), name: 'Mark Entry Period', examWindowStart: t.startDate, examWindowEnd: t.endDate, status: g === 9 ? 'Active' : 'Completed' } });
        const list = g === 9 ? courses9 : courses10;
        await prisma.assessmentComponent.createMany({ data: list.flatMap((subjectId) => parts.map(([name, max]) => ({ examinationId: exam.id, subjectId, name, maxScore: max, weightPercent: max }))) });
        const components = await prisma.assessmentComponent.findMany({ where: { examinationId: exam.id } });
        await prisma.assessmentEntryWindow.createMany({ data: ['test', 'assignment', 'final'].map((category) => ({ examinationId: exam.id, category, opensAt: date('2026-09-01'), closesAt: date(g === 9 ? '2036-08-31' : '2026-12-01'), isActive: g === 9 })) });
        if (g === 9) continue;
        const publication = await prisma.resultPublication.create({ data: { examinationId: exam.id, gradeId: grades.get(g), publishedByUserId: registrar.user } });
        await prisma.publishedResult.createMany({ data: tenth.flatMap((s) => list.map((subjectId, i) => {
          const score = subjectId === subjects.get('MATH') ? s.math : Math.max(0, Math.min(100, s.mark + ((i * 3) % 7) - 3 + t.sequenceNo));
          const snapshot = Object.fromEntries(components.filter((c) => c.subjectId === subjectId).map((c) => {
            const raw = Math.round(score * Number(c.maxScore)) / 100;
            return [c.id, { name: c.name, weight: Number(c.weightPercent), maxScore: Number(c.maxScore), rawScore: raw, weightedScore: raw }];
          }));
          return { resultPublicationId: publication.id, studentEnrollmentId: s.enrollment, subjectId, finalScore: score, componentSnapshotJson: snapshot };
        })) });
      }
    }
    await prisma.systemConfig.createMany({ data: [
      { key: 'iam.bootstrap_completed', valueJson: true, category: 'Security' },
      { key: 'academics.pass_mark', valueJson: 50, category: 'Academics' },
    ], skipDuplicates: true });
    return { yearId: year.id, gradeId: grades.get(10), userId: registrar.user };
  } finally {
    await prisma.$disconnect();
  }
}

/** One sign-in for each remaining staff role, so every dashboard can be opened. Adds only who is missing; returns how many. */
export async function seedMoreStaff(url) {
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const people = [
      ['test.office', 'Lidya', 'Office', 'ACT-02', 'Administrator'],
      ['test.admission', 'Yonas', 'Admission', 'ACT-05', 'Admission Officer'],
      ['test.hr', 'Selam', 'Personnel', 'ACT-06', 'HR Officer'],
      ['test.it', 'Biruk', 'Support', 'ACT-14', 'IT Support Officer'],
      ['test.board', 'Almaz', 'Board', 'ACT-15', 'School Board Member'],
    ];
    const known = new Set((await prisma.userAccount.findMany({ where: { username: { in: people.map((p) => p[0]) } }, select: { username: true } })).map((u) => u.username));
    const missing = people.filter((p) => !known.has(p[0]));
    if (!missing.length) return 0;
    const passwordHash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 });
    for (const [username, firstName, lastName, role, jobTitle] of missing) {
      const n = 100 + people.findIndex((p) => p[0] === username);
      const contact = { phone: `0900000${n}`, email: `${username}@mafed.test` };
      const { id: roleId } = await prisma.role.findUniqueOrThrow({ where: { code: role } });
      await prisma.$transaction(async (tx) => {
        const p = await tx.person.create({ data: { firstName, middleName: 'Test', lastName, gender: n % 2 ? 'Male' : 'Female', dateOfBirth: date('1985-05-05'), primaryPhone: contact.phone, primaryEmail: contact.email } });
        await tx.userAccount.create({ data: { personId: p.id, username, ...contact, passwordHash, status: 'Active', activatedAt: new Date(), userRoles: { create: { roleId } } } });
        await tx.employee.create({ data: { personId: p.id, employeeCode: `TEST-${n}`, jobTitle, hireDate: date('2025-09-01') } });
      });
    }
    return missing.length;
  } finally {
    await prisma.$disconnect();
  }
}

/** An approved tariff and one bill for each student. `bill` is Mafed's own billing function. Returns 0 when it exists. */
export async function seedFees(url, bill) {
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    if (await prisma.feeVersion.count()) return 0;
    const year = await prisma.academicYear.findFirstOrThrow({ where: { isCurrent: true } });
    const who = async (username) => (await prisma.userAccount.findUniqueOrThrow({ where: { username } })).id;
    await prisma.feeVersion.create({
      data: {
        academicYearId: year.id, versionNo: 1, name: 'Test fees 2026/2027', periodCount: 10, status: 'Active', effectiveFrom: date('2026-09-01'),
        proposedByUserId: await who('test.accountant'), approvedByUserId: await who('test.director'),
        feeItems: { create: [
          { category: 'Enrollment', description: 'Enrollment', amountEtb: 500, isRecurringPeriodized: false, dueDate: date('2026-09-30') },
          { category: 'Educational', description: 'School fee', amountEtb: 1000, isRecurringPeriodized: true, dueDate: date('2026-09-30') },
        ] },
      },
    });
    const enrollments = await prisma.studentEnrollment.findMany({ where: { academicYearId: year.id, status: 'Active' }, select: { id: true } });
    for (const { id } of enrollments) await prisma.$transaction((tx) => bill(tx, id), { timeout: 30_000 });
    return enrollments.length;
  } finally {
    await prisma.$disconnect();
  }
}
