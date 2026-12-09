'use client';

import React, { useState, useMemo } from 'react';
import {
  X,
  CalendarPlus,
  Edit3,
  UserCheck,
  ShieldCheck,
  QrCode,
  Award,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PhoneInput } from '@/components/ui/phone-input';
import { isValidEthiopianPhone, ETHIOPIAN_PHONE_FORMAT_MESSAGE } from '@mafed/shared';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  CurriculumItemDto,
  RegistrarStudentRow,
  extractApiError,
} from './types';

export function AddAcademicYearModal({
  student,
  years,
  grades,
  sections,
  streams,
  curricula,
  onClose,
  onSuccess,
}: {
  student: RegistrarStudentRow;
  years: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  curricula: CurriculumItemDto[];
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const enrolledYearIds = new Set((student.enrollments || []).map((e) => e.academicYearId));
  const firstAvailableYear = years.find((y) => !enrolledYearIds.has(y.id)) || years[0];
  const latestGradeNum = (() => {
    const m = (student.latestEnrollment?.gradeName || '').match(/\d+/);
    return m ? Number(m[0]) : 9;
  })();
  const nextSuggestedGrade =
    grades.find((g) => g.gradeNumber === Math.min(12, latestGradeNum + 1)) || grades[0];

  const [academicYearId, setAcademicYearId] = useState(firstAvailableYear?.id || '');
  const [gradeId, setGradeId] = useState(nextSuggestedGrade?.id || '');
  const [sectionId, setSectionId] = useState('');
  const [streamId, setStreamId] = useState(student.latestEnrollment?.streamId || '');
  const [pathway, setPathway] = useState('Returning');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeGrade = grades.find((g) => g.id === gradeId);
  const filteredSections = useMemo(
    () =>
      sections.filter(
        (s) =>
          s.isActive &&
          (!academicYearId || s.academicYearId === academicYearId) &&
          (!gradeId || s.gradeId === gradeId),
      ),
    [sections, academicYearId, gradeId],
  );
  const gradeCurricula = useMemo(
    () =>
      curricula.filter(
        (c) =>
          (!gradeId || c.gradeId === gradeId) &&
          (!streamId || !c.streamId || c.streamId === streamId),
      ),
    [curricula, gradeId, streamId],
  );
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>(() =>
    gradeCurricula.map((c) => c.subjectId),
  );

  const isDuplicateYear = Boolean(academicYearId && enrolledYearIds.has(academicYearId));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const chosenSec = filteredSections.find((s) => s.id === sectionId) || filteredSections[0];
      const res = await fetch(
        `/api/v1/registrar/students/${encodeURIComponent(student.id)}/enroll-year`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            academicYearId,
            gradeId,
            gradeLevel: activeGrade?.name,
            sectionId: chosenSec?.id || undefined,
            streamId: activeGrade?.requiresStream ? streamId || undefined : undefined,
            pathway,
            subjectIds: selectedSubjectIds.length > 0 ? selectedSubjectIds : undefined,
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setErrorMsg(extractApiError(json, 'Could not register student for additional year.'));
        return;
      }
      onSuccess(
        `Registered ${student.fullName} (Permanent ID ${student.studentCode}) for ${json?.student?.academicYear || 'new academic year'} — ${activeGrade?.name || ''}. All previous academic history preserved.`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl border border-slate-200 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B1843] flex items-center gap-1.5">
              <CalendarPlus className="w-4 h-4" />
              Additional Academic Year Enrollment · IC-01 Preserved
            </span>
            <h3 className="text-lg font-bold text-slate-900 font-serif">
              Register {student.fullName} ({student.studentCode})
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="font-bold text-slate-800">
            Permanent Student ID: <span className="font-mono text-[#0B1843]">{student.studentCode}</span>
          </div>
          <div className="text-slate-600">
            Already registered academic years:{' '}
            {(student.enrollments || []).length > 0
              ? (student.enrollments || [])
                  .map((e) => `${e.academicYearName || e.academicYear} (${e.gradeName})`)
                  .join(', ')
              : 'None'}
          </div>
        </div>

        {isDuplicateYear && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              Student {student.studentCode} is already registered in this academic year. Choose a different academic year (or manage section in Section Allocations).
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">New Academic Year</label>
              <select
                required
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isCurrent ? '(Current)' : ''}{' '}
                    {enrolledYearIds.has(y.id) ? '— Already Registered' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Target Grade</label>
              <select
                required
                value={gradeId}
                onChange={(e) => {
                  setGradeId(e.target.value);
                  setSectionId('');
                }}
                className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
              >
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Assign Section</label>
              <select
                value={sectionId || filteredSections[0]?.id || ''}
                onChange={(e) => setSectionId(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
              >
                {filteredSections.length === 0 ? (
                  <option value="">Auto-assign when section created</option>
                ) : (
                  filteredSections.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.occupied >= s.capacity}>
                      {s.name} ({s.occupied}/{s.capacity})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Registration Pathway</label>
              <select
                value={pathway}
                onChange={(e) => setPathway(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="Returning">Returning / Promoted Student</option>
                <option value="Repeating">Repeating Student</option>
                <option value="Transfer">Re-admitted Transfer</option>
              </select>
            </div>
          </div>

          {activeGrade?.requiresStream && (
            <div>
              <label className="font-bold text-slate-700 block mb-1">Academic Stream (G11/G12)</label>
              <select
                value={streamId}
                onChange={(e) => setStreamId(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Select Stream --</option>
                {streams.map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
              </select>
            </div>
          )}

          {gradeCurricula.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="font-bold text-slate-800 block">
                Subjects for Semester 1 &amp; Semester 2 ({selectedSubjectIds.length} selected)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {gradeCurricula.map((c) => {
                  const checked = selectedSubjectIds.includes(c.subjectId);
                  return (
                    <label key={c.id} className="flex items-center gap-1.5 bg-white p-2 rounded border cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedSubjectIds((p) => [...p, c.subjectId]);
                          else setSelectedSubjectIds((p) => p.filter((x) => x !== c.subjectId));
                        }}
                      />
                      <span>{c.subject.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy}
              className="bg-[#0B1843] text-white font-bold px-5"
            >
              {busy ? 'Registering...' : 'Complete Additional Year Registration'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function EditStudentModal({
  student,
  onClose,
  onSuccess,
}: {
  student: RegistrarStudentRow;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [fullName, setFullName] = useState(student.fullName || '');
  const [email, setEmail] = useState(student.email || '');
  const [phone, setPhone] = useState(student.phone || '');
  const [gender, setGender] = useState(student.gender || 'Male');
  const [dateOfBirth, setDateOfBirth] = useState(student.dateOfBirth || '');
  const [address, setAddress] = useState(student.address || '');
  const [accountManagementMode, setAccountManagementMode] = useState<'Self' | 'Guardian'>(
    student.accountManagementMode === 'Guardian' ? 'Guardian' : 'Self',
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone && !isValidEthiopianPhone(phone)) {
      setErrorMsg(ETHIOPIAN_PHONE_FORMAT_MESSAGE);
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/v1/registrar/students/${encodeURIComponent(student.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            gender,
            dateOfBirth: dateOfBirth || undefined,
            address: address.trim(),
            accountManagementMode,
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setErrorMsg(extractApiError(json, 'Failed to update student profile.'));
        return;
      }
      onSuccess(`Updated student record ${student.studentCode} in PostgreSQL.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase text-[#0B1843] flex items-center gap-1.5">
              <Edit3 className="w-3.5 h-3.5" /> Edit Student Record · {student.studentCode}
            </span>
            <h3 className="text-base font-bold text-slate-900 font-serif">{student.fullName}</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="font-bold block mb-1">Full Legal Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">Phone</label>
            <PhoneInput size="sm" value={phone} onChange={setPhone} />
          </div>
          <div>
            <label className="font-bold block mb-1">Gender</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300 bg-white"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>
          <div>
            <label className="font-bold block mb-1">Date of Birth</label>
            <input
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">Account Management Mode</label>
            <select
              value={accountManagementMode}
              onChange={(e) => setAccountManagementMode(e.target.value as 'Self' | 'Guardian')}
              className="w-full p-2 rounded-lg border border-slate-300 bg-white"
            >
              <option value="Self">Self</option>
              <option value="Guardian">Guardian</option>
            </select>
          </div>
        </div>
        <div>
          <label className="font-bold block mb-1">Residential Address</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300"
          />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy} className="bg-[#0B1843] text-white font-bold">
            {busy ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function StudentProfileModal({
  student,
  onClose,
  onOpenRecords,
  onOpenAddYear,
  onOpenEdit,
}: {
  student: RegistrarStudentRow;
  onClose: () => void;
  onOpenRecords: () => void;
  onOpenAddYear: () => void;
  onOpenEdit: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-slate-900/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl border border-slate-200 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="font-mono font-bold text-[#0B1843]">{student.studentCode}</span>
            <h3 className="text-lg font-bold text-slate-900 font-serif">{student.fullName}</h3>
            <p className="text-slate-500">
              Account Mode: <strong>{student.accountManagementMode || 'Self'}</strong> · Lifecycle:{' '}
              <strong>{student.lifecycleStatus}</strong>
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Card className="p-3 bg-slate-50 border-slate-200 space-y-1">
            <span className="font-bold text-slate-800 block uppercase text-[10px]">Identity &amp; Contact</span>
            <div>Username: <span className="font-mono font-semibold">{student.username}</span></div>
            <div>Email: <span className="font-semibold">{student.email}</span></div>
            <div>Phone: <span>{student.phone || '—'}</span></div>
            <div>Gender / DOB: <span>{student.gender} {student.dateOfBirth ? `· ${student.dateOfBirth}` : ''}</span></div>
            <div>Address: <span>{student.address || '—'}</span></div>
          </Card>

          <Card className="p-3 bg-slate-50 border-slate-200 space-y-1">
            <span className="font-bold text-slate-800 block uppercase text-[10px]">Digital ID &amp; Credentials</span>
            <div className="flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5 text-[#0B1843]" />
              Card Serial:{' '}
              <span className="font-mono font-bold text-[#0B1843]">
                {student.activeIdCard?.cardSerial || 'Not Issued'}
              </span>
            </div>
            <div>Account Status: <strong>{student.accountStatus}</strong></div>
            <div>Academic Record Entries: <strong>{student.academicRecordsCount ?? 0}</strong></div>
          </Card>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-[#0B1843]" />
            Multi-Year Enrollments ({student.enrollments?.length || 0})
          </h4>
          {(student.enrollments || []).length === 0 ? (
            <p className="text-slate-400 italic">No enrollments recorded.</p>
          ) : (
            <div className="space-y-1.5">
              {(student.enrollments || []).map((enr) => (
                <div key={enr.id} className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900">
                      {enr.academicYearName || enr.academicYear} · {enr.gradeName}
                    </span>
                    <span className="text-slate-500 ml-2">
                      {enr.sectionName || 'No section'} {enr.streamName ? `· ${enr.streamName}` : ''} ({enr.pathway})
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                    {enr.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
            Linked Guardians ({student.guardians?.length || 0})
          </h4>
          {(student.guardians || []).length === 0 ? (
            <p className="text-slate-400 italic">No guardian accounts linked (Self-managed student).</p>
          ) : (
            <div className="space-y-1.5">
              {(student.guardians || []).map((g) => (
                <div key={g.linkId} className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900">{g.fullName}</span>
                    {g.isPrimary && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                        Primary
                      </span>
                    )}
                    <span className="block text-slate-500">
                      {g.relationshipType} · {g.email} · {g.phone}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      g.verificationStatus === 'Verified'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {g.verificationStatus}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
          <Button size="sm" variant="outline" onClick={onOpenEdit}>
            <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit Info
          </Button>
          <Button size="sm" variant="outline" onClick={onOpenRecords}>
            <Award className="w-3.5 h-3.5 mr-1" /> Academic History &amp; Marks
          </Button>
          <Button size="sm" className="bg-[#0B1843] text-white font-bold" onClick={onOpenAddYear}>
            <CalendarPlus className="w-3.5 h-3.5 mr-1" /> Register Another Academic Year
          </Button>
        </div>
      </div>
    </div>
  );
}
