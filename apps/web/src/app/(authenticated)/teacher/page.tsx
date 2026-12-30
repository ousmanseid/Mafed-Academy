'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Award,
  FileCheck,
  Users,
  Shield,
  ArrowRight,
  AlertTriangle,
  Hourglass,
  UserCircle2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { QuickLinks, WhenReady } from '@/components/dashboards/parts';
import { TeacherClasses, TeacherToday, TeacherWork } from '@/components/dashboards/teacher-today';

export default function TeacherOverviewPage() {
  const { overview, loading, error } = useTeacherStore();

  const metrics = overview?.metrics;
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
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={CalendarDays}
        accent="blue"
        meta={overview?.teacher.employeeCode ? <span className="font-mono text-xs">{overview.teacher.employeeCode}</span> : undefined}
        actions={
          !awaitingAssignment ? (
          <div className="flex flex-wrap gap-2">
            <Link href="/teacher/attendance">
              <Button className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer">
                <ClipboardCheck className="w-4 h-4 mr-1.5 text-[#D9A574]" />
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
          ) : undefined
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <WhenReady ready={Boolean(overview) || !loading}>
      {/* Integrated Department Head & Head of Grade leadership banners within the Teacher dashboard */}
      {(deptLeadership || gradeLeadership) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {deptLeadership && (
            <Card className="p-5 bg-[#07102E] text-white border-[#0B1843] shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#D9A574]">
                    Department Head
                  </span>
                  <h2 className="text-lg font-serif font-black mt-1">
                    {deptLeadership.departmentName}
                  </h2>
                  <p className="text-xs text-slate-200/80 mt-1">
                    {deptLeadership.pendingMarkSubmissions} mark submission(s) to review ·{' '}
                    {deptLeadership.pendingLessonReviews} lesson plan review(s) pending.
                  </p>
                </div>
                <Users className="w-7 h-7 text-[#D9A574] shrink-0" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/teacher/department">
                  <Button size="sm" className="bg-[#B07D4F] hover:bg-[#B07D4F]/90 text-slate-950 font-bold text-xs cursor-pointer">
                    Open department <ArrowRight className="w-3.5 h-3.5 ml-1" />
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
                    Head of Grade
                  </span>
                  <h2 className="text-lg font-serif font-black mt-1">
                    {gradeLeadership.gradeName}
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
                    Open grade <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </Link>
                <Link href="/teacher/grade/cases">
                  <Button size="sm" variant="outline" className="border-slate-600 text-white hover:bg-slate-800 font-bold text-xs cursor-pointer">
                    Disciplinary cases ({gradeLeadership.openDisciplinaryCases})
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
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <TeacherToday overview={overview} loading={loading} />
        <TeacherWork overview={overview} loading={loading} />
      </div>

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

      <TeacherClasses overview={overview} loading={loading} />

      <QuickLinks
        links={[
          { href: '/teacher/assignments', label: 'Assignments and tasks', icon: FileCheck },
          { href: '/teacher/submissions', label: 'Grade submissions', icon: Award },
          { href: '/teacher/lessons', label: 'Lesson plans', icon: BookOpen },
        ]}
      />
      </>
      )}
      </WhenReady>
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
            <Hourglass className="w-5 h-5 text-[#8A5F38]" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-serif font-black text-slate-900">Welcome to Mafed Academy</h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              Your account is active. You are waiting for your Department Head to assign your grade, section, and
              subject. Once your assignment is completed, your classes and student information will appear here.
            </p>
            <p className="text-[11px] text-slate-500">
              Updates automatically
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
