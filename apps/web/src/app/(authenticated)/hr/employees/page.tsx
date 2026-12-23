'use client';

import { getActorDisplayName } from '@mafed/shared';
import React, { useState, useEffect } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import type { EmployeeRecord } from '@/lib/hr-data';
import {
  Search,
  UserPlus,
  Building,
  Phone,
  Mail,
  Calendar,
  AlertTriangle,
  Loader2,
  GraduationCap,
  Eye,
  X,
  Send,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { isValidEthiopianPhone, ETHIOPIAN_PHONE_FORMAT_MESSAGE } from '@mafed/shared';

const TEACHER_STATUS_FILTERS = [
  { key: 'CONTRACT_ACCEPTED', label: 'Contract Accepted' },
  { key: 'ACCOUNT_PENDING', label: 'Account Pending' },
  { key: 'ACCOUNT_ACTIVE', label: 'Account Active' },
  { key: 'AWAITING_ASSIGNMENT', label: 'Awaiting Assignment' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'INACTIVE', label: 'Inactive' },
] as const;

function isTeacherRecord(emp: EmployeeRecord): boolean {
  return (
    (emp.roles || []).some((r) => r.code === 'ACT-08') ||
    /teacher/i.test(emp.roleTitle || '') ||
    !!emp.teachingMajor
  );
}

/** Live status badges for the Teacher List, all derived from PostgreSQL by the API. */
function teacherStatusLabels(emp: EmployeeRecord): Array<{ key: string; label: string; tone: string }> {
  const out: Array<{ key: string; label: string; tone: string }> = [];
  if (emp.hiringContractStatus === 'CONTRACT_ACCEPTED') {
    out.push({ key: 'CONTRACT_ACCEPTED', label: 'Contract Accepted', tone: 'bg-indigo-50 text-indigo-800' });
  }
  if (emp.accountStatusLabel === 'Account Active') {
    out.push({ key: 'ACCOUNT_ACTIVE', label: 'Account Active', tone: 'bg-emerald-50 text-emerald-800' });
  } else if (
    emp.accountStatusLabel === 'Account Pending' ||
    emp.accountStatusLabel === 'Temporary Password Issued'
  ) {
    out.push({ key: 'ACCOUNT_PENDING', label: emp.accountStatusLabel, tone: 'bg-amber-50 text-amber-800' });
  } else if (emp.accountStatusLabel) {
    out.push({ key: 'ACCOUNT_OTHER', label: emp.accountStatusLabel, tone: 'bg-slate-100 text-slate-700' });
  }
  if (emp.assignmentStatus === 'INACTIVE') {
    out.push({ key: 'INACTIVE', label: 'Inactive', tone: 'bg-red-50 text-red-800' });
  } else if (isTeacherRecord(emp)) {
    if (emp.assignmentStatus === 'ASSIGNED') {
      out.push({ key: 'ASSIGNED', label: 'Assigned', tone: 'bg-sky-50 text-sky-800' });
    } else if (emp.assignmentStatus === 'AWAITING_ASSIGNMENT') {
      out.push({ key: 'AWAITING_ASSIGNMENT', label: 'Awaiting Assignment', tone: 'bg-orange-50 text-orange-800' });
    }
  }
  return out;
}

export default function HrEmployeesPage() {
  const {
    employees,
    departments,
    subjects,
    loading,
    error,
    createEmployee,
    registerExistingTeacher,
    getEmployeeDossier,
    updateEmployeeDossier,
    resendEmployeeActivation,
  } = useHrStore();

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [drawerMode, setDrawerMode] = useState<'none' | 'employee' | 'existing-teacher'>('none');
  const [submitting, setSubmitting] = useState(false);

  // Generic Employee form
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE'>('MALE');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [employmentType, setEmploymentType] = useState<'Permanent' | 'FixedTerm' | 'Probation'>('Permanent');
  const [salary, setSalary] = useState(25000);
  const [campus, setCampus] = useState('Bole Bulbula Campus');
  const [hireDate, setHireDate] = useState(new Date().toISOString().split('T')[0]!);

  // Existing Teacher Registration form (§F)
  const [tFirstName, setTFirstName] = useState('');
  const [tMiddleName, setTMiddleName] = useState('');
  const [tLastName, setTLastName] = useState('');
  const [tGender, setTGender] = useState<'MALE' | 'FEMALE'>('MALE');
  const [tEmail, setTEmail] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tNationalId, setTNationalId] = useState('');
  const [tDepartmentId, setTDepartmentId] = useState('');
  const [tMajor, setTMajor] = useState('');
  const [tQualifiedSubjects, setTQualifiedSubjects] = useState<string[]>([]);
  const [tQualName, setTQualName] = useState('');
  const [tInstitution, setTInstitution] = useState('');
  const [tGradYear, setTGradYear] = useState(2020);
  const [tMoeVerified, setTMoeVerified] = useState(true);
  const [tSalary, setTSalary] = useState(24000);
  const [tHireDate, setTHireDate] = useState(new Date().toISOString().split('T')[0]!);
  const [tReqDeptHead, setTReqDeptHead] = useState(false);
  const [tReqGradeHead, setTReqGradeHead] = useState(false);

  // Employee Profile / Edit Dossier modal (§H)
  const [dossier, setDossier] = useState<any | null>(null);
  const [editPhone, setEditPhone] = useState('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editMajor, setEditMajor] = useState('');
  const [editStatus, setEditStatus] = useState('Active');
  const [editDeptId, setEditDeptId] = useState('');
  const [editQualifiedSubjectIds, setEditQualifiedSubjectIds] = useState<string[]>([]);

  useEffect(() => {
    if (departments.length > 0) {
      if (!departmentId) setDepartmentId(departments[0]!.id);
      if (!tDepartmentId) setTDepartmentId(departments[0]!.id);
    }
  }, [departments, departmentId, tDepartmentId]);

  const deptSubjects = subjects.filter((s) => !tDepartmentId || s.departmentId === tDepartmentId);

  const toggleQualifiedSubject = (subjectId: string) => {
    setTQualifiedSubjects((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId],
    );
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !phone.trim() || !roleTitle.trim()) return;
    if (!isValidEthiopianPhone(phone)) {
      toast.error(ETHIOPIAN_PHONE_FORMAT_MESSAGE);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createEmployee({
        fullName,
        gender,
        email,
        phone,
        nationalIdOrKebele: nationalId,
        departmentId,
        jobTitle: roleTitle,
        employmentType,
        salaryEtb: Number(salary),
        campusAllocation: campus,
        hireDate,
      });

      toast.success(`Employee ${created.employeeCode} registered and persisted in PostgreSQL.`);
      setDrawerMode('none');
      setFullName('');
      setEmail('');
      setPhone('');
      setNationalId('');
      setRoleTitle('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to register employee.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterExistingTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidEthiopianPhone(tPhone)) {
      toast.error(ETHIOPIAN_PHONE_FORMAT_MESSAGE);
      return;
    }
    setSubmitting(true);
    try {
      const requestedResponsibilities: Array<'ACT-08' | 'ACT-09' | 'ACT-10'> = ['ACT-08'];
      if (tReqDeptHead) requestedResponsibilities.push('ACT-09');
      if (tReqGradeHead) requestedResponsibilities.push('ACT-10');

      const res = await registerExistingTeacher({
        firstName: tFirstName,
        middleName: tMiddleName,
        lastName: tLastName,
        gender: tGender,
        email: tEmail,
        phone: tPhone,
        nationalIdOrKebele: tNationalId,
        departmentId: tDepartmentId,
        hireDate: tHireDate,
        employmentType: 'Permanent',
        salaryEtb: Number(tSalary),
        qualificationName: tQualName,
        institutionName: tInstitution,
        graduationYear: Number(tGradYear),
        moeEquivalenceCertified: tMoeVerified,
        teachingMajor: tMajor,
        qualifiedSubjectIds: tQualifiedSubjects,
        requestedResponsibilities,
      });

      if (Array.isArray(res?.policyConflictFlags) && res.policyConflictFlags.length > 0) {
        for (const w of res.policyConflictFlags as Array<{ roleCode: string; message: string }>) {
          toast.warning(`Role-Assignment Governance Policy (${getActorDisplayName(w.roleCode, 'Role')})`, { description: w.message });
        }
      }

      const emailStatus = res?.emailDelivery?.sent
        ? 'Activation email sent.'
        : `Activation invite not sent (${res?.emailDelivery?.status}${res?.emailDelivery?.missingConfig?.length ? `: configure ${res.emailDelivery.missingConfig.join(', ')}` : ''}).`;
      (res?.emailDelivery?.sent ? toast.success : toast.warning)(
        `Existing teacher ${res?.employee?.employeeCode} registered with Teacher account (${res?.username}, ${res?.accountStatus}). ${emailStatus}`,
      );
      setDrawerMode('none');
      setTFirstName('');
      setTMiddleName('');
      setTLastName('');
      setTEmail('');
      setTPhone('');
      setTMajor('');
      setTQualName('');
      setTQualifiedSubjects([]);
      setTReqDeptHead(false);
      setTReqGradeHead(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Existing teacher registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const openDossier = async (empId: string) => {
    try {
      const data = await getEmployeeDossier(empId);
      setDossier(data);
      setEditPhone(data.person?.primaryPhone || '');
      setEditJobTitle(data.jobTitle || '');
      setEditMajor(data.teachingMajor || '');
      setEditStatus(data.employmentStatus || 'Active');
      setEditDeptId(data.departmentId || '');
      setEditQualifiedSubjectIds(
        Array.isArray(data.qualifiedSubjectIds) ? data.qualifiedSubjectIds : [],
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load employee profile.');
    }
  };

  const editDeptSubjects = subjects.filter((s) => !editDeptId || s.departmentId === editDeptId);

  const toggleEditQualifiedSubject = (subjectId: string) => {
    setEditQualifiedSubjectIds((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId],
    );
  };

  const handleSaveDossier = async () => {
    if (!dossier) return;
    if (editPhone && !isValidEthiopianPhone(editPhone)) {
      toast.error(ETHIOPIAN_PHONE_FORMAT_MESSAGE);
      return;
    }
    setSubmitting(true);
    try {
      const validQualifiedForDept = editQualifiedSubjectIds.filter((id) => {
        if (!editDeptId) return true;
        const subj = subjects.find((s) => s.id === id);
        return !subj || subj.departmentId === editDeptId;
      });
      await updateEmployeeDossier(dossier.id, {
        phone: editPhone,
        jobTitle: editJobTitle,
        teachingMajor: editMajor,
        employmentStatus: editStatus,
        departmentId: editDeptId || null,
        qualifiedSubjectIds: validQualifiedForDept,
      });
      await openDossier(dossier.id);
      toast.success(`Employee ${dossier.employeeCode} profile & subject qualifications updated.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update employee.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendActivation = async (empId: string) => {
    setSubmitting(true);
    try {
      const res = await resendEmployeeActivation(empId);
      (res?.emailDelivery?.sent ? toast.success : toast.error)(
        res?.emailDelivery?.sent
          ? `Activation email sent to ${res.email}.`
          : `Activation email not sent (${res?.emailDelivery?.status}${res?.emailDelivery?.missingConfig?.length ? `: configure ${res.emailDelivery.missingConfig.join(', ')}` : ''}).`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to resend activation link.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      emp.fullName.toLowerCase().includes(search.toLowerCase()) ||
      emp.employeeCode.toLowerCase().includes(search.toLowerCase()) ||
      emp.roleTitle.toLowerCase().includes(search.toLowerCase()) ||
      (emp.teachingMajor || '').toLowerCase().includes(search.toLowerCase());
    const matchesDept = deptFilter === 'ALL' || emp.department === deptFilter;
    const labels = teacherStatusLabels(emp).map((l) => l.key);
    const matchesStatus = statusFilter === 'ALL' || labels.includes(statusFilter);
    return matchesSearch && matchesDept && matchesStatus;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Staff Directory &amp; Existing Teacher Onboarding · MOD-11
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Faculty &amp; Administrative Employee Directory
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Register existing working teachers directly into service, manage employment contracts &amp; history, and issue secure account activation invites.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() =>
              setDrawerMode((prev) => (prev === 'existing-teacher' ? 'none' : 'existing-teacher'))
            }
            className="bg-[#540518] text-white hover:bg-[#3D0311] rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <GraduationCap className="w-4 h-4" />
            <span>{drawerMode === 'existing-teacher' ? 'Close Form' : 'Register Existing Teacher'}</span>
          </Button>
          <Button
            onClick={() => setDrawerMode((prev) => (prev === 'employee' ? 'none' : 'employee'))}
            className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <UserPlus className="w-4 h-4 text-[#B07D4F]" />
            <span>{drawerMode === 'employee' ? 'Cancel' : 'Add Employee Record'}</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Existing Teacher Registration Drawer (§F) */}
      {drawerMode === 'existing-teacher' && (
        <Card className="p-6 bg-white border border-amber-200 rounded-3xl shadow-lg space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-serif font-black text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-[#B07D4F]" />
              <span>Register Existing Working Teacher (Direct Onboarding Without Application)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Creates 1 Employee record, 1 Teacher account with a unique username and one-time temporary password sent by email (mandatory first-login password change). Formal Department Head / Head of Grade roles create Draft appointments for Director confirmation (BR-021).
            </p>
          </div>

          <form onSubmit={handleRegisterExistingTeacher} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">First Name *</label>
                <Input value={tFirstName} onChange={(e) => setTFirstName(e.target.value)} required className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Middle Name</label>
                <Input value={tMiddleName} onChange={(e) => setTMiddleName(e.target.value)} className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Last Name *</label>
                <Input value={tLastName} onChange={(e) => setTLastName(e.target.value)} required className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                <select value={tGender} onChange={(e) => setTGender(e.target.value as any)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email (Activation Invite) *</label>
                <Input type="email" value={tEmail} onChange={(e) => setTEmail(e.target.value)} required className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phone *</label>
                <PhoneInput size="sm" value={tPhone} onChange={setTPhone} required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Academic Department *</label>
                <select value={tDepartmentId} onChange={(e) => setTDepartmentId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Teaching Major *</label>
                <Input value={tMajor} onChange={(e) => setTMajor(e.target.value)} required placeholder="e.g. Mathematics" className="text-xs rounded-xl" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Highest Qualification *</label>
                <Input value={tQualName} onChange={(e) => setTQualName(e.target.value)} required placeholder="e.g. B.Sc. Mathematics" className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Institution</label>
                <Input value={tInstitution} onChange={(e) => setTInstitution(e.target.value)} placeholder="Addis Ababa University" className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monthly Salary (ETB)</label>
                <Input type="number" min={1} value={tSalary} onChange={(e) => setTSalary(Number(e.target.value))} className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Original Hire Date *</label>
                <Input type="date" value={tHireDate} onChange={(e) => setTHireDate(e.target.value)} required className="text-xs rounded-xl" />
              </div>
            </div>

            {deptSubjects.length > 0 && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Qualified Teaching Subjects (Used by Department Head Assignment Enforcement)
                </label>
                <div className="flex flex-wrap gap-2">
                  {deptSubjects.map((subj) => {
                    const checked = tQualifiedSubjects.includes(subj.id);
                    return (
                      <button
                        type="button"
                        key={subj.id}
                        onClick={() => toggleQualifiedSubject(subj.id)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${checked
                          ? 'bg-[#0B1843] text-white border-[#0B1843]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                      >
                        {subj.name} ({subj.code})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <strong className="block text-slate-800">System Responsibilities &amp; Governance Policy</strong>
              <p className="text-[11px] text-slate-600">
                Standard <strong>Teacher</strong> access is granted automatically. Selecting formal leadership duties creates a <strong>Draft Appointment</strong> flagged for School Director confirmation rather than silently bypassing Director authority:
              </p>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input type="checkbox" checked readOnly /> Teacher
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tReqDeptHead}
                    onChange={(e) => setTReqDeptHead(e.target.checked)}
                  />
                  Department Head Responsibility (Draft for Director)
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tReqGradeHead}
                    onChange={(e) => setTReqGradeHead(e.target.checked)}
                  />
                  Head of Grade Responsibility (Draft for Director)
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setDrawerMode('none')} className="rounded-xl text-xs">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-xl">
                {submitting ? 'Provisioning...' : 'Register Existing Teacher & Send Activation'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Generic Employee Form Drawer */}
      {drawerMode === 'employee' && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-lg space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-serif font-black text-slate-900">
              New Employee Registration (P-1, MOD-11)
            </h2>
          </div>

          <form onSubmit={handleAddEmployee} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Legal Name</label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="rounded-xl text-xs" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                <select value={gender} onChange={(e) => setGender(e.target.value as any)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">National ID / Kebele</label>
                <Input value={nationalId} onChange={(e) => setNationalId(e.target.value)} className="rounded-xl text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Institutional Email</label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="rounded-xl text-xs" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phone</label>
                <PhoneInput size="sm" value={phone} onChange={setPhone} required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Campus</label>
                <select value={campus} onChange={(e) => setCampus(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                  <option value="Bole Bulbula Campus">Bole Bulbula Campus</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Academic Department</label>
                <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Role Designation</label>
                <Input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} required className="rounded-xl text-xs" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Contract Type</label>
                <select value={employmentType} onChange={(e) => setEmploymentType(e.target.value as any)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                  <option value="Permanent">Permanent</option>
                  <option value="FixedTerm">Fixed-Term</option>
                  <option value="Probation">Probation</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Salary (ETB)</label>
                <Input type="number" min={1} value={salary} onChange={(e) => setSalary(Number(e.target.value))} required className="rounded-xl text-xs" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Hire Date</label>
                <Input type="date" value={hireDate} onChange={(e) => setHireDate(e.target.value)} required className="rounded-xl text-xs" />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setDrawerMode('none')} className="rounded-xl text-xs">Cancel</Button>
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold rounded-xl">
                {submitting ? 'Saving...' : 'Create Employee Record'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Employee Full Dossier & Edit Panel (§H) */}
      {dossier && (
        <Card className="p-6 bg-white border-2 border-[#0B1843]/25 rounded-3xl shadow-xl space-y-5">
          <div className="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2.5 py-0.5 rounded">
                  {dossier.employeeCode}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                  Source: {dossier.registrationSource || 'DirectHR'}
                </span>
                {dossier.userAccount && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                    Account ({dossier.userAccount.username}): {dossier.userAccount.status}
                  </span>
                )}
              </div>
              <h2 className="text-lg font-serif font-black text-slate-900 mt-1">{dossier.fullName}</h2>
              <p className="text-xs text-slate-500">
                {dossier.departmentName} · {dossier.person?.primaryEmail || 'No email'}
              </p>
            </div>
            <button type="button" onClick={() => setDossier(null)} className="p-1 text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end text-xs bg-slate-50 p-4 rounded-2xl border border-slate-100">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Phone</label>
              <PhoneInput size="sm" value={editPhone} onChange={setEditPhone} />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Job Title</label>
              <Input value={editJobTitle} onChange={(e) => setEditJobTitle(e.target.value)} className="text-xs bg-white rounded-xl" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Teaching Major</label>
              <Input value={editMajor} onChange={(e) => setEditMajor(e.target.value)} className="text-xs bg-white rounded-xl" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Department</label>
              <select
                value={editDeptId}
                onChange={(e) => {
                  const nextDept = e.target.value;
                  setEditDeptId(nextDept);
                  if (nextDept) {
                    setEditQualifiedSubjectIds((prev) =>
                      prev.filter((id) => {
                        const subj = subjects.find((s) => s.id === id);
                        return subj?.departmentId === nextDept;
                      }),
                    );
                  }
                }}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">Unassigned (Cross-Department Eligible)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Employment Status</label>
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs">
                <option value="Active">Active</option>
                <option value="OnLeave">OnLeave</option>
                <option value="Suspended">Suspended</option>
                <option value="Exited">Exited</option>
              </select>
            </div>
            <div className="flex gap-2">
              <Button type="button" disabled={submitting} onClick={() => void handleSaveDossier()} className="bg-[#0B1843] text-white text-xs font-bold rounded-xl w-full">
                Save Update
              </Button>
            </div>
          </div>

          {editDeptSubjects.length > 0 && (
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-slate-800 block">
                    Authorized Qualified Subjects (Department Head Assignment Scope)
                  </strong>
                  <span className="text-[11px] text-slate-500">
                    Select one or more subjects in the assigned department that this teacher is qualified to teach across Grades 9–12.
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditQualifiedSubjectIds(editDeptSubjects.map((s) => s.id))}
                    className="text-[11px] font-bold text-[#0B1843] hover:underline"
                  >
                    Select All ({editDeptSubjects.length})
                  </button>
                  {editQualifiedSubjectIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setEditQualifiedSubjectIds([])}
                      className="text-[11px] font-bold text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {editDeptSubjects.map((subj) => {
                  const checked = editQualifiedSubjectIds.includes(subj.id);
                  return (
                    <button
                      type="button"
                      key={subj.id}
                      onClick={() => toggleEditQualifiedSubject(subj.id)}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                        checked
                          ? 'bg-[#0B1843] text-white border-[#0B1843]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {subj.name} ({subj.code})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <h4 className="font-bold text-slate-800">Contracts ({dossier.employmentContracts?.length || 0})</h4>
              {(dossier.employmentContracts || []).map((c: any) => (
                <p key={c.id} className="text-[11px] text-slate-600">
                  v{c.versionNo} · {c.contractType} · {Number(c.salaryEtb).toLocaleString()} ETB ({c.status})
                </p>
              ))}
            </div>
            <div className="p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <h4 className="font-bold text-slate-800">Appointments ({dossier.appointments?.length || 0})</h4>
              {(dossier.appointments || []).length === 0 ? (
                <p className="text-[11px] text-slate-400">No leadership appointments recorded.</p>
              ) : (
                dossier.appointments.map((a: any) => (
                  <p key={a.id} className="text-[11px] text-slate-600">
                    {a.appointmentType} · <strong>{a.status}</strong> ({String(a.startDate).split('T')[0]})
                  </p>
                ))
              )}
            </div>
            <div className="p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <h4 className="font-bold text-slate-800">Roles &amp; Leave History</h4>
              <p className="text-[11px] text-slate-600">
                Roles: {(dossier.userAccount?.roles || []).map((r: any) => r.code).join(', ') || 'None provisioned'}
              </p>
              <p className="text-[11px] text-slate-600">
                Leave Requests: {dossier.leaveRequests?.length || 0}
              </p>
              {dossier.userAccount &&
                (['PendingActivation', 'Invited'].includes(dossier.userAccount.status) ||
                  (dossier.userAccount.status === 'Active' &&
                    dossier.userAccount.mustChangePassword &&
                    !dossier.userAccount.activatedAt)) && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleResendActivation(dossier.id)}
                    className="bg-[#540518] text-white text-[11px] font-bold rounded-xl mt-1"
                  >
                    <Send className="w-3 h-3 mr-1" />
                    Resend Credentials Email
                  </Button>
                )}
            </div>
          </div>
        </Card>
      )}

      {/* Search and Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee by name, code, major, or role..."
            className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-hidden"
        >
          <option value="ALL">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.name}>{d.name}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-hidden"
        >
          <option value="ALL">All Statuses</option>
          {TEACHER_STATUS_FILTERS.map((f) => (
            <option key={f.key} value={f.key}>{f.label}</option>
          ))}
        </select>
      </div>

      {/* Employee Grid */}
      {loading ? (
        <div className="py-12 flex justify-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : filteredEmployees.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200/80 rounded-2xl text-center text-xs text-slate-500">
          No employees match your filter criteria.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredEmployees.map((emp) => (
            <Card
              key={emp.id}
              className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col justify-between space-y-4 hover:shadow-md transition-shadow"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2 py-0.5 rounded">
                        {emp.employeeCode}
                      </span>
                      {teacherStatusLabels(emp).map((l) => (
                        <span key={l.key} className={`text-[10px] font-bold px-2 py-0.5 rounded ${l.tone}`}>
                          {l.label}
                        </span>
                      ))}
                    </div>
                    <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                      {emp.fullName}
                    </h3>
                    <span className="text-[11px] text-slate-500 block">
                      {emp.roleTitle}
                      {emp.teachingMajor ? ` · Major: ${emp.teachingMajor}` : ''}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${emp.contractStatus === 'Active'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-800'
                      }`}
                  >
                    {emp.contractStatus}
                  </span>
                </div>

                <div className="text-xs text-slate-600 space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <Building className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[11px]">{emp.department}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[11px]">{emp.phone || 'Not recorded'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[11px]">{emp.email || 'Not recorded'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[11px]">
                      {emp.tenureYears} Years Tenure · {emp.campusAllocation}
                    </span>
                  </div>
                  {(emp.activeAssignments?.length ?? 0) > 0 && (
                    <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 space-y-0.5">
                      {emp.activeAssignments!.slice(0, 3).map((a) => (
                        <div key={a.id}>
                          {a.gradeName} · Section {a.sectionName} · {a.subjectName}{' '}
                          <span className="text-slate-400">({a.academicYearName})</span>
                        </div>
                      ))}
                      {emp.activeAssignments!.length > 3 && (
                        <div className="text-slate-400">+{emp.activeAssignments!.length - 3} more</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <button
                  type="button"
                  onClick={() => void openDossier(emp.id)}
                  className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Full Dossier</span>
                </button>
                <span className="font-bold text-[#0B1843]">
                  {emp.salaryMonthlyEtb > 0
                    ? `${emp.salaryMonthlyEtb.toLocaleString()} ETB/mo`
                    : 'No active salary'}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
