import { ActorCode, getActorDisplayName } from '@mafed/shared';
import { z } from 'zod';
import type { PrismaService } from '../../database/prisma.service.js';
import type { StudentAcademicResultsService } from '../../portals/student-academic-results.service.js';
import type { TeacherOpsService } from '../../academic-ops/teacher-ops.service.js';
import type { LeadershipOpsService } from '../../academic-ops/leadership-ops.service.js';
import type { KelemeContextResolverService } from '../keleme-context-resolver.service.js';
import {
  ALL_STAFF_WITH_EMPLOYEES,
  type KelemeRegisteredTool,
} from '../keleme-tools.types.js';
import {
  callerRoleSet,
  DAY_NAMES,
  formatPersonName,
  isoDate,
  resolveActiveLeadershipAppointment,
  resolveAuthorizedStudent,
  round2,
  toNumber,
} from './tool-helpers.js';

export interface AcademicToolDeps {
  prisma: PrismaService;
  studentResults?: StudentAcademicResultsService;
  teacherOps?: TeacherOpsService;
  leadershipOps?: LeadershipOpsService;
  contextResolver: KelemeContextResolverService;
}

export function buildAcademicStudentTools(deps: AcademicToolDeps): KelemeRegisteredTool<any>[] {
  const { prisma, studentResults, teacherOps, leadershipOps, contextResolver } = deps;

  return [
    {
      name: 'get_my_profile_and_scope',
      description: 'Get the authenticated user profile, assigned roles, active appointments, student/guardian/employee linkage, and permitted navigation pages.',
      category: 'identity',
      mode: 'read',
      allowedActors: 'ALL_AUTHENTICATED',
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['my profile', 'my account', 'my role', 'my permission', 'my appointment', 'who am i', 'what can you do', 'where do i'],
      execute: async (_args, caller) => {
        const now = new Date();
        const user = caller.userId
          ? await prisma.userAccount.findUnique({
              where: { id: caller.userId },
              select: {
                id: true,
                username: true,
                email: true,
                status: true,
                department: true,
                person: {
                  select: {
                    firstName: true,
                    middleName: true,
                    lastName: true,
                    student: { select: { studentCode: true, currentLifecycleStatus: true } },
                    employee: {
                      select: {
                        employeeCode: true,
                        jobTitle: true,
                        employmentStatus: true,
                        departmentId: true,
                        appointments: {
                          where: { status: 'Active', startDate: { lte: now }, endDate: { gte: now } },
                          select: { appointmentType: true, departmentId: true, gradeId: true, startDate: true, endDate: true },
                        },
                      },
                    },
                    guardian: {
                      select: {
                        parentStudentLinks: {
                          where: { verificationStatus: 'Verified', isActive: true },
                          select: { studentId: true, relationshipType: true, academicAccess: true, financialAccess: true },
                        },
                      },
                    },
                  },
                },
              },
            })
          : null;

        const displayRole = getActorDisplayName(caller.actorCode);
        const nav = contextResolver.getPermittedNavigationGuide('where dashboard portal help', caller);
        const fullName = formatPersonName(user?.person) || user?.username || 'Authenticated User';

        return {
          ok: true,
          sourceLabel: 'User Identity & RBAC Session API',
          office: 'Identity & Access Management',
          observedAt: now.toISOString(),
          scope: `${displayRole} (${caller.actorCode})`,
          summary: [
            `Signed-in user: ${fullName} (${displayRole}).`,
            user?.person?.student ? `Student ID: ${user.person.student.studentCode} (${user.person.student.currentLifecycleStatus}).` : '',
            user?.person?.employee
              ? `Employee Code: ${user.person.employee.employeeCode}, Job Title: ${user.person.employee.jobTitle}, Appointments: ${user.person.employee.appointments.length}.`
              : '',
            user?.person?.guardian ? `Verified linked children: ${user.person.guardian.parentStudentLinks.length}.` : '',
          ]
            .filter(Boolean)
            .join(' '),
          data: {
            username: user?.username ?? null,
            email: user?.email ?? null,
            actorCode: caller.actorCode,
            actorTitle: displayRole,
            roles: caller.roles ?? [caller.actorCode],
            studentCode: user?.person?.student?.studentCode ?? null,
            employeeCode: user?.person?.employee?.employeeCode ?? null,
            appointments: user?.person?.employee?.appointments ?? [],
            verifiedChildrenCount: user?.person?.guardian?.parentStudentLinks.length ?? 0,
            permittedNavigation: nav,
          },
        };
      },
    },

    {
      name: 'list_verified_children',
      description: 'List linked children for the signed-in Parent/Guardian, clearly separating Verified links from Pending/Unverified links and showing per-child permissions.',
      category: 'guardian',
      mode: 'read',
      allowedActors: [ActorCode.ACT_12],
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['my child', 'my children', 'my ward', 'my son', 'my daughter', 'linked child', 'sibling'],
      execute: async (_args, caller) => {
        const guardian = await prisma.guardian.findFirst({
          where: caller.personId ? { personId: caller.personId } : { person: { userAccount: { id: caller.userId } } },
          include: {
            parentStudentLinks: {
              include: {
                student: {
                  select: {
                    id: true,
                    studentCode: true,
                    currentLifecycleStatus: true,
                    person: { select: { firstName: true, middleName: true, lastName: true } },
                    enrollments: {
                      orderBy: { enrolledAt: 'desc' },
                      take: 1,
                      select: { status: true, gradeId: true, sectionId: true, academicYearId: true },
                    },
                  },
                },
              },
              orderBy: { isPrimary: 'desc' },
            },
          },
        });

        const links = guardian?.parentStudentLinks ?? [];
        const gradeIds = [...new Set(links.map((l) => l.student.enrollments[0]?.gradeId).filter(Boolean) as string[])];
        const grades =
          gradeIds.length > 0
            ? await prisma.grade.findMany({
                where: { id: { in: gradeIds } },
                select: { id: true, name: true },
                take: 50,
              })
            : [];
        const gradeMap = new Map(grades.map((g) => [g.id, g.name]));

        const verified = links
          .filter((l) => l.verificationStatus === 'Verified' && l.isActive)
          .map((l) => {
            const latest = l.student.enrollments[0];
            return {
              studentId: l.student.id,
              studentCode: l.student.studentCode,
              studentName: formatPersonName(l.student.person),
              relationshipType: l.relationshipType,
              academicAccess: l.academicAccess,
              financialAccess: l.financialAccess,
              notificationAccess: l.notificationAccess,
              currentGrade: latest?.gradeId ? gradeMap.get(latest.gradeId) ?? null : null,
              enrollmentStatus: latest?.status ?? l.student.currentLifecycleStatus,
            };
          });

        const pendingLinks = links
          .filter((l) => l.verificationStatus !== 'Verified' || !l.isActive)
          .map((l) => ({
            relationshipType: l.relationshipType,
            verificationStatus: l.verificationStatus,
            isActive: l.isActive,
            note: 'Records withheld until Registrar verifies link.',
          }));

        return {
          ok: true,
          sourceLabel: 'Guardian-Student Verified Links API',
          office: 'Registrar & Parent Portal',
          observedAt: new Date().toISOString(),
          scope: 'Authenticated Guardian',
          summary:
            verified.length > 0
              ? `Verified linked children (${verified.length}): ${verified.map((c) => `${c.studentName} (${c.studentCode}, ${c.currentGrade || c.enrollmentStatus})`).join('; ')}.`
              : `No verified guardian-child links are active (${pendingLinks.length} pending/inactive link(s) awaiting Registrar verification).`,
          data: { verifiedChildren: verified, unverifiedLinksCount: pendingLinks.length, pendingLinks },
        };
      },
    },

    {
      name: 'get_my_student_overview',
      description: 'Get student profile, permanent Student ID, current academic-year enrollment, grade, stream, section, digital ID card status, and registered courses.',
      category: 'student',
      mode: 'read',
      allowedActors: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01],
      inputSchema: z.object({
        childOrStudentId: z.string().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          childOrStudentId: { type: 'string', description: 'Optional verified child student ID or student code (parents/staff only).' },
        },
      },
      triggerKeywords: ['my profile', 'my section', 'my grade level', 'my stream', 'registered course', 'my enrollment', 'student id', 'digital id'],
      execute: async (args, caller) => {
        const target = await resolveAuthorizedStudent(prisma, caller, args.childOrStudentId, 'any');
        if (!target.ok || !target.studentId) {
          return {
            ok: false,
            sourceLabel: 'Student Enrollment API',
            office: 'Registrar Office',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: target.error || 'Access denied.',
            deniedReason: target.error,
          };
        }

        const enrollments = await prisma.studentEnrollment.findMany({
          where: { studentId: target.studentId },
          orderBy: { enrolledAt: 'desc' },
          take: 5,
        });
        const current = enrollments.find((e) => ['Active', 'Repeating'].includes(e.status)) || enrollments[0] || null;
        if (!current) {
          return {
            ok: true,
            sourceLabel: 'Student Enrollment API',
            office: 'Registrar Office',
            observedAt: new Date().toISOString(),
            scope: target.scope || target.studentCode || 'Student',
            summary: `Student ${target.studentCode} has no active academic-year enrollment record yet.`,
            data: { studentCode: target.studentCode, enrollment: null, courses: [] },
          };
        }

        const [year, grade, section, stream, courses, idCard] = await Promise.all([
          prisma.academicYear.findUnique({ where: { id: current.academicYearId }, select: { code: true, name: true } }),
          prisma.grade.findUnique({ where: { id: current.gradeId }, select: { name: true, gradeNumber: true } }),
          current.sectionId ? prisma.section.findUnique({ where: { id: current.sectionId }, select: { name: true } }) : Promise.resolve(null),
          current.streamId ? prisma.stream.findUnique({ where: { id: current.streamId }, select: { name: true } }) : Promise.resolve(null),
          prisma.studentCourseRegistration.findMany({
            where: { studentEnrollmentId: current.id, status: { not: 'Dropped' } },
            include: { subject: { select: { code: true, name: true } } },
            take: 30,
          }),
          prisma.digitalIdCard.findFirst({
            where: { studentEnrollmentId: current.id },
            orderBy: { issuedAt: 'desc' },
            select: { cardSerial: true, status: true, validUntil: true },
          }),
        ]);

        const uniqueCourses = Array.from(new Set(courses.map((c) => `${c.subject.code} ${c.subject.name}`)));

        return {
          ok: true,
          sourceLabel: 'Student Enrollment & Course Registration API',
          office: 'Registrar Office',
          observedAt: new Date().toISOString(),
          scope: `${target.scope || target.studentCode} (${year?.name || year?.code || 'Current Year'})`,
          summary: [
            `${target.studentName} (${target.studentCode}): ${grade?.name || 'Grade'}`,
            section ? `Section ${section.name}` : 'Section unassigned',
            stream ? `(${stream.name} stream)` : '',
            `Status: ${current.status}.`,
            `Registered courses (${uniqueCourses.length}): ${uniqueCourses.slice(0, 12).join(', ') || 'None'}.`,
            idCard ? `Digital ID ${idCard.cardSerial}: ${idCard.status}.` : '',
          ]
            .filter(Boolean)
            .join(' '),
          data: {
            studentCode: target.studentCode,
            studentName: target.studentName,
            academicYear: year?.name || year?.code || null,
            grade: grade?.name || null,
            stream: stream?.name || null,
            section: section?.name || null,
            enrollmentStatus: current.status,
            pathway: current.pathway,
            registeredCourses: uniqueCourses,
            digitalIdCard: idCard,
          },
        };
      },
    },

    {
      name: 'get_my_timetable',
      description: 'Retrieve published timetable schedule for the signed-in student, verified child, or assigned teacher.',
      category: 'academics',
      mode: 'read',
      allowedActors: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
      inputSchema: z.object({
        childOrStudentId: z.string().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          childOrStudentId: { type: 'string', description: 'Optional verified child student ID for Parent callers.' },
        },
      },
      triggerKeywords: ['my timetable', 'my schedule', 'class schedule', 'periods today', 'classroom'],
      execute: async (args, caller) => {
        const roles = callerRoleSet(caller);
        if (roles.has(ActorCode.ACT_08) || roles.has(ActorCode.ACT_09) || roles.has(ActorCode.ACT_10)) {
          if (!caller.employeeId && !caller.personId) {
            return {
              ok: false,
              sourceLabel: 'Teacher Timetable API',
              office: 'Academic Operations',
              observedAt: new Date().toISOString(),
              scope: 'Teacher',
              summary: 'No linked employee record found for your teacher account.',
            };
          }
          const emp = caller.employeeId
            ? { id: caller.employeeId }
            : await prisma.employee.findUnique({ where: { personId: caller.personId! }, select: { id: true } });
          if (!emp) {
            return {
              ok: false,
              sourceLabel: 'Teacher Timetable API',
              office: 'Academic Operations',
              observedAt: new Date().toISOString(),
              scope: 'Teacher',
              summary: 'No employee profile linked to this account.',
            };
          }
          const slots = await prisma.timetableSlot.findMany({
            where: { teacherEmployeeId: emp.id, timetable: { status: 'Published' } },
            include: {
              subject: { select: { name: true, code: true } },
              section: { include: { grade: { select: { name: true } } } },
              classroom: { select: { roomCode: true, building: true } },
            },
            orderBy: [{ dayOfWeek: 'asc' }, { periodNo: 'asc' }],
            take: 100,
          });
          const formatted = slots.map((s) => ({
            day: DAY_NAMES[s.dayOfWeek] || String(s.dayOfWeek),
            periodNo: s.periodNo,
            subject: s.subject.name,
            classSection: `${s.section.grade?.name || ''} ${s.section.name}`.trim(),
            room: s.classroom.roomCode,
          }));
          return {
            ok: true,
            sourceLabel: 'Teacher Published Timetable API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: `Teacher Schedule (${slots.length} slots)`,
            summary:
              formatted.length > 0
                ? `Published teaching schedule (${formatted.length} weekly slots): ${formatted.slice(0, 12).map((x) => `${x.day} P${x.periodNo}: ${x.subject} (${x.classSection}, Room ${x.room})`).join('; ')}.`
                : 'No published teaching timetable slots are currently assigned to your account.',
            data: formatted,
          };
        }

        const target = await resolveAuthorizedStudent(prisma, caller, args.childOrStudentId, 'academic');
        if (!target.ok || !target.studentId) {
          return {
            ok: false,
            sourceLabel: 'Student Timetable API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: target.error || 'Access denied.',
            deniedReason: target.error,
          };
        }

        const enrollment = await prisma.studentEnrollment.findFirst({
          where: { studentId: target.studentId, status: { in: ['Active', 'Repeating'] } },
          orderBy: { enrolledAt: 'desc' },
          select: { id: true, sectionId: true },
        });
        if (!enrollment?.sectionId) {
          return {
            ok: true,
            sourceLabel: 'Student Timetable API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: target.scope || 'Student',
            summary: 'No active section assignment exists for this student yet, so no timetable is published.',
            data: [],
          };
        }

        const slots = await prisma.timetableSlot.findMany({
          where: { sectionId: enrollment.sectionId, timetable: { status: 'Published' } },
          include: {
            subject: { select: { name: true, code: true } },
            classroom: { select: { roomCode: true } },
          },
          orderBy: [{ dayOfWeek: 'asc' }, { periodNo: 'asc' }],
          take: 100,
        });
        const formatted = slots.map((s) => ({
          day: DAY_NAMES[s.dayOfWeek] || String(s.dayOfWeek),
          periodNo: s.periodNo,
          subject: s.subject.name,
          room: s.classroom.roomCode,
        }));
        return {
          ok: true,
          sourceLabel: 'Student Published Timetable API',
          office: 'Academic Operations',
          observedAt: new Date().toISOString(),
          scope: target.scope || 'Student',
          summary:
            formatted.length > 0
              ? `Published class timetable (${formatted.length} weekly slots): ${formatted.slice(0, 12).map((x) => `${x.day} P${x.periodNo}: ${x.subject} (Room ${x.room})`).join('; ')}.`
              : 'No published timetable is available yet for this section.',
          data: formatted,
        };
      },
    },

    {
      name: 'get_my_assignments_and_attendance',
      description: 'Get active coursework assignments, submission statuses, and recent attendance records & absence summary for signed-in student or verified guardian child.',
      category: 'student',
      mode: 'read',
      allowedActors: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_01],
      inputSchema: z.object({
        childOrStudentId: z.string().optional(),
        daysBack: z.number().int().min(7).max(365).optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          childOrStudentId: { type: 'string', description: 'Optional verified child student ID.' },
          daysBack: { type: 'number', description: 'Lookback window in days for attendance summary (default 90).' },
        },
      },
      triggerKeywords: ['my attendance', 'absent', 'tardy', 'late', 'my assignment', 'my homework', 'submission', 'missing work'],
      execute: async (args, caller) => {
        const target = await resolveAuthorizedStudent(prisma, caller, args.childOrStudentId, 'academic');
        if (!target.ok || !target.studentId) {
          return {
            ok: false,
            sourceLabel: 'Attendance & Assignments API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: target.error || 'Access denied.',
            deniedReason: target.error,
          };
        }

        const enrollment = await prisma.studentEnrollment.findFirst({
          where: { studentId: target.studentId, status: { in: ['Active', 'Repeating'] } },
          orderBy: { enrolledAt: 'desc' },
          select: { id: true, sectionId: true, academicYearId: true },
        });
        if (!enrollment) {
          return {
            ok: true,
            sourceLabel: 'Attendance & Assignments API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: target.scope || 'Student',
            summary: 'No active enrollment exists for this student.',
            data: { attendance: null, assignments: [] },
          };
        }

        const days = args.daysBack ?? 90;
        const sinceDate = new Date(Date.now() - days * 86400_000);

        const [attendanceRows, assignments] = await Promise.all([
          prisma.attendanceRecord.findMany({
            where: { studentEnrollmentId: enrollment.id, attendanceDate: { gte: sinceDate } },
            orderBy: { attendanceDate: 'desc' },
            take: 250,
            select: { status: true, attendanceDate: true, periodNo: true },
          }),
          enrollment.sectionId
            ? prisma.assignment.findMany({
                where: { teacherAssignment: { sectionId: enrollment.sectionId, academicYearId: enrollment.academicYearId } },
                include: {
                  teacherAssignment: { select: { subjectId: true } },
                  assignmentSubmissions: {
                    where: { studentEnrollmentId: enrollment.id },
                    orderBy: { versionNo: 'desc' },
                    take: 1,
                    select: { submittedAt: true, isLate: true, versionNo: true },
                  },
                },
                orderBy: { dueAt: 'desc' },
                take: 20,
              })
            : Promise.resolve([]),
        ]);

        const assignSubjectIds = [...new Set(assignments.map((a) => a.teacherAssignment.subjectId))];
        const assignSubjects = assignSubjectIds.length
          ? await prisma.subject.findMany({
              where: { id: { in: assignSubjectIds } },
              select: { id: true, name: true },
              take: 100,
            })
          : [];
        const assignSubjMap = new Map(assignSubjects.map((s) => [s.id, s.name]));

        const present = attendanceRows.filter((r) => r.status === 'Present').length;
        const absentUnexcused = attendanceRows.filter((r) => r.status === 'AbsentUnexcused').length;
        const absentExcused = attendanceRows.filter((r) => r.status === 'AbsentExcused').length;
        const late = attendanceRows.filter((r) => r.status === 'Late').length;
        const totalAtt = attendanceRows.length;
        const attendanceRatePercent = totalAtt > 0 ? round2(((present + late) / totalAtt) * 100) : null;

        const assignmentSummaries = assignments.map((a) => ({
          title: a.title,
          subject: assignSubjMap.get(a.teacherAssignment.subjectId) || 'Course',
          dueAt: isoDate(a.dueAt),
          maxScore: toNumber(a.maxScore),
          submitted: a.assignmentSubmissions.length > 0,
          isLate: a.assignmentSubmissions[0]?.isLate ?? false,
        }));

        return {
          ok: true,
          sourceLabel: 'Attendance & Coursework API',
          office: 'Academic Operations',
          observedAt: new Date().toISOString(),
          scope: `${target.scope || target.studentCode} (last ${days} days)`,
          summary: [
            `Attendance over last ${days} days (${totalAtt} records): Present=${present}, Excused Absent=${absentExcused}, Unexcused Absent=${absentUnexcused}, Late=${late}${attendanceRatePercent !== null ? `, Attendance Rate=${attendanceRatePercent}%` : ''}.`,
            `Active assignments (${assignmentSummaries.length}): ${assignmentSummaries.filter((a) => !a.submitted).length} awaiting submission.`,
          ].join(' '),
          data: {
            attendance: { totalRecords: totalAtt, present, absentExcused, absentUnexcused, late, attendanceRatePercent },
            assignments: assignmentSummaries,
          },
        };
      },
    },

    {
      name: 'get_published_semester_results',
      description:
        'Retrieve officially published semester results with Test, Assignment, Final Examination (/60), Total, and overall semester rank. Never exposes unapproved marks, letter grades, or subject ranks.',
      category: 'results',
      mode: 'read',
      allowedActors: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01],
      inputSchema: z.object({
        childOrStudentId: z.string().optional(),
        semester: z.enum(['1', '2']).optional(),
        academicYearId: z.string().uuid().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          childOrStudentId: { type: 'string', description: 'Optional verified child student ID or student code.' },
          semester: { type: 'string', enum: ['1', '2'], description: 'Semester 1 or 2.' },
          academicYearId: { type: 'string', description: 'Optional academic year UUID.' },
        },
      },
      triggerKeywords: ['my rank', 'semester rank', 'my result', 'my mark', 'my grade', 'my score', 'report card', 'published result', 'final exam'],
      execute: async (args, caller) => {
        const target = await resolveAuthorizedStudent(prisma, caller, args.childOrStudentId, 'academic');
        if (!target.ok || !target.studentId) {
          return {
            ok: false,
            sourceLabel: 'Published Results API',
            office: 'Registrar & Examinations Office',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: target.error || 'Access denied.',
            deniedReason: target.error,
          };
        }

        if (!studentResults) {
          return {
            ok: false,
            sourceLabel: 'Published Results API',
            office: 'Registrar & Examinations Office',
            observedAt: new Date().toISOString(),
            scope: target.scope || 'Student',
            summary: 'Published results service is unavailable right now.',
            error: 'RESULTS_SERVICE_UNAVAILABLE',
          };
        }

        const data = await studentResults.getSemesterResults(target.studentId, {
          semester: args.semester,
          academicYearId: args.academicYearId,
        });

        const summary = data.summary;
        const courses = (data.courses ?? []).map((c: any) => ({
          subjectName: c.subjectName,
          courseCode: c.courseCode,
          published: c.published,
          testScore: c.test,
          assignmentScore: c.assignment,
          finalExamScoreOutOf60: c.finalExam,
          totalScore: c.total,
          maxTotal: c.maxTotal,
          // Strictly NO letterGrade and NO subjectRank per PDF Section 8!
        }));

        const publishedCount = courses.filter((c) => c.published).length;
        const rankText = summary?.overallRank
          ? `Overall Semester Rank: #${summary.overallRank} out of ${summary.rankedStudents} students in ${summary.rankingScope}`
          : 'Overall Semester Rank: Pending full semester result publication';

        return {
          ok: true,
          sourceLabel: 'Published Semester Results API (Registrar-Verified)',
          office: 'Registrar & Examinations Office',
          observedAt: new Date().toISOString(),
          scope: `${target.scope || target.studentCode} · ${data.selection?.academicYear || ''} ${data.selection?.semester || ''}`.trim(),
          summary:
            publishedCount > 0
              ? `Published ${data.selection?.semester} results (${publishedCount}/${courses.length} subjects): Semester Average=${summary?.semesterAverage ?? 'Pending'}%, Total Marks=${summary?.totalMarksObtained ?? 'N/A'}/${summary?.maximumPossibleMarks ?? 'N/A'}, ${rankText}.`
              : `No Registrar-published results are released yet for ${data.selection?.semester || 'this semester'}. Marks still in Teacher/Department Head/Head of Grade review cannot be displayed prior to publication.`,
          unresolved:
            courses.some((c: any) => c.published && c.testScore === null && c.finalExamScoreOutOf60 === null)
              ? 'Component split details for some subjects must be verified in official AssessmentComponent policy.'
              : undefined,
          data: {
            selection: data.selection,
            summary: summary
              ? {
                  academicYear: summary.academicYear,
                  semester: summary.semester,
                  totalSubjects: summary.totalSubjects,
                  publishedSubjects: summary.publishedSubjects,
                  totalMarksObtained: summary.totalMarksObtained,
                  maximumPossibleMarks: summary.maximumPossibleMarks,
                  semesterAverage: summary.semesterAverage,
                  overallSemesterRank: summary.overallRank,
                  rankedCohortSize: summary.rankedStudents,
                  rankingScope: summary.rankingScope,
                }
              : null,
            courses,
            assessmentPolicyConstraints: {
              letterGradesAllowed: false,
              subjectRanksAllowed: false,
              components: ['Test', 'Assignment', 'Final Examination (/60)'],
            },
          },
        };
      },
    },

    {
      name: 'analyze_student_semester_trends',
      description: 'Compare a student or verified child across Semester 1, Semester 2, and prior years to highlight performance trends and subjects with declining scores.',
      category: 'analytics',
      mode: 'read',
      allowedActors: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01],
      inputSchema: z.object({
        childOrStudentId: z.string().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          childOrStudentId: { type: 'string', description: 'Optional verified child student ID or student code.' },
        },
      },
      triggerKeywords: ['compare semester', 'performance trend', 'declining', 'improve', 'academic progress', 'semester 1 vs semester 2'],
      execute: async (args, caller) => {
        const target = await resolveAuthorizedStudent(prisma, caller, args.childOrStudentId, 'academic');
        if (!target.ok || !target.studentId || !studentResults) {
          return {
            ok: false,
            sourceLabel: 'Student Performance Trend Analytics',
            office: 'Academics & Registrar',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: target.error || 'Student performance data unavailable.',
            deniedReason: target.error,
          };
        }

        const [s1, s2] = await Promise.all([
          studentResults.getSemesterResults(target.studentId, { semester: '1' }),
          studentResults.getSemesterResults(target.studentId, { semester: '2' }),
        ]);

        const s2Map = new Map((s2.courses ?? []).map((c: any) => [c.subjectId, c]));
        const comparisons: Array<{ subject: string; semester1: number | null; semester2: number | null; delta: number | null }> = [];
        const declining: Array<{ subject: string; dropPoints: number }> = [];

        for (const c1 of s1.courses ?? []) {
          const c2: any = s2Map.get(c1.subjectId);
          const v1 = typeof c1.total === 'number' ? c1.total : null;
          const v2 = typeof c2?.total === 'number' ? c2.total : null;
          const delta = v1 !== null && v2 !== null ? round2(v2 - v1) : null;
          comparisons.push({ subject: c1.subjectName, semester1: v1, semester2: v2, delta });
          if (delta !== null && delta <= -8) {
            declining.push({ subject: c1.subjectName, dropPoints: Math.abs(delta) });
          }
        }

        return {
          ok: true,
          sourceLabel: 'Student Cross-Semester Comparison Analytics',
          office: 'Registrar & Academics',
          observedAt: new Date().toISOString(),
          scope: `${target.scope || target.studentCode} (${s1.selection?.academicYear || 'Current Academic Year'})`,
          summary: [
            `Semester 1 Average: ${s1.summary?.semesterAverage ?? 'Pending'}% (Rank: ${s1.summary?.overallRank ?? 'Pending'}).`,
            `Semester 2 Average: ${s2.summary?.semesterAverage ?? 'Pending'}% (Rank: ${s2.summary?.overallRank ?? 'Pending'}).`,
            declining.length > 0
              ? `Subjects with >= 8 point decline: ${declining.map((d) => `${d.subject} (-${d.dropPoints} pts)`).join(', ')}.`
              : 'No published subject declines >= 8 points detected between completed semesters.',
          ].join(' '),
          data: {
            semester1Summary: {
              average: s1.summary?.semesterAverage ?? null,
              overallRank: s1.summary?.overallRank ?? null,
            },
            semester2Summary: {
              average: s2.summary?.semesterAverage ?? null,
              overallRank: s2.summary?.overallRank ?? null,
            },
            subjectComparisons: comparisons,
            decliningSubjects: declining,
          },
        };
      },
    },

    {
      name: 'get_teacher_classes_and_workload',
      description: 'Retrieve the signed-in teacher assigned classes, subjects, student roster counts, pending attendance, and pending mark submissions strictly within assigned classes.',
      category: 'academics',
      mode: 'read',
      allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
      inputSchema: z.object({
        includeAssignedRosterSummary: z.boolean().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          includeAssignedRosterSummary: { type: 'boolean', description: 'Include assigned section student counts and roster names.' },
        },
      },
      triggerKeywords: ['my classes', 'my students', 'assigned class', 'my workload', 'my gradebook', 'ungraded', 'pending marks', 'teacher overview'],
      execute: async (args, caller) => {
        if (!caller.personId && !caller.employeeId) {
          return {
            ok: false,
            sourceLabel: 'Teacher Workspace API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: 'Teacher',
            summary: 'Employee identity could not be resolved for this account.',
          };
        }

        const employee = await prisma.employee.findFirst({
          where: caller.employeeId ? { id: caller.employeeId } : { personId: caller.personId! },
          include: { person: { select: { firstName: true, middleName: true, lastName: true } } },
        });
        if (!employee) {
          return {
            ok: false,
            sourceLabel: 'Teacher Workspace API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: 'Teacher',
            summary: 'No employee profile is linked to your account.',
          };
        }

        const assignments = await prisma.teacherAssignment.findMany({
          where: { employeeId: employee.id, isActive: true },
          take: 100,
        });

        if (assignments.length === 0) {
          return {
            ok: true,
            sourceLabel: 'Teacher Assignments API',
            office: 'Academic Operations',
            observedAt: new Date().toISOString(),
            scope: `Teacher ${employee.employeeCode}`,
            summary:
              'Your account is active. You are waiting for your Department Head to assign your grade and section. Your classes and student information will appear here after assignment.',
            data: { awaitingAssignment: true, employeeCode: employee.employeeCode, assignedClasses: [] },
          };
        }

        const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
        const yearIds = [...new Set(assignments.map((a) => a.academicYearId))];
        const subjectIds = [...new Set(assignments.map((a) => a.subjectId))];
        const [sections, years, subjects, enrollments, pendingSubmissions] = await Promise.all([
          prisma.section.findMany({
            where: { id: { in: sectionIds } },
            include: { grade: { select: { name: true } }, stream: { select: { name: true } } },
            take: 100,
          }),
          prisma.academicYear.findMany({
            where: { id: { in: yearIds } },
            select: { id: true, name: true, code: true },
            take: 25,
          }),
          prisma.subject.findMany({
            where: { id: { in: subjectIds } },
            select: { id: true, code: true, name: true },
            take: 100,
          }),
          prisma.studentEnrollment.findMany({
            where: { sectionId: { in: sectionIds }, academicYearId: { in: yearIds }, status: { in: ['Active', 'Repeating'] } },
            select: {
              id: true,
              sectionId: true,
              student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
            },
            take: 300,
          }),
          caller.userId
            ? prisma.markSubmission.findMany({
                where: { submittedByUserId: caller.userId, status: { in: ['Draft', 'ReturnedToTeacher', 'Submitted'] } },
                select: { status: true, sectionId: true, subjectId: true },
                take: 100,
              })
            : Promise.resolve([]),
        ]);

        const secMap = new Map(sections.map((s) => [s.id, s]));
        const yearMap = new Map(years.map((y) => [y.id, y]));
        const subjectMap = new Map(subjects.map((s) => [s.id, s]));

        const classes = assignments.map((a) => {
          const sec = secMap.get(a.sectionId);
          const yr = yearMap.get(a.academicYearId);
          const subj = subjectMap.get(a.subjectId);
          const classStudents = enrollments.filter((e) => e.sectionId === a.sectionId);
          return {
            academicYear: yr?.name || yr?.code || '',
            grade: sec?.grade?.name || '',
            section: sec?.name || '',
            stream: sec?.stream?.name || null,
            subject: subj ? `${subj.name} (${subj.code})` : a.subjectId,
            role: a.assignmentRole,
            enrolledStudentsCount: classStudents.length,
            students: args.includeAssignedRosterSummary
              ? classStudents.slice(0, 45).map((s) => ({
                  studentCode: s.student.studentCode,
                  name: formatPersonName(s.student.person),
                }))
              : undefined,
          };
        });

        let overviewMetrics: any = null;
        if (teacherOps && caller.userId && caller.personId) {
          try {
            const ov: any = await teacherOps.getOverview({
              userId: caller.userId,
              personId: caller.personId,
              actorCode: caller.actorCode as ActorCode,
            } as any);
            overviewMetrics = ov?.metrics ?? null;
          } catch {
            // Optional supplemental KPI
          }
        }

        return {
          ok: true,
          sourceLabel: 'Teacher Workspace & Class Roster API (Assigned Scope Only)',
          office: 'Academic Operations',
          observedAt: new Date().toISOString(),
          scope: `Teacher ${formatPersonName(employee.person)} (${employee.employeeCode})`,
          summary: `Active teaching assignments (${classes.length}): ${classes.map((c) => `${c.subject} in ${c.grade} ${c.section} (${c.enrolledStudentsCount} students)`).join('; ')}. Pending/returned mark packages: ${pendingSubmissions.length}.`,
          data: { awaitingAssignment: false, employeeCode: employee.employeeCode, metrics: overviewMetrics, assignedClasses: classes, pendingSubmissions },
        };
      },
    },

    {
      name: 'get_department_head_analytics',
      description: 'Retrieve department-scoped teacher coverage, pending mark moderation packages, and unassigned faculty/classes for an active Department Head appointment.',
      category: 'academics',
      mode: 'read',
      allowedActors: [ActorCode.ACT_09],
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['department', 'moderation', 'subject coverage', 'faculty coverage', 'unassigned teacher', 'department marks'],
      execute: async (_args, caller) => {
        const appt = await resolveActiveLeadershipAppointment(prisma, caller, 'DepartmentHead');
        if (!appt || !appt.departmentId) {
          return {
            ok: false,
            sourceLabel: 'Department Head Governance API',
            office: 'Department Head',
            observedAt: new Date().toISOString(),
            scope: 'Appointment Required (IC-11)',
            summary: 'No active, non-expired Department Head appointment was found on your account.',
            deniedReason: 'APPOINTMENT_EXPIRED_OR_INACTIVE',
          };
        }

        const [dept, subjects, activeYear] = await Promise.all([
          prisma.department.findUnique({ where: { id: appt.departmentId }, select: { id: true, code: true, name: true } }),
          prisma.subject.findMany({
            where: { departmentId: appt.departmentId, isActive: true },
            select: { id: true, code: true, name: true },
            take: 100,
          }),
          prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true, name: true } }),
        ]);

        const subjectIds = subjects.map((s) => s.id);
        const [assignments, pendingMods, deptEmployees] = await Promise.all([
          subjectIds.length > 0
            ? prisma.teacherAssignment.findMany({
                where: { subjectId: { in: subjectIds }, isActive: true, ...(activeYear ? { academicYearId: activeYear.id } : {}) },
                select: { employeeId: true, subjectId: true, sectionId: true },
                take: 200,
              })
            : Promise.resolve([]),
          subjectIds.length > 0
            ? prisma.markSubmission.findMany({
                where: {
                  subjectId: { in: subjectIds },
                  status: { in: ['Submitted', 'ReturnedToDeptHead'] },
                  ...(activeYear ? { examination: { academicYearId: activeYear.id } } : {}),
                },
                select: { id: true, status: true, subjectId: true, sectionId: true, submittedAt: true },
                take: 200,
              })
            : Promise.resolve([]),
          prisma.employee.findMany({
            where: { departmentId: appt.departmentId, employmentStatus: 'Active' },
            select: { id: true, employeeCode: true, jobTitle: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
            take: 200,
          }),
        ]);

        const assignedEmpIds = new Set(assignments.map((a) => a.employeeId));
        const unassignedFaculty = deptEmployees.filter((e) => !assignedEmpIds.has(e.id));

        let fullOverview: any = null;
        if (leadershipOps && caller.userId && caller.personId) {
          try {
            fullOverview = await leadershipOps.getDeptHeadOverview({
              userId: caller.userId,
              personId: caller.personId,
              actorCode: ActorCode.ACT_09,
            } as any);
          } catch {
            // Optional supplemental stats
          }
        }

        return {
          ok: true,
          sourceLabel: 'Department Head Overview & Coverage API',
          office: 'Department Head',
          observedAt: new Date().toISOString(),
          scope: `Department: ${dept?.name || appt.departmentId} (${activeYear?.name || 'Current Year'})`,
          summary: `Department ${dept?.name || ''} (${subjects.length} active subjects): ${pendingMods.length} mark submission package(s) awaiting moderation; ${assignments.length} active section-subject assignments; ${unassignedFaculty.length} unassigned faculty member(s).`,
          data: {
            department: dept,
            subjects,
            pendingMarkModerationCount: pendingMods.length,
            activeAssignmentsCount: assignments.length,
            unassignedFaculty: unassignedFaculty.map((f) => ({ employeeCode: f.employeeCode, name: formatPersonName(f.person), jobTitle: f.jobTitle })),
            metrics: fullOverview?.metrics ?? null,
          },
        };
      },
    },

    {
      name: 'get_head_of_grade_analytics',
      description: 'Retrieve grade-scoped section capacity, teacher coverage, pending grade mark packages, probation cases, and disciplinary counts for an active Head of Grade appointment.',
      category: 'academics',
      mode: 'read',
      allowedActors: [ActorCode.ACT_10],
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['head of grade', 'grade package', 'probation', 'grade coverage', 'section balance', 'disciplinary'],
      execute: async (_args, caller) => {
        const appt = await resolveActiveLeadershipAppointment(prisma, caller, 'HeadOfGrade');
        if (!appt || !appt.gradeId) {
          return {
            ok: false,
            sourceLabel: 'Head of Grade Overview API',
            office: 'Head of Grade',
            observedAt: new Date().toISOString(),
            scope: 'Appointment Required (IC-11)',
            summary: 'No active, non-expired Head of Grade appointment was found on your account.',
            deniedReason: 'APPOINTMENT_EXPIRED_OR_INACTIVE',
          };
        }

        const [grade, activeYear, sections, pendingPackages, probationCases] = await Promise.all([
          prisma.grade.findUnique({ where: { id: appt.gradeId }, select: { id: true, name: true, gradeNumber: true } }),
          prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true, name: true } }),
          prisma.section.findMany({
            where: { gradeId: appt.gradeId, academicYear: { isCurrent: true }, isActive: true },
            select: { id: true, name: true, capacity: true },
            take: 100,
          }),
          prisma.markSubmission.findMany({
            where: {
              status: 'SubjectApproved',
              section: { gradeId: appt.gradeId, academicYear: { isCurrent: true } },
            },
            select: { id: true, sectionId: true, subjectId: true },
            take: 200,
          }),
          prisma.academicProbationCase.findMany({
            where: { gradeId: appt.gradeId, status: 'Active' },
            select: { id: true, triggerReason: true, averageScore: true, absencePercent: true },
            take: 200,
          }),
        ]);

        let overview: any = null;
        if (leadershipOps && caller.userId && caller.personId) {
          try {
            overview = await leadershipOps.getGradeHeadOverview({
              userId: caller.userId,
              personId: caller.personId,
              actorCode: ActorCode.ACT_10,
            } as any);
          } catch {
            // Optional fallback
          }
        }

        return {
          ok: true,
          sourceLabel: 'Head of Grade Overview API',
          office: 'Head of Grade',
          observedAt: new Date().toISOString(),
          scope: `${grade?.name || 'Appointed Grade'} (${activeYear?.name || 'Current Year'})`,
          summary: `${grade?.name || 'Grade'}: ${sections.length} active section(s), ${pendingPackages.length} SubjectApproved mark package(s) awaiting Head of Grade review, ${probationCases.length} active academic probation case(s).`,
          data: {
            grade,
            sectionsCount: sections.length,
            pendingGradeModerationCount: pendingPackages.length,
            activeProbationCount: probationCases.length,
            metrics: overview?.metrics ?? null,
          },
        };
      },
    },

    {
      name: 'list_active_academic_structure',
      description: 'Read live configured academic years, terms, Grades 9-12, streams, departments, subjects, and grade curriculum catalogue.',
      category: 'academics',
      mode: 'read',
      allowedActors: 'PUBLIC_AND_ALL',
      inputSchema: z.object({
        gradeNumber: z.number().int().min(9).max(12).optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          gradeNumber: { type: 'number', description: 'Optional grade level filter (9, 10, 11, or 12).' },
        },
      },
      triggerKeywords: ['academic year', 'current year', 'semester', 'term', 'subjects', 'course catalog', 'streams', 'natural science', 'social science', 'curriculum'],
      execute: async (args) => {
        const [years, grades, streams, departments, subjects] = await Promise.all([
          prisma.academicYear.findMany({
            include: { terms: { orderBy: { sequenceNo: 'asc' }, select: { name: true, sequenceNo: true, startDate: true, endDate: true } } },
            orderBy: { startDate: 'desc' },
            take: 5,
          }),
          prisma.grade.findMany({
            where: { isActive: true, ...(args.gradeNumber ? { gradeNumber: args.gradeNumber } : {}) },
            orderBy: { gradeNumber: 'asc' },
            take: 20,
          }),
          prisma.stream.findMany({ orderBy: { name: 'asc' }, take: 20 }),
          prisma.department.findMany({ orderBy: { name: 'asc' }, select: { id: true, code: true, name: true }, take: 50 }),
          prisma.subject.findMany({
            where: { isActive: true },
            orderBy: { name: 'asc' },
            select: { code: true, name: true, departmentId: true },
            take: 100,
          }),
        ]);

        const currentYear = years.find((y) => y.isCurrent) || years[0] || null;
        return {
          ok: true,
          sourceLabel: 'Live Academic Structure & Course Catalogue API',
          office: 'Academics & Registrar',
          observedAt: new Date().toISOString(),
          scope: currentYear ? `${currentYear.name} (${currentYear.code})` : 'Academic Catalog',
          summary: [
            currentYear ? `Current Academic Year: ${currentYear.name} (${currentYear.status}), Terms: ${currentYear.terms.map((t) => `${t.name} (${isoDate(t.startDate)} to ${isoDate(t.endDate)})`).join(', ')}.` : 'No current academic year marked.',
            `Grades: ${grades.map((g) => g.name).join(', ')}.`,
            `Streams (Grades 11-12): ${streams.map((s) => s.name).join(', ') || 'None'}.`,
            `Active Subjects (${subjects.length}): ${subjects.slice(0, 20).map((s) => s.name).join(', ')}.`,
          ].join(' '),
          data: {
            currentYear: currentYear ? { id: currentYear.id, code: currentYear.code, name: currentYear.name, status: currentYear.status, terms: currentYear.terms } : null,
            grades,
            streams,
            departments,
            subjectsCount: subjects.length,
            subjects: subjects.slice(0, 40),
          },
        };
      },
    },

    {
      name: 'get_attendance_and_academic_trends',
      description: 'Analyze attendance rates, absence alerts, and mark submission coverage scoped to the authorized leadership or teaching role.',
      category: 'analytics',
      mode: 'read',
      allowedActors: ALL_STAFF_WITH_EMPLOYEES,
      inputSchema: z.object({
        daysBack: z.number().int().min(7).max(180).optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          daysBack: { type: 'number', description: 'Number of days to summarize (default 30).' },
        },
      },
      triggerKeywords: ['attendance trend', 'attendance summary', 'absence rate', 'teacher coverage', 'unusual pattern', 'attendance overview'],
      execute: async (args, caller) => {
        const roles = callerRoleSet(caller);
        const days = args.daysBack ?? 30;
        const sinceDate = new Date(Date.now() - days * 86400_000);

        let sectionFilter: string[] | undefined;
        let teacherPairs: Array<{ sectionId: string; subjectId: string }> | undefined;
        let scopeDesc = 'School-Wide';

        if (roles.has(ActorCode.ACT_01) || roles.has(ActorCode.ACT_02) || roles.has(ActorCode.ACT_03) || roles.has(ActorCode.ACT_04)) {
          scopeDesc = 'Institution-Wide';
        } else if (roles.has(ActorCode.ACT_10)) {
          const appt = await resolveActiveLeadershipAppointment(prisma, caller, 'HeadOfGrade');
          if (!appt?.gradeId) {
            return { ok: false, sourceLabel: 'Attendance Analytics', office: 'Academics', observedAt: new Date().toISOString(), scope: 'Denied', summary: 'Active Head of Grade appointment required.' };
          }
          const secs = await prisma.section.findMany({ where: { gradeId: appt.gradeId, academicYear: { isCurrent: true } }, select: { id: true }, take: 100 });
          sectionFilter = secs.map((s) => s.id);
          scopeDesc = `Appointed Grade (${secs.length} sections)`;
        } else if (roles.has(ActorCode.ACT_08) || roles.has(ActorCode.ACT_09)) {
          const emp = caller.employeeId
            ? { id: caller.employeeId }
            : caller.personId
              ? await prisma.employee.findUnique({ where: { personId: caller.personId }, select: { id: true } })
              : null;
          const assigns = emp
            ? await prisma.teacherAssignment.findMany({
                where: { employeeId: emp.id, isActive: true, academicYear: { isCurrent: true } },
                select: { sectionId: true, subjectId: true },
                take: 100,
              })
            : [];
          teacherPairs = assigns.map((a) => ({ sectionId: a.sectionId, subjectId: a.subjectId }));
          sectionFilter = [...new Set(assigns.map((a) => a.sectionId))];
          scopeDesc = `Teacher Assigned Classes (${teacherPairs.length})`;
        } else {
          return {
            ok: false,
            sourceLabel: 'Attendance Analytics',
            office: 'Academics',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: 'Your role is not authorized to view aggregate student attendance analytics.',
          };
        }

        const records =
          (sectionFilter && sectionFilter.length === 0) || (teacherPairs && teacherPairs.length === 0)
            ? []
            : await prisma.attendanceRecord.findMany({
                where: {
                  attendanceDate: { gte: sinceDate },
                  ...(teacherPairs
                    ? { OR: teacherPairs.map((p) => ({ sectionId: p.sectionId, subjectId: p.subjectId })) }
                    : sectionFilter
                      ? { sectionId: { in: sectionFilter } }
                      : {}),
                },
                select: { status: true },
                take: 5000,
              });

        const total = records.length;
        const present = records.filter((r) => r.status === 'Present' || r.status === 'Late').length;
        const unexcused = records.filter((r) => r.status === 'AbsentUnexcused').length;
        const rate = total > 0 ? round2((present / total) * 100) : null;

        return {
          ok: true,
          sourceLabel: 'Attendance Trends & Aggregates API',
          office: 'Academic Operations',
          observedAt: new Date().toISOString(),
          scope: `${scopeDesc} (last ${days} days)`,
          summary:
            total > 0
              ? `${scopeDesc} attendance over last ${days} days (${total} records evaluated): Presence rate=${rate}%, Unexcused absences=${unexcused}.`
              : `No attendance records recorded within ${scopeDesc} in the last ${days} days.`,
          data: { daysBack: days, scope: scopeDesc, totalRecords: total, presentOrLateCount: present, unexcusedAbsentCount: unexcused, attendanceRatePercent: rate },
        };
      },
    },
  ];
}
