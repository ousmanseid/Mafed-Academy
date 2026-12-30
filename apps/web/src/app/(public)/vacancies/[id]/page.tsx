'use client';

import React, { useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Briefcase,
  Building,
  Calendar,
  CheckCircle2,
  FileText,
  GraduationCap,
  Loader2,
  Mail,
  Send,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { isValidEthiopianPhone, ETHIOPIAN_PHONE_FORMAT_MESSAGE } from '@mafed/shared';
import { extractApiError } from '@/lib/api-error';

interface PublicVacancyDetail {
  id: string;
  vacancyCode: string;
  title: string;
  departmentName: string;
  subjectName?: string | null;
  requiredMajor?: string | null;
  qualificationRequired: string;
  experienceRequired?: string | null;
  requiredDocuments: string[];
  eligibilityRequirements?: string | null;
  openingsCount: number;
  opensAt: string;
  closesAt: string;
  isOpenForApplications: boolean;
  publishedAt?: string | null;
  status: string;
}

interface ApplicationReceipt {
  applicationId: string;
  applicationCode: string;
  vacancyTitle: string;
  status: string;
  trackingPath: string;
  submittedAt: string;
  emailDelivery?: {
    sent: boolean;
    status: string;
    error?: string;
    missingConfig?: string[];
  };
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export default function PublicVacancyApplicationPage() {
  const params = useParams<{ id: string }>();
  const vacancyId = params?.id || '';

  const [vacancy, setVacancy] = useState<PublicVacancyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState('MALE');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [qualificationSummary, setQualificationSummary] = useState('');
  const [teachingMajor, setTeachingMajor] = useState('');
  const [experienceYears, setExperienceYears] = useState(2);
  const [personalSummary, setPersonalSummary] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ApplicationReceipt | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!vacancyId) return;
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(`/api/v1/public/vacancies/${vacancyId}`, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(await extractApiError(res, 'Vacancy notice is closed or unavailable.'));
        }
        const data = await res.json();
        if (active) {
          setVacancy(data);
          if (data.requiredMajor) setTeachingMajor(data.requiredMajor);
        }
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : 'Unable to load vacancy.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [vacancyId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vacancy) return;
    if (selectedFiles.length === 0) {
      setSubmitError('Please attach your CV and required supporting certificates (PDF/JPEG/PNG).');
      return;
    }
    if (!isValidEthiopianPhone(phone)) {
      setSubmitError(ETHIOPIAN_PHONE_FORMAT_MESSAGE);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const documents = await Promise.all(
        selectedFiles.map(async (f, idx) => ({
          documentLabel:
            vacancy.requiredDocuments[idx] || f.name.replace(/\.[^.]+$/, ''),
          originalFilename: f.name,
          mimeType: f.type || 'application/pdf',
          contentBase64: await readFileAsBase64(f),
        })),
      );

      const res = await fetch(`/api/v1/public/vacancies/${vacancy.id}/apply`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName,
          middleName,
          lastName,
          gender,
          email,
          phone,
          qualificationSummary,
          teachingMajor,
          experienceYears: Number(experienceYears),
          personalSummary,
          documents,
        }),
      });

      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to submit teacher application.'));
      }

      const data: ApplicationReceipt = await res.json();
      setReceipt(data);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Application submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/#announcements"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1843] hover:text-[#B07D4F]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Public Announcements Noticeboard</span>
        </Link>

        <Link
          href="/vacancies/track"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-3 py-1.5 rounded-xl hover:bg-[#E4E9F5]"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Track Existing Application</span>
        </Link>
      </div>

      {loading ? (
        <Card className="p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B1843]" />
          <span>Loading published teacher vacancy...</span>
        </Card>
      ) : loadError || !vacancy ? (
        <Card className="p-8 bg-red-50 border border-red-200 text-red-900 space-y-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <AlertTriangle className="w-4 h-4 text-red-600" />
            <span>Vacancy Unavailable</span>
          </div>
          <p className="text-xs">{loadError || 'This vacancy is closed or does not exist.'}</p>
        </Card>
      ) : (
        <>
          <Card className="p-6 sm:p-8 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2.5 py-0.5 rounded">
                {vacancy.vacancyCode}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded">
                {vacancy.isOpenForApplications ? 'Accepting Applications' : 'Window Closed'}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
              {vacancy.title}
            </h1>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 pt-2">
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-[#0B1843]" />
                <span>Department: <strong>{vacancy.departmentName}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#0B1843]" />
                <span>Major / Subject: <strong>{vacancy.requiredMajor || vacancy.subjectName || 'Teaching'}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0B1843]" />
                <span>Window: <strong>{vacancy.opensAt} – {vacancy.closesAt}</strong></span>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-xs text-slate-700">
              <p><strong>Academic Qualifications:</strong> {vacancy.qualificationRequired}</p>
              {vacancy.experienceRequired && (
                <p><strong>Experience Requirements:</strong> {vacancy.experienceRequired}</p>
              )}
              {vacancy.eligibilityRequirements && (
                <p><strong>Additional Eligibility:</strong> {vacancy.eligibilityRequirements}</p>
              )}
              {vacancy.requiredDocuments.length > 0 && (
                <div>
                  <strong>Required Documents to Upload:</strong>
                  <ul className="list-disc pl-5 mt-1 space-y-0.5">
                    {vacancy.requiredDocuments.map((doc) => (
                      <li key={doc}>{doc}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>

          {receipt ? (
            <Card className="p-6 sm:p-8 bg-white border border-emerald-200 rounded-3xl shadow-md space-y-4">
              <div className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                <h2 className="text-xl font-serif font-black">Application Submitted</h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-700">
                Your application for <strong>{receipt.vacancyTitle}</strong> has been recorded. Please keep your unique reference code:
              </p>
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] uppercase font-bold text-emerald-700 block">
                    Application Reference Code
                  </span>
                  <span className="font-mono text-lg font-black text-[#0B1843]">
                    {receipt.applicationCode}
                  </span>
                </div>
                <Link
                  href={receipt.trackingPath || `/vacancies/track?ref=${encodeURIComponent(receipt.applicationCode)}`}
                  className="px-4 py-2 rounded-xl bg-[#0B1843] text-white text-xs font-bold hover:bg-[#0B1843]/90"
                >
                  Open Personal Application Tracker
                </Link>
              </div>
              <p className="text-[11px] text-slate-600">
                Save your reference code <strong>{receipt.applicationCode}</strong> — you can track your application anytime at{' '}
                <Link href="/vacancies/track" className="font-bold text-[#0B1843] hover:underline">
                  /vacancies/track
                </Link>{' '}
                using your registered email and reference code.
              </p>

              {receipt.emailDelivery && (
                <div
                  className={`p-3.5 rounded-xl border text-xs ${
                    receipt.emailDelivery.sent
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {receipt.emailDelivery.sent ? (
                    <span>Confirmation email dispatched to your submitted email address.</span>
                  ) : (
                    <div>
                      <strong>Your application is saved; confirmation email was not sent ({receipt.emailDelivery.status}):</strong>{' '}
                      {receipt.emailDelivery.error || 'Configured SMTP server unavailable.'}
                      {receipt.emailDelivery.missingConfig && receipt.emailDelivery.missingConfig.length > 0 && (
                        <span>
                          {' '}
                          Configure <code>{receipt.emailDelivery.missingConfig.join(', ')}</code> in server environment to enable automated email delivery. You can still track your application above right now.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Card>
          ) : !vacancy.isOpenForApplications ? (
            <Card className="p-6 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900">
              This vacancy is outside its active application dates ({vacancy.opensAt} to {vacancy.closesAt}).
            </Card>
          ) : (
            <Card className="p-6 sm:p-8 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-5">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-lg font-serif font-black text-slate-900 flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-[#0B1843]" />
                  <span>Submit Teacher Application</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Enter verified contact credentials and attach scanned PDF/image supporting documents.
                </p>
              </div>

              {submitError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">First Name *</label>
                    <Input aria-label="First Name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required className="text-xs rounded-xl" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Middle Name</label>
                    <Input aria-label="Middle Name" value={middleName} onChange={(e) => setMiddleName(e.target.value)} className="text-xs rounded-xl" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Last Name *</label>
                    <Input aria-label="Last Name" value={lastName} onChange={(e) => setLastName(e.target.value)} required className="text-xs rounded-xl" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Email Address *</label>
                    <Input aria-label="Email Address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="applicant@example.com" className="text-xs rounded-xl" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number *</label>
                    <PhoneInput size="sm" value={phone} onChange={setPhone} required />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                    <select
                      aria-label="Gender"
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                    >
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Academic Qualification *</label>
                    <Input aria-label="Academic Qualification"
                      value={qualificationSummary}
                      onChange={(e) => setQualificationSummary(e.target.value)}
                      required
                      placeholder="e.g. M.Sc. in Mathematics, B.Ed."
                      className="text-xs rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Teaching Major *</label>
                    <Input aria-label="Teaching Major"
                      value={teachingMajor}
                      onChange={(e) => setTeachingMajor(e.target.value)}
                      required
                      placeholder="e.g. Mathematics"
                      className="text-xs rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Years of Teaching Experience</label>
                    <Input aria-label="Years of Teaching Experience"
                      type="number"
                      min={0}
                      max={60}
                      value={experienceYears}
                      onChange={(e) => setExperienceYears(Number(e.target.value))}
                      className="text-xs rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Professional Summary / Teaching Statement</label>
                  <textarea
                    aria-label="Professional Summary / Teaching Statement"
                    value={personalSummary}
                    onChange={(e) => setPersonalSummary(e.target.value)}
                    rows={3}
                    placeholder="Summarize subjects taught, grade levels, and curriculum experience..."
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Supporting Documents * (PDF, JPEG, or PNG — CV, Degree, Licenses)
                  </label>
                  <div className="p-4 border border-dashed border-slate-300 rounded-2xl bg-slate-50 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <Upload className="w-4 h-4 text-[#0B1843]" />
                      <input
                        aria-label="Supporting Documents (PDF, JPEG, or PNG — CV, Degree, Licenses)"
                        type="file"
                        multiple
                        accept="application/pdf,image/jpeg,image/png"
                        onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
                        className="text-xs"
                      />
                    </div>
                    {selectedFiles.length > 0 && (
                      <ul className="text-[11px] text-slate-700 space-y-0.5 pt-1">
                        {selectedFiles.map((f) => (
                          <li key={f.name} className="flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-[#0B1843]" />
                            <span>{f.name} ({Math.ceil(f.size / 1024)} KB)</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-6 py-2.5 text-xs font-bold flex items-center gap-2"
                  >
                    <Send className="w-4 h-4 text-[#8A5F38]" />
                    <span>{submitting ? 'Scanning & Submitting...' : 'Submit Application'}</span>
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
