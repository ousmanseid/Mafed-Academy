'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  User,
  ShieldCheck,
  QrCode,
  MapPin,
  Phone,
  Mail,
  Calendar,
  Building,
  KeyRound,
  FileEdit,
  CheckCircle,
  AlertCircle,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

export default function StudentProfilePage() {
  const {
    profile,
    enrollments,
    guardians,
    digitalIdCard,
    updateContactInfo,
    createServiceRequest,
  } = useStudentStore();

  // Contact info edit state
  const [phone, setPhone] = useState(profile.phone);
  const [addressSubcity, setAddressSubcity] = useState(profile.addressSubcity);
  const [addressCity, setAddressCity] = useState(profile.addressCity);
  const [contactSaved, setContactSaved] = useState(false);

  useEffect(() => {
    setPhone(profile.phone || '');
    setAddressSubcity(profile.addressSubcity || '');
    setAddressCity(profile.addressCity || '');
  }, [profile.addressCity, profile.addressSubcity, profile.phone]);

  const activeCardSerial = profile.cardSerial || digitalIdCard?.cardSerial || '';

  // Correction request modal state
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionSubject, setCorrectionSubject] = useState('');
  const [correctionDetails, setCorrectionDetails] = useState('');
  const [correctionSuccessTicket, setCorrectionSuccessTicket] = useState<string | null>(null);

  // Change password modal state
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    updateContactInfo(phone, addressSubcity, addressCity);
    setContactSaved(true);
    setTimeout(() => setContactSaved(false), 3000);
  };

  const handleCorrectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionSubject || !correctionDetails) return;
    const ticket = createServiceRequest(
      'Document Request',
      'HIGH',
      `Official Record Correction: ${correctionSubject}`,
      correctionDetails
    );
    setCorrectionSuccessTicket(ticket);
    setTimeout(() => {
      setCorrectionModalOpen(false);
      setCorrectionSuccessTicket(null);
      setCorrectionSubject('');
      setCorrectionDetails('');
    }, 2000);
  };

  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setIsUpdatingPassword(true);
    try {
      const res = await fetch('/api/v1/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setPasswordError(json?.error?.message || json?.error || json?.message || 'Unable to change password.');
        return;
      }
      setPasswordSuccess(true);
      setTimeout(() => {
        setPasswordSuccess(false);
        setPasswordModalOpen(false);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }, 2000);
    } catch (err: any) {
      setPasswordError(err?.message || 'Network error updating password.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-stitch-primary to-stitch-primary-800 text-stitch-gold flex items-center justify-center font-bold text-xl font-heading shadow-inner">
            {profile.firstName?.[0] || profile.fullName?.[0] || 'S'}
            {profile.lastName?.[0] || profile.middleName?.[0] || ''}
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
              <ShieldCheck className="w-4 h-4 text-stitch-gold" />
              <span>Verified Institutional Profile · IC-01 Permanent Identity</span>
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
              {profile.fullName}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Grade {profile.grade} · Section {profile.section} · {profile.stream}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCardSerial ? (
            <Link
              href={`/verify/id-card/${activeCardSerial}`}
              target="_blank"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stitch-surface border border-stitch-border text-slate-800 text-xs font-bold hover:bg-slate-100 transition-colors shadow-2xs"
            >
              <QrCode className="w-4 h-4 text-stitch-gold-700" />
              <span>Digital ID Card</span>
            </Link>
          ) : (
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 text-xs font-semibold">
              <QrCode className="w-4 h-4 text-slate-400" />
              <span>ID Card Pending Issuance</span>
            </span>
          )}

          <Button
            onClick={() => setPasswordModalOpen(true)}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <KeyRound className="w-4 h-4 mr-1 text-slate-600" />
            Change Password
          </Button>

          <Button
            onClick={() => setCorrectionModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
          >
            <FileEdit className="w-4 h-4 mr-1" />
            Request Record Correction
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Official Student Profile: Academic enrollment details, student identification number, and guardian records are legally managed by the Registrar Office. Only personal contact details may be updated directly."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Official Read-Only Enrollment Data */}
        <div className="lg:col-span-2 space-y-6">
          {/* Official Academic Enrollment */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-stitch-primary" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Official Enrollment Record</h3>
                  <p className="text-xs text-slate-500">Dual-signed registrar registry details (Read-only)</p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" />
                {profile.enrollmentStatus || 'Active'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Permanent Student ID (IC-01)
                </span>
                <span className="text-sm font-mono font-bold text-slate-900 mt-1 block">
                  {profile.studentIdNumber || '—'}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">Never reassigned or reused</span>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Digital Card Serial
                </span>
                <span className="text-sm font-mono font-bold text-slate-900 mt-1 block">
                  {activeCardSerial || 'Pending Issuance'}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">HMAC-SHA256 authenticated QR</span>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Academic Level &amp; Section
                </span>
                <span className="text-sm font-bold text-slate-900 mt-1 block">
                  {profile.grade || 'Enrolled'} · {profile.section || 'Pending Placement'}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">Official section placement</span>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Academic Stream &amp; Account Mode
                </span>
                <span className="text-sm font-bold text-stitch-primary mt-1 block">
                  {profile.stream || 'General Curriculum'}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">
                  Account Mode: <strong className="text-slate-800">{profile.accountManagementMode || 'Guardian'}</strong>
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Campus &amp; Cohort
                </span>
                <span className="text-sm font-bold text-slate-900 mt-1 block">
                  {profile.campus || 'MAFED Academy Main Campus'}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Academic Year: {profile.academicYear || 'Current'}
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Academic Advisement
                </span>
                <span className="text-sm font-bold text-slate-900 mt-1 block">
                  {profile.homeroomTeacher || 'Assigned via Registrar Roster'}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  {profile.homeroomTeacherEmail || profile.email || ''}
                </span>
              </div>
            </div>

            {enrollments.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5">
                  Academic Year Enrollment History ({enrollments.length})
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {enrollments.map((enr: any) => (
                    <div
                      key={enr.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {enr.academicYearName || enr.academicYear} · {enr.gradeName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {enr.sectionName ? `Section ${enr.sectionName}` : 'Pending Placement'} · {enr.pathway || 'Standard'}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {enr.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Editable Contact Information */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <User className="w-5 h-5 text-stitch-gold-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Personal Contact Information</h3>
                  <p className="text-xs text-slate-500">Student communication details. Changes take effect immediately.</p>
                </div>
              </div>
            </div>

            {contactSaved && (
              <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-800">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Contact information successfully updated and synchronized.</span>
              </div>
            )}

            <form onSubmit={handleSaveContact} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Primary Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                      className="w-full text-xs pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Email Address (Official)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="email"
                      value={profile.email}
                      disabled
                      className="w-full text-xs pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-500 font-medium cursor-not-allowed"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Residential Subcity
                  </label>
                  <input
                    type="text"
                    value={addressSubcity}
                    onChange={(e) => setAddressSubcity(e.target.value)}
                    required
                    className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    value={addressCity}
                    onChange={(e) => setAddressCity(e.target.value)}
                    required
                    className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                >
                  Save Contact Information
                </Button>
              </div>
            </form>
          </Card>
        </div>

        {/* Right Column: Guardian Details & Digital ID Card */}
        <div className="space-y-6">
          {/* Guardian / Parent Information */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-stitch-gold-700" />
                <h3 className="text-sm font-bold text-slate-900">Account &amp; Guardianship</h3>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                {profile.accountManagementMode || 'Guardian'}
              </span>
            </div>

            {guardians.length === 0 ? (
              <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                {profile.accountManagementMode === 'Self'
                  ? 'Self-Managed Student Account (ACT-11). No guardian portal account is currently linked.'
                  : 'No active guardian link is attached yet. Contact the Registrar Office to link or verify a guardian.'}
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs">
                {guardians.map((g: any) => (
                  <div key={g.linkId} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{g.fullName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          g.verificationStatus === 'Verified'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {g.verificationStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {g.relationshipType} {g.isPrimary ? '· Primary Guardian' : ''}
                    </p>
                    {g.phone && <p className="text-[11px] font-mono text-slate-700">{g.phone}</p>}
                    {g.email && <p className="text-[11px] text-slate-600">{g.email}</p>}
                  </div>
                ))}

                <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                  <p>
                    To change or verify linked guardian details, supporting documentation must be reviewed by the Registrar Office.
                  </p>
                </div>
              </div>
            )}
          </Card>

          {/* Digital ID Preview Card */}
          <Card className="p-6 bg-gradient-to-br from-stitch-primary to-stitch-primary-900 text-white rounded-2xl shadow-lg relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <GraduationCap className="w-32 h-32" />
            </div>

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold tracking-widest uppercase text-stitch-gold">
                    MAFED SECONDARY ACADEMY
                  </span>
                  <h4 className="text-sm font-bold mt-0.5">STUDENT IDENTIFICATION</h4>
                </div>
                <div className="w-8 h-8 rounded-lg bg-stitch-gold text-slate-900 flex items-center justify-center font-bold text-xs">
                  ID
                </div>
              </div>

              <div className="pt-2">
                <p className="text-lg font-bold font-heading">{profile.fullName}</p>
                <p className="text-xs text-stitch-gold-300 font-mono mt-0.5">{profile.studentIdNumber}</p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-white/20">
                <div>
                  <span className="text-white/60 block text-[9px] uppercase">Grade &amp; Stream</span>
                  <span className="font-semibold">
                    {profile.grade} {profile.section} · {profile.stream || 'General'}
                  </span>
                </div>
                <div>
                  <span className="text-white/60 block text-[9px] uppercase">Campus</span>
                  <span className="font-semibold">{profile.campus || 'MAFED Main'}</span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between">
                <span className="text-[10px] text-white/70 font-mono">
                  Serial: {activeCardSerial || 'Not Issued'}
                </span>
                {activeCardSerial ? (
                  <Link
                    href={`/verify/id-card/${activeCardSerial}`}
                    target="_blank"
                    className="px-2.5 py-1 rounded bg-white text-slate-900 text-[10px] font-bold hover:bg-slate-100 transition-colors flex items-center gap-1"
                  >
                    <QrCode className="w-3 h-3 text-stitch-primary" />
                    <span>Verify</span>
                  </Link>
                ) : (
                  <span className="px-2.5 py-1 rounded bg-white/10 text-white/70 text-[10px] font-semibold">
                    Pending
                  </span>
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Record Correction Request Modal */}
      {correctionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileEdit className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">Request Official Record Correction</h3>
              </div>
              <button
                onClick={() => setCorrectionModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {correctionSuccessTicket ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Correction Request Submitted!</h4>
                <p className="text-xs text-slate-500">
                  Your ticket has been logged under tracking code <strong className="font-mono text-slate-800">{correctionSuccessTicket}</strong> and forwarded to the Registrar Office.
                </p>
              </div>
            ) : (
              <form onSubmit={handleCorrectionSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Subject / Field to Correct
                  </label>
                  <input
                    type="text"
                    value={correctionSubject}
                    onChange={(e) => setCorrectionSubject(e.target.value)}
                    placeholder="e.g. Birthdate typo, legal middle name spelling"
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Explanation & Evidence Details
                  </label>
                  <textarea
                    rows={4}
                    value={correctionDetails}
                    onChange={(e) => setCorrectionDetails(e.target.value)}
                    placeholder="Describe the discrepancy and attach relevant documents (e.g., Kebele ID, Birth Certificate)..."
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCorrectionModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Submit Ticket
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* Change Password Modal */}
      {passwordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-md w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-base font-bold text-slate-900">Change Portal Password</h3>
              </div>
              <button
                onClick={() => setPasswordModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {passwordSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Password Changed Successfully!</h4>
                <p className="text-xs text-slate-500">
                  Your credentials have been securely updated in the authentication service.
                </p>
              </div>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="space-y-4 mt-4">
                {passwordError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    placeholder="Min. 8 characters"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPasswordModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Update Password
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
