'use client';

import React, { useState, useEffect } from 'react';
import { useHrStore, HrCandidateRecord } from '@/lib/use-hr-store';
import {
  Search,
  Award,
  Send,
  CheckCircle2,
  UserPlus,
  Calendar,
  ClipboardCheck,
  AlertTriangle,
  Loader2,
  FileText,
  Download,
  XCircle,
  UserCheck,
  Clock,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const LIFECYCLE_STATUSES = [
  'ALL',
  'Submitted',
  'UnderReview',
  'Shortlisted',
  'InterviewScheduled',
  'InterviewCompleted',
  'RecommendedForHiring',
  'AwaitingDirectorApproval',
  'Approved',
  'OfferIssued',
  'OfferAccepted',
  'OfferDeclined',
  'Hired',
  'Rejected',
  'Closed',
];

export default function HrCandidatesPage() {
  const {
    candidates,
    vacancies,
    loading,
    error,
    registerCandidate,
    reviewApplication,
    shortlistCandidate,
    rejectCandidate,
    scheduleInterview,
    rescheduleInterview,
    recordEvaluation,
    recommendForHiring,
    submitCandidateToDirector,
    issueEmploymentOffer,
    onboardHiredCandidate,
    closeApplication,
  } = useHrStore();

  const [search, setSearch] = useState('');
  const [vacancyFilter, setVacancyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showRegister, setShowRegister] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Manual candidate registration form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [vacancyId, setVacancyId] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);

  // Active review modal/panel
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [notesInput, setNotesInput] = useState('');
  const [qualVerifiedInput, setQualVerifiedInput] = useState(false);

  // Schedule / reschedule interview form
  const [interviewDate, setInterviewDate] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 16),
  );
  const [interviewLocation, setInterviewLocation] = useState('MAFED Academy Campus — HR Boardroom');
  const [interviewNotes, setInterviewNotes] = useState('');

  // Evaluation form
  const [evalScore, setEvalScore] = useState(85);
  const [evalRec, setEvalRec] = useState('StrongHire');
  const [evalNotes, setEvalNotes] = useState('');

  // Reject form
  const [rejectReason, setRejectReason] = useState('');

  // Offer form
  const [offerSalary, setOfferSalary] = useState(26000);
  const [offerContractType, setOfferContractType] = useState<'Permanent' | 'FixedTerm' | 'Probation'>('Permanent');
  const [offerStartDate, setOfferStartDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]!);

  useEffect(() => {
    const openVac = vacancies.find((v) => v.status !== 'Closed');
    if (!vacancyId && openVac) {
      setVacancyId(openVac.id);
    }
  }, [vacancies, vacancyId]);

  const activeApp: HrCandidateRecord | null =
    candidates.find((c) => c.id === activeAppId) || null;

  const openApplicationReview = (app: HrCandidateRecord) => {
    setActiveAppId(app.id);
    setNotesInput(app.internalNotes || '');
    setQualVerifiedInput(Boolean(app.qualificationsVerified));
    if (app.latestInterview) {
      setInterviewDate(new Date(app.latestInterview.scheduledAt).toISOString().slice(0, 16));
      setInterviewLocation(app.latestInterview.locationOrLink || 'MAFED Academy Campus');
      setInterviewNotes(app.latestInterview.interviewNotes || '');
    }
  };

  const notifyResult = (msg: string, emailDelivery?: any) => {
    let suffix = '';
    if (emailDelivery && !emailDelivery.sent) {
      const missing = emailDelivery.missingConfig?.join(', ');
      suffix = ` (Email status: ${emailDelivery.status}${missing ? ` — configure ${missing}` : ''})`;
    }
    setFeedback(`${msg}${suffix}`);
    setTimeout(() => setFeedback(null), 5500);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cvFile) {
      setFormError('Please select a PDF, JPEG, or PNG CV file for security screening.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await registerCandidate({ fullName, email, phone, qualifications, vacancyId, cvFile });
      setShowRegister(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setQualifications('');
      setCvFile(null);
      notifyResult('Candidate CV scanned, stored privately, and application recorded.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Candidate registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (fn: () => Promise<any>, successMsg: string) => {
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fn();
      notifyResult(successMsg, res?.emailDelivery);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredCandidates = candidates.filter((c) => {
    const matchesSearch =
      c.candidateName.toLowerCase().includes(search.toLowerCase()) ||
      c.applicationCode.toLowerCase().includes(search.toLowerCase()) ||
      c.vacancyTitle.toLowerCase().includes(search.toLowerCase()) ||
      (c.teachingMajor || '').toLowerCase().includes(search.toLowerCase());
    const matchesVacancy = vacancyFilter === 'ALL' || c.vacancyId === vacancyFilter;
    const matchesStatus = statusFilter === 'ALL' || c.status === statusFilter;
    return matchesSearch && matchesVacancy && matchesStatus;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Recruitment Pipeline · WF-05 / UC-17
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Candidate Screening, Review &amp; Onboarding
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Review real vacancy applications, download verified documents, schedule interviews, submit hiring recommendations for Director sign-off (BR-021), issue offers, and onboard teachers.
          </p>
        </div>

        <Button
          onClick={() => setShowRegister((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <UserPlus className="w-4 h-4 text-[#D99B26]" />
          <span>{showRegister ? 'Cancel' : 'Register Walk-In Applicant'}</span>
        </Button>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      {showRegister && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-lg space-y-4">
          <h2 className="text-base font-serif font-black text-slate-900 border-b border-slate-100 pb-2">
            Register Walk-In Applicant &amp; Upload Scanned CV (PDF/Image)
          </h2>
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email</label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="text-xs rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phone</label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="text-xs rounded-xl" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Target Vacancy</label>
                <select
                  value={vacancyId}
                  onChange={(e) => setVacancyId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="">Select vacancy...</option>
                  {vacancies
                    .filter((v) => v.status !== 'Closed')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vacancyCode} · {v.title}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">CV Upload (PDF/JPEG/PNG)</label>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(e) => setCvFile(e.target.files?.[0] ?? null)}
                  required
                  className="w-full text-xs border border-slate-200 rounded-xl p-1.5 bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Qualifications Summary</label>
              <Input value={qualifications} onChange={(e) => setQualifications(e.target.value)} required className="text-xs rounded-xl" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowRegister(false)} className="text-xs rounded-xl">Cancel</Button>
              <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl">
                {submitting ? 'Uploading...' : 'Register Candidate'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Full Application Review Dossier Panel */}
      {activeApp && (
        <Card className="p-6 bg-white border-2 border-[#0C3B2E]/25 rounded-3xl shadow-xl space-y-5">
          <div className="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                  {activeApp.applicationCode}
                </span>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-900 text-white">
                  {activeApp.status}
                </span>
              </div>
              <h2 className="text-lg font-serif font-black text-slate-900 mt-2">
                {activeApp.candidateName} — {activeApp.vacancyTitle}
              </h2>
              <p className="text-xs text-slate-500">
                {activeApp.email} · {activeApp.phone} · Major: {activeApp.teachingMajor || 'Unspecified'} · Experience: {activeApp.yearsExperience} yrs
              </p>
            </div>
            <button type="button" onClick={() => setActiveAppId(null)} className="p-1 text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            {/* Documents & Qualification Verification */}
            <div className="space-y-3 bg-slate-50 rounded-2xl p-4 border border-slate-100">
              <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#0C3B2E]" />
                <span>Submitted Documents &amp; Evaluation Notes</span>
              </h3>
              <p className="text-slate-700"><strong>Qualification Summary:</strong> {activeApp.degree}</p>
              {activeApp.personalSummary && (
                <p className="text-slate-600"><strong>Personal Statement:</strong> {activeApp.personalSummary}</p>
              )}
              <div className="space-y-1.5">
                <strong className="block text-[11px] uppercase text-slate-500">Uploaded Documents</strong>
                {!activeApp.attachments || activeApp.attachments.length === 0 ? (
                  <p className="text-slate-400">No attachments found.</p>
                ) : (
                  activeApp.attachments.map((att) => (
                    <a
                      key={att.documentFileId}
                      href={att.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-200 hover:border-[#0C3B2E] text-xs font-semibold text-[#0C3B2E]"
                    >
                      <span>{att.label} ({att.originalFilename})</span>
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  ))
                )}
              </div>

              <div className="pt-2 space-y-2 border-t border-slate-200">
                <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qualVerifiedInput}
                    onChange={(e) => setQualVerifiedInput(e.target.checked)}
                  />
                  <span>Academic qualifications &amp; teaching credentials verified</span>
                </label>
                <textarea
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  rows={2}
                  placeholder="Internal HR evaluation notes..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void runAction(
                        () =>
                          reviewApplication(activeApp.id, {
                            internalNotes: notesInput,
                            qualificationsVerified: qualVerifiedInput,
                            moveToUnderReview: true,
                          }),
                        'Evaluation notes and verification status saved.',
                      )
                    }
                    className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl"
                  >
                    Save Review &amp; Notes
                  </Button>
                  {['Submitted', 'UnderReview'].includes(activeApp.status) && (
                    <Button
                      type="button"
                      disabled={submitting}
                      variant="outline"
                      onClick={() =>
                        void runAction(
                          () => shortlistCandidate(activeApp.id, notesInput || undefined),
                          'Candidate shortlisted.',
                        )
                      }
                      className="text-xs font-bold rounded-xl"
                    >
                      Shortlist Candidate
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Stage Actions: Interview / Score / Director / Offer / Onboard / Reject */}
            <div className="space-y-4">
              {['Submitted', 'UnderReview', 'Shortlisted', 'InterviewScheduled', 'InterviewCompleted'].includes(activeApp.status) && (
                <div className="p-4 rounded-2xl border border-slate-200 space-y-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{activeApp.latestInterview ? 'Reschedule Interview' : 'Schedule Interview'}</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input
                      type="datetime-local"
                      value={interviewDate}
                      onChange={(e) => setInterviewDate(e.target.value)}
                      className="text-xs rounded-xl"
                    />
                    <Input
                      value={interviewLocation}
                      onChange={(e) => setInterviewLocation(e.target.value)}
                      placeholder="Location or video link"
                      className="text-xs rounded-xl"
                    />
                  </div>
                  <Input
                    value={interviewNotes}
                    onChange={(e) => setInterviewNotes(e.target.value)}
                    placeholder="Instructions / panel notes..."
                    className="text-xs rounded-xl"
                  />
                  <Button
                    type="button"
                    disabled={submitting}
                    variant="outline"
                    onClick={() =>
                      void runAction(
                        () =>
                          activeApp.latestInterview
                            ? rescheduleInterview(
                                activeApp.latestInterview.id,
                                new Date(interviewDate).toISOString(),
                                interviewLocation,
                                interviewNotes,
                              )
                            : scheduleInterview(
                                activeApp.id,
                                new Date(interviewDate).toISOString(),
                                interviewLocation,
                                interviewNotes,
                              ),
                        activeApp.latestInterview
                          ? 'Interview rescheduled.'
                          : 'Interview scheduled.',
                      )
                    }
                    className="text-xs font-bold rounded-xl"
                  >
                    {activeApp.latestInterview ? 'Update Interview Schedule' : 'Send Interview Invitation'}
                  </Button>
                </div>
              )}

              {activeApp.latestInterview && ['InterviewScheduled', 'InterviewCompleted', 'Shortlisted'].includes(activeApp.status) && (
                <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-amber-700" />
                    <span>Record Interview Outcome &amp; Score</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="number" min={0} max={100} value={evalScore} onChange={(e) => setEvalScore(Number(e.target.value))} className="text-xs rounded-xl bg-white" />
                    <select value={evalRec} onChange={(e) => setEvalRec(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                      <option value="StrongHire">Strong Hire</option>
                      <option value="Hire">Hire</option>
                      <option value="Hold">Hold</option>
                      <option value="Reject">Reject</option>
                    </select>
                  </div>
                  <Input value={evalNotes} onChange={(e) => setEvalNotes(e.target.value)} placeholder="Interview outcome summary..." className="text-xs rounded-xl bg-white" />
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void runAction(
                        () => recordEvaluation(activeApp.latestInterview!.id, evalScore, evalRec, evalNotes, evalNotes),
                        'Interview outcome recorded.',
                      )
                    }
                    className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl"
                  >
                    Complete Interview &amp; Save Score
                  </Button>
                </div>
              )}

              {['Shortlisted', 'InterviewCompleted'].includes(activeApp.status) && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={submitting}
                    variant="outline"
                    onClick={() =>
                      void runAction(
                        () => recommendForHiring(activeApp.id, notesInput || undefined),
                        'Candidate marked Recommended for Hiring.',
                      )
                    }
                    className="text-xs font-bold rounded-xl"
                  >
                    Prepare Hiring Recommendation
                  </Button>
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void runAction(
                        () => submitCandidateToDirector(activeApp.id, notesInput || undefined),
                        'Submitted to School Director (ACT-03) for hiring approval.',
                      )
                    }
                    className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5 text-[#D99B26]" />
                    <span>Submit for Director Approval (BR-021)</span>
                  </Button>
                </div>
              )}

              {activeApp.status === 'RecommendedForHiring' && (
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    void runAction(
                      () => submitCandidateToDirector(activeApp.id, notesInput || undefined),
                      'Forwarded recommendation to School Director.',
                    )
                  }
                  className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5 text-[#D99B26]" />
                  <span>Forward to School Director</span>
                </Button>
              )}

              {activeApp.status === 'Approved' && (
                <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 space-y-2">
                  <h4 className="font-bold text-emerald-900">Director Approved — Issue Employment Offer</h4>
                  <div className="grid grid-cols-3 gap-2">
                    <Input type="number" min={1} value={offerSalary} onChange={(e) => setOfferSalary(Number(e.target.value))} placeholder="Salary ETB" className="text-xs bg-white rounded-xl" />
                    <select value={offerContractType} onChange={(e) => setOfferContractType(e.target.value as any)} className="px-2 py-2 rounded-xl border border-slate-200 bg-white text-xs">
                      <option value="Permanent">Permanent</option>
                      <option value="FixedTerm">FixedTerm</option>
                      <option value="Probation">Probation</option>
                    </select>
                    <Input type="date" value={offerStartDate} onChange={(e) => setOfferStartDate(e.target.value)} className="text-xs bg-white rounded-xl" />
                  </div>
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void runAction(
                        () =>
                          issueEmploymentOffer(activeApp.id, {
                            salaryEtb: Number(offerSalary),
                            contractType: offerContractType,
                            startDate: offerStartDate,
                          }),
                        'Employment offer issued to applicant.',
                      )
                    }
                    className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl"
                  >
                    Issue Employment Offer
                  </Button>
                </div>
              )}

              {activeApp.status === 'OfferAccepted' && (
                <div className="p-4 rounded-2xl border border-emerald-300 bg-emerald-50 space-y-2">
                  <h4 className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4" />
                    <span>Offer Accepted — Complete Employee Onboarding</span>
                  </h4>
                  <p className="text-[11px] text-emerald-800">
                    Creates 1 unique Employee ID, active Employment Contract, 1 PendingActivation Teacher account, and dispatches account activation email (never plaintext password).
                  </p>
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void runAction(
                        () => onboardHiredCandidate(activeApp.id),
                        'Teacher onboarded! Single employee profile and PendingActivation user account created.',
                      )
                    }
                    className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl"
                  >
                    Create Employee Record &amp; Provision Account
                  </Button>
                </div>
              )}

              {!['Hired', 'Closed', 'Rejected', 'AwaitingDirectorApproval'].includes(activeApp.status) && (
                <div className="p-3 rounded-2xl border border-red-200 bg-red-50/40 space-y-2">
                  <div className="flex gap-2">
                    <Input
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Rejection rationale (min 5 chars)..."
                      className="text-xs bg-white rounded-xl"
                    />
                    <Button
                      type="button"
                      disabled={submitting}
                      variant="outline"
                      onClick={() =>
                        void runAction(
                          () => rejectCandidate(activeApp.id, rejectReason),
                          'Application marked Rejected.',
                        )
                      }
                      className="text-red-700 border-red-200 text-xs font-bold rounded-xl shrink-0"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                    </Button>
                  </div>
                </div>
              )}

              {!['Hired', 'Closed'].includes(activeApp.status) && (
                <Button
                  type="button"
                  disabled={submitting}
                  variant="outline"
                  onClick={() =>
                    void runAction(
                      () => closeApplication(activeApp.id, 'Application closed by HR'),
                      'Application moved to Closed.',
                    )
                  }
                  className="text-xs text-slate-600 rounded-xl"
                >
                  Close Application File
                </Button>
              )}
            </div>
          </div>

          {activeApp.statusHistory && activeApp.statusHistory.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Immutable Transition Audit History</span>
              </h4>
              <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 bg-slate-50 rounded-xl px-3 border border-slate-100 text-[11px]">
                {activeApp.statusHistory.map((h) => (
                  <div key={h.id} className="py-2 flex items-center justify-between gap-2">
                    <span>
                      <strong>{h.toStatus}</strong> ({h.changedByActorCode || 'SYSTEM'})
                      {h.comment ? ` — ${h.comment}` : ''}
                    </span>
                    <span className="text-slate-400 shrink-0">
                      {new Date(h.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate, ref code, major..."
            className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
          />
        </div>
        <select
          value={vacancyFilter}
          onChange={(e) => setVacancyFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">All Vacancies</option>
          {vacancies.map((v) => (
            <option key={v.id} value={v.id}>
              {v.vacancyCode} · {v.title}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700"
        >
          {LIFECYCLE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st === 'ALL' ? 'All Lifecycle Stages' : st}
            </option>
          ))}
        </select>
      </div>

      {/* Statutory Hiring Boundary Banner (BR-021) */}
      <Card className="p-4 bg-gradient-to-r from-emerald-50 to-amber-50/60 border border-emerald-200/80 rounded-2xl text-xs text-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <Award className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>BR-021 Enforced: School Director (ACT-03) approves final hiring recommendations before HR issues formal offers.</span>
        </div>
      </Card>

      {loading ? (
        <div className="py-12 flex justify-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : filteredCandidates.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200/80 rounded-3xl text-center text-xs text-slate-500">
          No candidate applications match your filters.
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredCandidates.map((candidate) => (
            <Card
              key={candidate.id}
              className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                      {candidate.applicationCode}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                      {candidate.status}
                    </span>
                    {candidate.qualificationsVerified && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Qualifications Verified
                      </span>
                    )}
                    {candidate.hiredEmployeeCode && (
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#0C3B2E] text-white">
                        Employee: {candidate.hiredEmployeeCode}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-serif font-bold text-slate-900 mt-1">
                    {candidate.candidateName}
                  </h3>
                  <span className="text-xs text-slate-600 block">
                    Vacancy: <strong>{candidate.vacancyTitle}</strong> ({candidate.vacancyCode}) · Applied {candidate.submittedAt}
                  </span>
                </div>

                <Button
                  onClick={() => openApplicationReview(candidate)}
                  className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl px-4 py-2 shrink-0"
                >
                  Open Review &amp; Actions
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-700">
                <div>
                  <span className="text-[10px] text-slate-400 block">Qualifications:</span>
                  <span className="font-semibold text-slate-900">{candidate.degree}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Teaching Major &amp; Exp:</span>
                  <span className="font-semibold text-slate-900">
                    {candidate.teachingMajor || 'General'} ({candidate.yearsExperience} yrs)
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Contact:</span>
                  <span className="font-semibold text-slate-900">{candidate.email || candidate.phone}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Interview Score:</span>
                  <span className="font-bold text-[#0C3B2E]">
                    {candidate.interviewScore !== undefined ? `${candidate.interviewScore} / 100` : 'Pending'}
                  </span>
                </div>
              </div>

              {candidate.rejectionReason && (
                <div className="p-3 bg-red-50 rounded-xl border border-red-100 text-xs text-red-900">
                  <strong>Decision Notice:</strong> {candidate.rejectionReason}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
