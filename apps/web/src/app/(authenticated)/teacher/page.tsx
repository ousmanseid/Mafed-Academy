'use client';

import React from 'react';
import Link from 'next/link';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  BookOpen,
  Calendar,
  ClipboardCheck,
  Award,
  FileCheck,
  Users,
  Shield,
  ArrowRight,
  Clock,
  Loader2,
  AlertTriangle,
  Hourglass,
  UserCircle2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function TeacherOverviewPage() {
  const { overview, loading, error } = useTeacherStore();

  const metrics = overview?.metrics;
  const todaysSchedule = overview?.todaysSchedule || [];
  const assignments = overview?.assignments || [];
  const deptLeadership = overview?.departmentLeadership;
  const gradeLeadership = overview?.gradeLeadership;
  // Case A: no active class assignment yet (status comes live from PostgreSQL on every overview load).
  const awaitingAssignment =
    !!overview &&
    (overview.assignmentStatus
      ? overview.assignmentStatus === 'AWAITING_ASSIGNMENT'
      : assignments.length === 0);

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Teacher Classroom Workspace · MOD-07 / ACT-08
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            {overview?.teacher.fullName
              ? `Welcome, ${overview.teacher.fullName}`
              : 'Classroom Command Overview'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {overview?.teacher.employeeCode
              ? `${overview.teacher.employeeCode} · `
              : ''}
            Assigned sections, period attendance, gradebook assessments, lesson plans, and active leadership roles.
          </p>
        </div>

        {!awaitingAssignment && (
        <div className="flex flex-wrap gap-2">
          <Link href="/teacher/attendance">
            <Button className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer">
              <ClipboardCheck className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
              Mark Attendance
            </Button>
          </Link>
          <Link href="/teacher/gradebook">
            <Button variant="outline" className="rounded-xl text-xs font-bold border-slate-200 cursor-pointer">
              <Award className="w-4 h-4 mr-1.5 text-[#0B1843]" />
              Open Gradebook
            </Button>
          </Link>
        </div>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Integrated Role-Based Leadership Banners (ACT-09 & ACT-10 within Teacher Dashboard) */}
      {(deptLeadership || gradeLeadership) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {deptLeadership && (
            <Card className="p-5 bg-[#07102E] text-white border-[#0B1843] shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#B07D4F]">
                    Active Leadership Appointment · ACT-09
                  </span>
                  <h2 className="text-lg font-serif font-black mt-1">
                    Department Head: {deptLeadership.departmentName}
                  </h2>
                  <p className="text-xs text-slate-200/80 mt-1">
                    {deptLeadership.pendingMarkSubmissions} mark batch(es) awaiting moderation ·{' '}
                    {deptLeadership.pendingLessonReviews} lesson plan review(s) pending.
                  </p>
                </div>
                <Users className="w-7 h-7 text-[#B07D4F] shrink-0" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/teacher/department">
                  <Button size="sm" className="bg-[#B07D4F] hover:bg-[#B07D4F]/90 text-slate-950 font-bold text-xs cursor-pointer">
                    Open Department Desk <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </Link>
                <Link href="/teacher/department/moderation">
                  <Button size="sm" variant="outline" className="border-emerald-700 text-white hover:bg-[#07102E] font-bold text-xs cursor-pointer">
                    Mark Moderation ({deptLeadership.pendingMarkSubmissions})
                  </Button>
                </Link>
              </div>
            </Card>
          )}

          {gradeLeadership && (
            <Card className="p-5 bg-slate-900 text-white border-slate-700 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                    Active Leadership Appointment · ACT-10
                  </span>
                  <h2 className="text-lg font-serif font-black mt-1">
                    Head of Grade: {gradeLeadership.gradeName}
                  </h2>
                  <p className="text-xs text-slate-300 mt-1">
                    {gradeLeadership.openDisciplinaryCases} open case(s) ·{' '}
                    {gradeLeadership.pendingGradeMarkReviews} grade mark review(s) ·{' '}
                    {gradeLeadership.activeProbationCases} probation plan(s).
                  </p>
                </div>
                <Shield className="w-7 h-7 text-amber-400 shrink-0" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/teacher/grade">
                  <Button size="sm" className="bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs cursor-pointer">
                    Open Grade Cohort Desk <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </Link>
                <Link href="/teacher/grade/cases">
                  <Button size="sm" variant="outline" className="border-slate-600 text-white hover:bg-slate-800 font-bold text-xs cursor-pointer">
                    Disciplinary Docket ({gradeLeadership.openDisciplinaryCases})
                  </Button>
                </Link>
              </div>
            </Card>
          )}
        </div>
      )}

      {awaitingAssignment && overview && <AwaitingAssignmentPanel overview={overview} />}

      {!awaitingAssignment && (
      <>
      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Classes Today</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {loading && !overview ? '...' : metrics?.classesToday ?? todaysSchedule.length}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            {metrics?.weeklyPeriodsCount ?? 0} periods/week · {metrics?.assignedSectionsCount ?? 0} section(s)
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Attendance Not Recorded</p>
          <p className="text-2xl font-serif font-black text-amber-600 mt-1">
            {loading && !overview ? '...' : metrics?.attendanceNotRecorded ?? 0}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            {metrics?.totalStudentsCount ?? 0} enrolled student(s) (BR-017)
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Assignments Awaiting Grading</p>
          <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
            {loading && !overview ? '...' : metrics?.assignmentsAwaitingGrading ?? metrics?.pendingGradingCount ?? 0}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            {metrics?.lessonPlansCount ?? 0} lesson plan(s) authored
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Marks Outstanding</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {loading && !overview ? '...' : metrics?.marksOutstanding ?? 0}
          </p>
          <span className="text-[11px] text-red-700 font-semibold mt-1 inline-block">
            {(metrics?.returnedMarkSubmissions ?? 0) > 0
              ? `${metrics?.returnedMarkSubmissions} returned for revision`
              : `${metrics?.assignedSubjectsCount ?? 0} assigned subject(s)`}
          </span>
        </Card>
      </div>

      {(overview?.timetableConflictsCount ?? 0) > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-3 text-xs font-bold text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              {overview?.timetableConflictsCount} scheduling conflict(s) detected in your published timetable.
            </span>
          </div>
          <Link href="/teacher/timetable" className="underline text-[#0B1843]">
            Inspect Timetable
          </Link>
        </div>
      )}

      {(deptLeadership || gradeLeadership) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {metrics?.pendingDepartmentalApprovals !== null && metrics?.pendingDepartmentalApprovals !== undefined && (
            <Card className="p-4 bg-emerald-50/70 border-emerald-200">
              <p className="text-[10px] font-bold uppercase text-[#0B1843]">Pending Departmental Approvals</p>
              <p className="text-xl font-serif font-black text-[#0B1843] mt-1">
                {metrics.pendingDepartmentalApprovals}
              </p>
            </Card>
          )}
          {metrics?.teachingAssignmentCoverage !== null && metrics?.teachingAssignmentCoverage !== undefined && (
            <Card className="p-4 bg-emerald-50/70 border-emerald-200">
              <p className="text-[10px] font-bold uppercase text-[#0B1843]">Department Assignment Coverage</p>
              <p className="text-xl font-serif font-black text-[#0B1843] mt-1">
                {metrics.teachingAssignmentCoverage}%
              </p>
            </Card>
          )}
          {metrics?.pendingGradeApprovals !== null && metrics?.pendingGradeApprovals !== undefined && (
            <Card className="p-4 bg-amber-50/70 border-amber-200">
              <p className="text-[10px] font-bold uppercase text-amber-900">Pending Grade Approvals</p>
              <p className="text-xl font-serif font-black text-amber-900 mt-1">
                {metrics.pendingGradeApprovals}
              </p>
            </Card>
          )}
        </div>
      )}

      {/* Main Content Split: Today's Timetable & Assigned Classes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0B1843]" />
              <span>Today&apos;s Teaching Schedule</span>
            </h2>
            <Link href="/teacher/timetable" className="text-xs font-bold text-[#0B1843] hover:underline">
              Full Timetable →
            </Link>
          </div>

          {loading && !overview ? (
            <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
              <span>Loading schedule...</span>
            </div>
          ) : todaysSchedule.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-100">
              No scheduled teaching periods for today.
            </div>
          ) : (
            <div className="space-y-3">
              {todaysSchedule.map((slot) => (
                <div
                  key={slot.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Period {slot.periodNo}: {slot.subjectName}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {slot.sectionName} · Room {slot.roomCode} ({slot.building})
                    </p>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-lg border border-[#D4DCF0] flex items-center gap-1 shrink-0">
                    <Clock className="w-3 h-3" /> {slot.startTime}–{slot.endTime}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0B1843]" />
              <span>Active Class Assignments (BR-017)</span>
            </h2>
            <Link href="/teacher/students" className="text-xs font-bold text-[#0B1843] hover:underline">
              Student Roster →
            </Link>
          </div>

          {loading && !overview ? (
            <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
              <span>Loading assigned sections...</span>
            </div>
          ) : assignments.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-100">
              No active class assignments have been allocated to your employee profile yet.
            </div>
          ) : (
            <div className="space-y-3">
              {assignments.map((a) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {a.subjectName} · {a.sectionName}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {a.departmentName || 'Academic Dept'} · {a.academicYearName} ({a.assignmentRole})
                      {a.classroom ? ` · Room ${a.classroom}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2.5 py-1 rounded-lg shrink-0">
                    {a.enrolledStudentsCount} Students
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href="/teacher/assignments">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0B1843] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <FileCheck className="w-5 h-5 text-[#0B1843]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Assignments &amp; Tasks</p>
                <p className="text-[11px] text-slate-500">Publish coursework to assigned classes</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
        <Link href="/teacher/submissions">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0B1843] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <Award className="w-5 h-5 text-[#B07D4F]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Submissions Grading</p>
                <p className="text-[11px] text-slate-500">Review &amp; score student uploads</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
        <Link href="/teacher/lessons">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0B1843] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <BookOpen className="w-5 h-5 text-[#0B1843]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Lesson Plans &amp; Syllabus</p>
                <p className="text-[11px] text-slate-500">Author &amp; submit weekly plans</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
      </div>
      </>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 text-xs">
      <span className="text-slate-500 font-semibold">{label}</span>
      <span className="text-slate-900 font-bold text-right">{value || '—'}</span>
    </div>
  );
}

const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  Active: 'Active',
  PendingActivation: 'Pending activation',
  Suspended: 'Suspended',
  Locked: 'Locked',
};

/** Case A — account active, waiting for the Department Head to assign a grade and section. */
function AwaitingAssignmentPanel({ overview }: { overview: NonNullable<ReturnType<typeof useTeacherStore>['overview']> }) {
  const t = overview.teacher;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card className="lg:col-span-2 p-6 bg-white border-[#D4DCF0] shadow-sm space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F2F4FA] border border-[#D4DCF0] flex items-center justify-center shrink-0">
            <Hourglass className="w-5 h-5 text-[#B07D4F]" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-serif font-black text-slate-900">Welcome to Mafed Academy</h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              Your account is active. You are currently waiting for your Department Head to assign your grade and
              section. Once your assignment is completed, your classes and student information will appear here.
            </p>
            <p className="text-[11px] text-slate-400">
              This page checks for new assignments automatically
              {overview.checkedAt ? ` · last checked ${new Date(overview.checkedAt).toLocaleTimeString()}` : ''}.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-5 bg-white border-slate-200 shadow-sm">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-1">
          <UserCircle2 className="w-4 h-4 text-[#0B1843]" /> Your profile
        </h3>
        <div className="divide-y divide-slate-100">
          <InfoRow label="Name" value={t.fullName} />
          <InfoRow label="Employee ID" value={t.employeeCode} />
          <InfoRow label="Username" value={t.username} />
          <InfoRow label="Position" value={t.jobTitle} />
          <InfoRow label="Department" value={t.departmentName} />
          <InfoRow label="Employment" value={t.employmentStatus} />
          <InfoRow
            label="Contract"
            value={
              t.contract
                ? `${t.contract.contractType}${t.contract.startDate ? ` from ${t.contract.startDate}` : ''}`
                : null
            }
          />
          <InfoRow label="Start date" value={t.hireDate} />
          <InfoRow
            label="Account"
            value={t.accountStatus ? ACCOUNT_STATUS_LABEL[t.accountStatus] || t.accountStatus : null}
          />
          <InfoRow label="Assignment" value="Awaiting Department Head" />
        </div>
      </Card>
    </div>
  );
}
