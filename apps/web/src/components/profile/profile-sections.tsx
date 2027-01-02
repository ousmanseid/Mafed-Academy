'use client';

import { useT } from '@/lib/i18n';
import { readable, sectionLabel } from '@/lib/display-text';
import React from 'react';
import { Briefcase, BookOpen, GraduationCap, Users, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { formatDate } from './profile-model';

/** Read-only label/value tile used across the profile sections. */
export function InfoTile({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  const tr = useT();
  const empty = value === null || value === undefined || value === '';
  return (
    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 min-w-0">
      <span className="text-slate-500 block uppercase text-[10px] font-bold tracking-wide">{tr(label)}</span>
      <span className={`block text-xs font-semibold text-slate-800 break-words ${mono ? 'font-mono' : ''}`}>
        {empty ? <span className="text-slate-500 font-normal">{tr('Not on record')}</span> : typeof value === 'string' && !mono ? tr(value) : value}
      </span>
    </div>
  );
}

function SectionCard({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) {
  const tr = useT();
  return (
    <Card className="p-6 bg-white border-stitch-border space-y-4">
      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
        <Icon className="w-4 h-4 text-stitch-primary" />
        {tr(title)}
      </h3>
      {children}
    </Card>
  );
}

export interface StaffRecord {
  employeeId?: string | null;
  staffId?: string;
  department?: string;
  roleTitle?: string;
  hireDate?: string | null;
  employmentStatus?: string;
  teachingMajor?: string | null;
  appointments?: Array<{ id: string; appointmentType: string; startDate?: string; endDate?: string | null; status?: string }>;
}

export function StaffEmploymentSection({ staff }: { staff: StaffRecord }) {
  const tr = useT();
  if (!staff.employeeId) return null;
  return (
    <SectionCard icon={Briefcase} title={tr('Employment')}>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <InfoTile label={tr('Staff ID')} value={staff.staffId} mono />
        <InfoTile label={tr('Department')} value={staff.department} />
        <InfoTile label={tr('Job title')} value={staff.roleTitle} />
        <InfoTile label={tr('Hire date')} value={formatDate(staff.hireDate)} />
        <InfoTile label={tr('Employment status')} value={readable(staff.employmentStatus)} />
        {staff.teachingMajor ? <InfoTile label={tr('Teaching major')} value={staff.teachingMajor} /> : null}
      </div>
      {staff.appointments && staff.appointments.length > 0 && (
        <AppointmentsList appointments={staff.appointments} />
      )}
    </SectionCard>
  );
}

function AppointmentsList({
  appointments,
}: {
  appointments: Array<{
    id: string;
    appointmentType: string;
    departmentName?: string | null;
    gradeName?: string | null;
    startDate?: string;
    endDate?: string | null;
    status?: string;
  }>;
}) {
  const tr = useT();
  return (
    <div className="space-y-2">
      <p className="text-[10px] font-bold uppercase text-slate-500">{tr('Leadership appointments')}</p>
      {appointments.map((apt) => (
        <div
          key={apt.id}
          className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-100 bg-slate-50 text-xs"
        >
          <span className="font-bold text-slate-900">
            {tr(readable(apt.appointmentType))}
            {apt.departmentName ? ` · ${apt.departmentName}` : ''}
            {apt.gradeName ? ` · ${tr(apt.gradeName)}` : ''}
          </span>
          <span className="text-slate-500">
            {formatDate(apt.startDate)}
            {apt.endDate ? ` – ${formatDate(apt.endDate)}` : ''}
            {apt.status ? ` · ${readable(apt.status)}` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface TeacherRecord {
  employeeCode?: string;
  departmentName?: string | null;
  teachingMajor?: string | null;
  hireDate?: string;
  employmentStatus?: string;
  qualifiedSubjects?: string[];
  assignments?: Array<{
    id: string;
    subjectName: string;
    subjectCode?: string;
    sectionName: string;
    academicYearName?: string;
    assignmentRole?: string;
    enrolledStudentsCount?: number;
  }>;
  appointments?: Array<{
    id: string;
    appointmentType: string;
    departmentName?: string | null;
    gradeName?: string | null;
    startDate?: string;
    endDate?: string;
    status?: string;
  }>;
}

export function TeacherSection({ teacher }: { teacher: TeacherRecord }) {
  const tr = useT();
  const assignments = teacher.assignments ?? [];
  return (
    <>
      <SectionCard icon={Briefcase} title={tr('Employment')}>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <InfoTile label={tr('Staff ID')} value={teacher.employeeCode} mono />
          <InfoTile label={tr('Department')} value={teacher.departmentName} />
          <InfoTile label={tr('Teaching major')} value={teacher.teachingMajor} />
          <InfoTile label={tr('Hire date')} value={formatDate(teacher.hireDate)} />
          <InfoTile label={tr('Employment status')} value={readable(teacher.employmentStatus)} />
          {teacher.qualifiedSubjects && teacher.qualifiedSubjects.length > 0 ? (
            <InfoTile label={tr('Qualified subjects')} value={teacher.qualifiedSubjects.join(', ')} />
          ) : null}
        </div>
        {teacher.appointments && teacher.appointments.length > 0 && (
          <AppointmentsList appointments={teacher.appointments} />
        )}
      </SectionCard>
      <SectionCard icon={BookOpen} title={tr('Active teaching assignments ({0})', [assignments.length])}>
        {assignments.length === 0 ? (
          <p className="text-xs text-slate-500">{tr('No active subject or section assignments.')}</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">{tr('Subject')}</th>
                  <th className="py-2 px-3">{tr('Grade / Section')}</th>
                  <th className="py-2 px-3">{tr('Academic year')}</th>
                  <th className="py-2 px-3">{tr('Role')}</th>
                  <th className="py-2 px-3 text-right">{tr('Students')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((asg) => (
                  <tr key={asg.id}>
                    <td className="py-2 px-3 font-bold text-slate-900">
                      {tr(asg.subjectName)}
                      {asg.subjectCode ? <span className="font-mono text-[10px] text-slate-500"> ({asg.subjectCode})</span> : null}
                    </td>
                    <td className="py-2 px-3">{tr(asg.sectionName)}</td>
                    <td className="py-2 px-3">{asg.academicYearName}</td>
                    <td className="py-2 px-3">{asg.assignmentRole}</td>
                    <td className="py-2 px-3 text-right font-mono">{asg.enrolledStudentsCount ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </>
  );
}

export interface GuardianChildLink {
  id: string;
  relationshipType?: string;
  verificationStatus?: string;
  isPrimary?: boolean;
  academicAccess?: boolean;
  financialAccess?: boolean;
  notificationAccess?: boolean;
  student?: {
    studentCode?: string;
    person?: { firstName?: string; middleName?: string; lastName?: string };
  };
}

export function GuardianChildrenSection({ links }: { links: GuardianChildLink[] }) {
  const tr = useT();
  return (
    <SectionCard icon={Users} title={tr('Linked students ({0})', [links.length])}>
      {links.length === 0 ? (
        <p className="text-xs text-slate-500">
          {tr('No students are linked to your account yet. Request a link from the Parent portal with your child\'s student ID.')}
        </p>
      ) : (
        <div className="space-y-2">
          {links.map((link) => {
            const p = link.student?.person;
            const name = [p?.firstName, p?.middleName, p?.lastName].filter(Boolean).join(' ') || 'Student';
            const access = [
              link.academicAccess ? 'Academic' : null,
              link.financialAccess ? 'Finance' : null,
              link.notificationAccess ? 'Notifications' : null,
            ].filter(Boolean);
            return (
              <div
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-100 bg-slate-50 text-xs"
              >
                <div>
                  <span className="font-bold text-slate-900">{name}</span>
                  {link.student?.studentCode ? (
                    <span className="font-mono text-slate-500"> · {link.student.studentCode}</span>
                  ) : null}
                  <span className="block text-slate-500">
                    {tr(link.relationshipType) || tr('Guardian')}
                    {link.isPrimary ? tr(' · Primary contact') : ''}
                    {access.length > 0 ? tr(' · Access: {0}', [access.join(', ')]) : ''}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full border font-bold text-[10px] uppercase ${
                    link.verificationStatus === 'Verified'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  {tr(link.verificationStatus) || tr('Pending')}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

export interface StudentRecord {
  profile?: {
    studentCode?: string;
    grade?: string;
    section?: string;
    stream?: string;
    academicYear?: string;
    enrollmentStatus?: string;
    accountManagementMode?: string;
    gender?: string;
  };
  enrollments?: Array<{
    id: string;
    academicYearName?: string;
    academicYear?: string;
    gradeName?: string;
    sectionName?: string | null;
    streamName?: string | null;
    status?: string;
  }>;
  guardians?: Array<{
    linkId: string;
    fullName?: string;
    relationshipType?: string;
    phone?: string;
    email?: string;
    isPrimary?: boolean;
    verificationStatus?: string;
  }>;
}

export function StudentSection({ student }: { student: StudentRecord }) {
  const tr = useT();
  const profile = student.profile ?? {};
  const enrollments = student.enrollments ?? [];
  const guardians = student.guardians ?? [];
  return (
    <>
      <SectionCard icon={GraduationCap} title={tr('Enrollment')}>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <InfoTile label={tr('Student ID')} value={profile.studentCode} mono />
          <InfoTile label={tr('Academic year')} value={profile.academicYear} />
          <InfoTile label={tr('Grade')} value={profile.grade} />
          <InfoTile label={tr('Section')} value={profile.section} />
          <InfoTile label={tr('Stream')} value={readable(profile.stream)} />
          <InfoTile label={tr('Status')} value={readable(profile.enrollmentStatus)} />
          <InfoTile label={tr('Account managed by')} value={readable(profile.accountManagementMode)} />
          {profile.gender ? <InfoTile label={tr('Gender')} value={readable(profile.gender)} /> : null}
        </div>
        {enrollments.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase text-slate-500">{tr('Enrollment history')}</p>
            {enrollments.map((e) => (
              <div
                key={e.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-100 bg-slate-50 text-xs"
              >
                <span className="font-bold text-slate-900">
                  {e.academicYearName || e.academicYear} · {tr(e.gradeName)}
                  {e.sectionName ? ` · ${tr(sectionLabel(e.sectionName))}` : ''}
                  {e.streamName ? ` · ${e.streamName}` : ''}
                </span>
                <span className="text-slate-500">{tr(readable(e.status))}</span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
      <SectionCard icon={ShieldCheck} title={tr('Parents & guardians ({0})', [guardians.length])}>
        {guardians.length === 0 ? (
          <p className="text-xs text-slate-500">{tr('No guardians are linked to your record.')}</p>
        ) : (
          <div className="space-y-2">
            {guardians.map((g) => (
              <div
                key={g.linkId}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-100 bg-slate-50 text-xs"
              >
                <div>
                  <span className="font-bold text-slate-900">{g.fullName || tr('Guardian')}</span>
                  <span className="block text-slate-500">
                    {tr(g.relationshipType)}
                    {g.isPrimary ? tr(' · Primary contact') : ''}
                    {g.phone ? ` · ${g.phone}` : ''}
                    {g.email ? ` · ${g.email}` : ''}
                  </span>
                </div>
                <span className="text-[10px] font-bold uppercase text-slate-500">{tr(g.verificationStatus)}</span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </>
  );
}
