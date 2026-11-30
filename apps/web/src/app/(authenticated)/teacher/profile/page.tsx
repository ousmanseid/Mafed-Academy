'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useTeacherStore } from '@/lib/use-teacher-store';
import {
  User,
  Phone,
  Mail,
  Award,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  BookOpen,
  KeyRound,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherProfilePage() {
  const { profile, loading, error, updateProfileContact } = useTeacherStore();
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.phone !== undefined) {
      setPhone(profile.phone);
    }
  }, [profile?.phone]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      await updateProfileContact(phone.trim());
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save phone extension.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Faculty Identity &amp; Appointments · ACT-08
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Teacher Identity &amp; Assignments
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Employee profile, assigned subjects, grades/sections, and active leadership responsibilities.
          </p>
        </div>
        <Link href="/change-password">
          <Button variant="outline" className="rounded-xl text-xs font-bold border-slate-200 cursor-pointer">
            <KeyRound className="w-4 h-4 mr-1.5 text-[#0C3B2E]" />
            Change Password
          </Button>
        </Link>
      </div>

      {saved && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Teacher contact number updated in PostgreSQL.</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      <Card className="p-6 bg-white border-slate-200 shadow-sm">
        {loading && !profile ? (
          <div className="py-6 flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading employee profile...</span>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-xl font-serif font-black text-slate-900">
                  {profile?.fullName || 'Teacher Profile'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {profile?.employeeCode || ''}
                  {profile?.username ? ` · @${profile.username}` : ''}
                  {profile?.departmentName ? ` · Dept: ${profile.departmentName}` : ''}
                  {` · Status: ${profile?.employmentStatus || 'Active'} · Hired ${profile?.hireDate || ''}`}
                </p>
                {(profile?.teachingMajor || (profile?.qualifiedSubjects?.length ?? 0) > 0) && (
                  <p className="text-xs text-slate-600 mt-1">
                    {profile?.teachingMajor ? <span><strong>Major:</strong> {profile.teachingMajor}</span> : null}
                    {(profile?.qualifiedSubjects?.length ?? 0) > 0 && (
                      <span className="ml-3">
                        <strong>Qualified Subjects:</strong> {profile?.qualifiedSubjects?.join(', ')}
                      </span>
                    )}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(profile?.roles?.length ? profile.roles : ['ACT-08']).map((roleCode) => (
                  <span
                    key={roleCode}
                    className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-[#0C3B2E] border border-emerald-200"
                  >
                    {roleCode}
                  </span>
                ))}
              </div>
            </div>

            {profile && profile.appointments.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <p className="text-[11px] font-bold uppercase text-slate-500 mb-2">
                  Active Time-Bounded Leadership Appointments (IC-11)
                </p>
                <div className="flex flex-wrap gap-2">
                  {profile.appointments.map((apt) => (
                    <span
                      key={apt.id}
                      className="text-xs font-bold px-3 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1.5"
                    >
                      <Award className="w-3.5 h-3.5" />
                      {apt.appointmentType}
                      {apt.departmentName ? ` · ${apt.departmentName}` : ''}
                      {apt.gradeName ? ` · ${apt.gradeName}` : ''}
                      {` (${String(apt.startDate).split('T')[0]} → ${String(apt.endDate).split('T')[0]})`}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Assigned Subjects, Grades & Sections */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#0C3B2E]" />
          <span>Active Teaching Assignments ({profile?.assignments.length ?? 0})</span>
        </h3>
        {!profile || profile.assignments.length === 0 ? (
          <p className="text-xs text-slate-500">No active subject/section assignments found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Grade / Section</th>
                  <th className="py-2.5 px-3">Academic Year</th>
                  <th className="py-2.5 px-3">Classroom</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3 text-right">Students</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.assignments.map((asg) => (
                  <tr key={asg.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {asg.subjectName} <span className="font-mono text-[10px] text-slate-500">({asg.subjectCode})</span>
                    </td>
                    <td className="py-2.5 px-3">{asg.sectionName}</td>
                    <td className="py-2.5 px-3">{asg.academicYearName}</td>
                    <td className="py-2.5 px-3">{asg.classroom || 'TBD'}</td>
                    <td className="py-2.5 px-3">{asg.assignmentRole}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0C3B2E]">
                      {asg.enrolledStudentsCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-6 bg-white border-slate-200 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
          <User className="w-4 h-4 text-[#0C3B2E]" />
          <span>Authorized Contact Settings</span>
        </h3>
        <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Official Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={profile?.email || ''} disabled className="pl-9 bg-slate-50" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Contact Phone</label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="pl-9" />
            </div>
          </div>
          <div className="md:col-span-2">
            <Button type="submit" disabled={saving} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
              {saving ? 'Updating...' : 'Save Contact Number'}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-6 bg-slate-50 border-slate-200">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-2">
          <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
          <span>Classroom Authority Boundaries (BR-017 &amp; IC-05)</span>
        </h3>
        <ul className="text-xs text-slate-600 list-disc pl-5 space-y-1">
          <li>Access is strictly scoped to actively assigned academic sections and subjects.</li>
          <li>Leadership appointments (Department Head / Head of Grade) unlock integrated governance tabs only while active and within appointment dates.</li>
        </ul>
      </Card>
    </div>
  );
}
