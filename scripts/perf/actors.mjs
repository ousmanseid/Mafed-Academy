// The 15 signed-in actors of the synthetic perf dataset (scripts/perf/dataset.sql) and the API requests
// each one's dashboard and main pages issue, mirroring the web role stores. ACT-13 (applicant) is
// exercised by the anonymous application-submission write scenario instead of a login.
const T = ['/api/v1/teacher/overview', '/api/v1/teacher/timetable', '/api/v1/teacher/assignments', '/api/v1/teacher/submissions',
  '/api/v1/teacher/lessons', '/api/v1/teacher/materials', '/api/v1/teacher/students', '/api/v1/teacher/profile'];

// Every signed-in page also loads the bell and Messages unread badges (Stages 3-4).
export const LAYOUT = ['/api/v1/auth/me', '/api/v1/communications/notifications', '/api/v1/communications/notifications/unread-count', '/api/v1/messaging/unread-count'];
const MSG = ['/api/v1/messaging/conversations'];

/** pages[0] is the dashboard; others are navigation targets. Each page = requests issued in parallel. */
export const ACTORS = {
  'ACT-01': { role: 'superadmin', user: 'perfadmin', landing: '/admin/super', pages: [['/api/v1/superadmin/actors'], ['/api/v1/superadmin/sessions'], ['/api/v1/superadmin/roles'], ['/api/v1/superadmin/audit?limit=50'], ['/api/v1/superadmin/telemetry']] },
  'ACT-02': { role: 'admin', user: 'perf.admin', landing: '/admin', pages: [['/api/v1/reports/executive-overview']] },
  'ACT-03': { role: 'director', user: 'perf.director', landing: '/director', pages: [['/api/v1/director/overview', '/api/v1/director/analytics'], ['/api/v1/director/faculty'], ['/api/v1/director/appeals'], ['/api/v1/director/curriculum'], ['/api/v1/director/circulars']] },
  'ACT-04': { role: 'registrar', user: 'perf.registrar', landing: '/registrar', pages: [['/api/v1/registrar/enrollments', '/api/v1/academics/departments'], ['/api/v1/registrar/students'], ['/api/v1/registrar/guardians'], MSG] },
  'ACT-05': { role: 'admissions', user: 'perf.admissions', landing: '/admissions', pages: [['/api/v1/admissions/applications'], ['/api/v1/admissions/campaigns'], ['/api/v1/admissions/status']] },
  'ACT-06': { role: 'hr', user: 'perf.hr', landing: '/hr', pages: [['/api/v1/hr/overview'], ['/api/v1/hr/leaves'], ['/api/v1/hr/vacancies'], ['/api/v1/hr/candidates']] },
  'ACT-07': { role: 'finance', user: 'perf.finance', landing: '/finance', pages: [['/api/v1/finance/applications'], ['/api/v1/finance/payments'], ['/api/v1/finance/receipts'], ['/api/v1/finance/refunds'], ['/api/v1/finance/billing/tariffs'], MSG] },
  'ACT-08': { role: 'teacher', user: 'perf.teacher1', landing: '/teacher', pages: [T, ['/api/v1/teacher/students'], ['/api/v1/teacher/assignments'], MSG] },
  'ACT-09': { role: 'depthead', user: 'perf.depthead', landing: '/teacher/department', pages: [['/api/v1/depthead/overview'], ['/api/v1/depthead/analytics'], ['/api/v1/depthead/faculty'], ['/api/v1/depthead/curriculum'], ['/api/v1/depthead/moderation']] },
  'ACT-10': { role: 'gradehead', user: 'perf.gradehead', landing: '/teacher/grade', pages: [['/api/v1/gradehead/overview'], ['/api/v1/gradehead/sections'], ['/api/v1/gradehead/cases'], ['/api/v1/gradehead/attendance'], ['/api/v1/gradehead/academics']] },
  'ACT-11': { role: 'student', user: 'perf.student1', landing: '/student', pages: [['/api/v1/students/me'], ['/api/v1/student-services/documents'], ['/api/v1/students/me/semester-results?semester=1'], ['/api/v1/finance/chapa/invoices'], MSG] },
  'ACT-12': { role: 'parent', user: 'perf.parent1', landing: '/parent', pages: [['/api/v1/parents/portal'], ['/api/v1/parents/profile'], ['/api/v1/finance/chapa/invoices'], MSG] },
  'ACT-14': { role: 'itsupport', user: 'perf.itsupport', landing: '/it-support', pages: [['/api/v1/itsupport/overview'], ['/api/v1/itsupport/telemetry'], ['/api/v1/itsupport/tickets']] },
  'ACT-15': { role: 'board', user: 'perf.board', landing: '/board', pages: [['/api/v1/reports/executive-overview']] },
  'ACT-16': { role: 'auditor', user: 'perf.auditor', landing: '/auditor', pages: [['/api/v1/auditor/overview']] },
};

/** Concurrency mix used by the load test: 50% students, 20% parents, 15% teachers, 15% staff actors. */
export function userMix(n) {
  const staff = ['ACT-03', 'ACT-04', 'ACT-06', 'ACT-07', 'ACT-05', 'ACT-10', 'ACT-09', 'ACT-14', 'ACT-16', 'ACT-01', 'ACT-02', 'ACT-15', 'ACT-04'];
  const nS = Math.round(n * 0.5), nP = Math.round(n * 0.2), nT = Math.round(n * 0.15), nA = n - nS - nP - nT;
  const out = [];
  for (let i = 0; i < nS; i++) out.push({ actor: 'ACT-11', user: `perf.student${i + 1}` });
  for (let i = 0; i < nP; i++) out.push({ actor: 'ACT-12', user: `perf.parent${i + 1}` });
  for (let i = 0; i < nT; i++) out.push({ actor: 'ACT-08', user: `perf.teacher${(i % 44) + 1}` });
  for (let i = 0; i < nA; i++) {
    const a = staff[i % staff.length];
    out.push({ actor: a, user: ACTORS[a].user });
  }
  return out.map((v, i) => ({ v, k: (i * 7919) % out.length })).sort((a, b) => a.k - b.k).map((x) => x.v);
}
