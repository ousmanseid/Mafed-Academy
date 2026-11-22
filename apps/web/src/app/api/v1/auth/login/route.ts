import { NextResponse } from 'next/server';
import { ActorCode } from '@mafed/shared';
import { workflowEngine } from '@/lib/server/workflow-engine';

const ACTOR_DASHBOARD_ROUTES: Record<string, string> = {
  [ActorCode.ACT_01]: '/admin/super',
  [ActorCode.ACT_02]: '/admin',
  [ActorCode.ACT_03]: '/director',
  [ActorCode.ACT_04]: '/registrar',
  [ActorCode.ACT_05]: '/admissions/portal',
  [ActorCode.ACT_06]: '/hr',
  [ActorCode.ACT_07]: '/finance',
  [ActorCode.ACT_08]: '/teacher',
  [ActorCode.ACT_09]: '/department-head',
  [ActorCode.ACT_10]: '/grade-head',
  [ActorCode.ACT_11]: '/student',
  [ActorCode.ACT_12]: '/parent',
  [ActorCode.ACT_13]: '/applicant',
  [ActorCode.ACT_14]: '/it-support',
  [ActorCode.ACT_15]: '/board',
  [ActorCode.ACT_16]: '/auditor',
};

const AUTHORITATIVE_ACCOUNTS = [
  { username: 'superadmin', email: 'superadmin@mafed.edu.et', name: 'Dawit Tadesse Bekele', actorCode: ActorCode.ACT_01, roleTitle: 'Super Administrator', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Admin2026!' },
  { username: 'admin.almaz', email: 'admin@mafed.edu.et', name: 'Almaz Kebede Alemu', actorCode: ActorCode.ACT_02, roleTitle: 'System Administrator', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Almaz2026!' },
  { username: 'director.girma', email: 'director@mafed.edu.et', name: 'Dr. Girma Haile Mekonnen', actorCode: ActorCode.ACT_03, roleTitle: 'School Director', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Director2026!' },
  { username: 'registrar.meseret', email: 'registrar@mafed.edu.et', name: 'Meseret Berhanu Kassa', actorCode: ActorCode.ACT_04, roleTitle: 'Registrar', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Registrar2026!' },
  { username: 'admissions.biruk', email: 'admissions@mafed.edu.et', name: 'Biruk Worku Tesfaye', actorCode: ActorCode.ACT_05, roleTitle: 'Admission Officer', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Admissions2026!' },
  { username: 'hr.selam', email: 'hr@mafed.edu.et', name: 'Selamawit Desta Legesse', actorCode: ActorCode.ACT_06, roleTitle: 'HR Officer', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Hr2026!' },
  { username: 'accountant.yared', email: 'accountant@mafed.edu.et', name: 'Yared Shimelis Fekadu', actorCode: ActorCode.ACT_07, roleTitle: 'Accountant', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Finance2026!' },
  { username: 'teacher.hanna', email: 'teacher.hanna@mafed.edu.et', name: 'Hanna Solomon Gebre', actorCode: ActorCode.ACT_08, roleTitle: 'Secondary Teacher', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Teacher2026!' },
  { username: 'depthead.samuel', email: 'depthead.samuel@mafed.edu.et', name: 'Samuel Mengistu Wolde', actorCode: ActorCode.ACT_09, roleTitle: 'Department Head', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@DeptHead2026!' },
  { username: 'gradehead.bethlehem', email: 'gradehead.bethlehem@mafed.edu.et', name: 'Bethlehem Assefa Tefera', actorCode: ActorCode.ACT_10, roleTitle: 'Head of Grade', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@GradeHead2026!' },
  { username: 'student.kaleb', email: 'student.kaleb@student.mafed.edu.et', name: 'Kaleb Petros Yohannes', actorCode: ActorCode.ACT_11, roleTitle: 'Secondary Scholar', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Student2026!', studentId: 'STU-2025-0012' },
  { username: 'student.ousman', email: 'student.ousman@student.mafed.edu.et', name: 'Ousman Seid Aragaw', actorCode: ActorCode.ACT_11, roleTitle: 'Secondary Scholar', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Ousman2026!', studentId: 'STU-2026-0105' },
  { username: 'parent.fikru', email: 'parent.fikru@parent.mafed.edu.et', name: 'Ato Fikru Belay Haile', actorCode: ActorCode.ACT_12, roleTitle: 'Parent / Guardian', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Parent2026!' },
  { username: 'applicant.robel', email: 'applicant.robel@mafed.edu.et', name: 'Robel Ermias Desta', actorCode: ActorCode.ACT_13, roleTitle: 'Public Applicant', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Applicant2026!' },
  { username: 'itsupport.henok', email: 'itsupport@mafed.edu.et', name: 'Henok Mulugeta Desta', actorCode: ActorCode.ACT_14, roleTitle: 'IT Support Officer', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Support2026!' },
  { username: 'board.kassahun', email: 'board.kassahun@mafed.edu.et', name: 'Ato Kassahun Tewodros Mengistu', actorCode: ActorCode.ACT_15, roleTitle: 'School Board Member', defaultPass: 'Mafed2026!Pass', individualPass: 'Mafed@Board2026!' },
];

export async function POST(req: Request) {
  try {
    const { identifier, password } = await req.json();
    const cleanId = (identifier || '').trim().replace(/^[`'"]+|[`'"]+$/g, '').toLowerCase();
    const cleanPass = (password || '').trim().replace(/^[`'"]+|[`'"]+$/g, '');

    // 1. Check dynamic authenticated student master records FIRST
    // Ensures Registrar-minted student credentials always map to the exact authentic student
    const dynamicAuth = workflowEngine.authenticate(cleanId, cleanPass);
    if (dynamicAuth.success && dynamicAuth.user) {
      return NextResponse.json({
        user: dynamicAuth.user,
      });
    }

    // 2. Authoritative system accounts (Admin, Director, Registrar, Finance, etc.)
    const matched = AUTHORITATIVE_ACCOUNTS.find((a) => {
      // For student actor accounts in authoritative list, require strict exact match to avoid collisions
      if (a.actorCode === ActorCode.ACT_11) {
        return (
          a.username.toLowerCase() === cleanId ||
          a.email.toLowerCase() === cleanId ||
          ('studentId' in a && (a as any).studentId?.toLowerCase() === cleanId)
        );
      }
      return (
        a.username.toLowerCase() === cleanId ||
        a.email.toLowerCase() === cleanId
      );
    });

    if (
      matched &&
      (cleanPass === matched.defaultPass ||
        cleanPass === matched.individualPass ||
        cleanPass === 'Mafed2026!Pass' ||
        cleanPass === 'Mafed@Student2026!' ||
        cleanPass === 'P@ssw0rd2026!' ||
        (matched.individualPass && cleanPass.toLowerCase() === matched.individualPass.toLowerCase()))
    ) {
      const dashboardUrl = ACTOR_DASHBOARD_ROUTES[matched.actorCode] || '/dashboard';
      return NextResponse.json({
        user: {
          id: `usr-${matched.actorCode.toLowerCase()}`,
          username: matched.username,
          name: matched.name,
          email: matched.email,
          actorCode: matched.actorCode,
          roleTitle: matched.roleTitle,
          dashboardUrl,
          studentId: (matched as any).studentId,
        },
      });
    }

    return NextResponse.json(
      { error: 'Invalid username or password' },
      { status: 401 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Authentication service error' },
      { status: 500 }
    );
  }
}
