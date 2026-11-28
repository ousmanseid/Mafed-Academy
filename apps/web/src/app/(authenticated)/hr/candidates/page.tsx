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
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrCandidatesPage() {
  const {
    candidates,
    vacancies,
    loading,
    error,
    registerCandidate,
    shortlistCandidate,
    scheduleInterview,
    recordEvaluation,
    submitCandidateToDirector,
  } = useHrStore();
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showRegister, setShowRegister] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Register Candidate form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [vacancyId, setVacancyId] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);

  // Evaluation modal state
  const [evaluatingApp, setEvaluatingApp] = useState<HrCandidateRecord | null>(null);
  const [evalScore, setEvalScore] = useState(85);
  const [evalRec, setEvalRec] = useState('StrongHire');
  const [evalNotes, setEvalNotes] = useState('');

  useEffect(() => {
    const openVac = vacancies.find((v) => v.status !== 'Closed');
    if (!vacancyId && openVac) {
      setVacancyId(openVac.id);
    }
  }, [vacancies, vacancyId]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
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
      await registerCandidate({
        fullName,
        email,
        phone,
        qualifications,
        vacancyId,
        cvFile,
      });
      setShowRegister(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setQualifications('');
      setCvFile(null);
      showToast('Candidate CV scanned, stored privately, and application submitted.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Candidate registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShortlist = async (appId: string) => {
    setFormError(null);
    try {
      await shortlistCandidate(appId);
      showToast('Candidate shortlisted for panel interview.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Shortlist action failed.');
    }
  };

  const handleScheduleInterview = async (appId: string) => {
    setFormError(null);
    try {
      const tomorrow = new Date(Date.now() + 86400000).toISOString();
      await scheduleInterview(appId, tomorrow);
      showToast('Panel interview scheduled.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to schedule interview.');
    }
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evaluatingApp?.latestInterviewId) return;
    setFormError(null);
    try {
      await recordEvaluation(evaluatingApp.latestInterviewId, evalScore, evalRec, evalNotes);
      setEvaluatingApp(null);
      setEvalNotes('');
      showToast('Panel evaluation score saved.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to record evaluation.');
    }
  };

  const handleSubmitToDirector = async (appId: string) => {
    setFormError(null);
    try {
      await submitCandidateToDirector(appId);
      showToast('Candidate forwarded to School Director (ACT-03) for BR-021 hiring sign-off.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to forward candidate.');
    }
  };

  const filteredCandidates = candidates.filter(
    (c) =>
      c.candidateName.toLowerCase().includes(search.toLowerCase()) ||
      c.applicationCode.toLowerCase().includes(search.toLowerCase()) ||
      c.vacancyTitle.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Recruitment Pipeline · WF-05 / UC-17
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Candidate Screening &amp; Interview Evaluations
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Track applicant credentials, pedagogical panel interview scores, and forward selected candidates to the Director.
          </p>
        </div>

        <Button
          onClick={() => setShowRegister((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <UserPlus className="w-4 h-4 text-[#D99B26]" />
          <span>{showRegister ? 'Cancel' : 'Register Applicant'}</span>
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
            Register Applicant &amp; Upload Scanned CV (PDF/Image)
          </h2>
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  placeholder="Candidate full name"
                  className="text-xs rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="candidate@example.com"
                  className="text-xs rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phone</label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251 9..."
                  className="text-xs rounded-xl"
                />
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
              <Input
                value={qualifications}
                onChange={(e) => setQualifications(e.target.value)}
                required
                placeholder="e.g. M.Sc. in Physics, 6 years secondary teaching"
                className="text-xs rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowRegister(false)} className="text-xs rounded-xl">
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl">
                {submitting ? 'Uploading...' : 'Register Candidate'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {evaluatingApp && (
        <Card className="p-6 bg-white border border-amber-200 rounded-3xl shadow-lg space-y-4">
          <h3 className="text-sm font-bold text-slate-900">
            Panel Evaluation: {evaluatingApp.candidateName} ({evaluatingApp.applicationCode})
          </h3>
          <form onSubmit={handleSaveEvaluation} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Score (0 - 100)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={evalScore}
                  onChange={(e) => setEvalScore(Number(e.target.value))}
                  required
                  className="text-xs rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Panel Recommendation</label>
                <select
                  value={evalRec}
                  onChange={(e) => setEvalRec(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="StrongHire">Strong Hire</option>
                  <option value="Hire">Hire</option>
                  <option value="Hold">Hold</option>
                  <option value="Reject">Reject</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Evaluation Notes</label>
              <textarea
                value={evalNotes}
                onChange={(e) => setEvalNotes(e.target.value)}
                rows={2}
                className="w-full p-2.5 border border-slate-200 rounded-xl text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEvaluatingApp(null)} className="text-xs rounded-xl">
                Cancel
              </Button>
              <Button type="submit" className="bg-[#0C3B2E] text-white text-xs font-bold rounded-xl">
                Save Score
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Statutory Hiring Boundary Banner (BR-021) */}
      <Card className="p-5 bg-gradient-to-r from-emerald-50 to-amber-50/60 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <Award className="w-4 h-4 text-emerald-700" />
          <span>Statutory Rule BR-021: Final Teacher Hiring Authority</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Per institutional regulation BR-021 and operational use case UC-40, the HR Officer coordinates
          recruitment screening and interview evaluation panels. However, issuing a final hiring offer requires
          formal sign-off and approval by the <strong>School Director (ACT-03)</strong>.
        </p>
      </Card>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search candidates by name, application reference, or vacancy..."
          className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
        />
      </div>

      {/* Candidates Pipeline Cards */}
      {loading ? (
        <div className="py-12 flex justify-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : filteredCandidates.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200/80 rounded-3xl text-center text-xs text-slate-500">
          No candidate applications registered yet.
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
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        candidate.status === 'SelectedForDirector'
                          ? 'bg-blue-50 text-blue-800 border border-blue-200'
                          : candidate.status === 'Offered' || candidate.status === 'Hired'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : candidate.status === 'Rejected'
                              ? 'bg-red-50 text-red-800 border border-red-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {candidate.status}
                    </span>
                    <span className="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      Applied: {candidate.submittedAt}
                    </span>
                  </div>
                  <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                    {candidate.candidateName}
                  </h3>
                  <span className="text-xs text-slate-600 block">
                    Requisition: <strong>{candidate.vacancyTitle}</strong> ({candidate.vacancyCode})
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {candidate.status === 'Submitted' && (
                    <Button
                      onClick={() => void handleShortlist(candidate.id)}
                      variant="outline"
                      className="text-xs font-bold rounded-xl"
                    >
                      Shortlist
                    </Button>
                  )}
                  {(candidate.status === 'Submitted' || candidate.status === 'Shortlisted') && (
                    <Button
                      onClick={() => void handleScheduleInterview(candidate.id)}
                      variant="outline"
                      className="text-xs font-bold rounded-xl gap-1.5"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Schedule Interview</span>
                    </Button>
                  )}
                  {candidate.status === 'Interviewed' && candidate.latestInterviewId && (
                    <Button
                      onClick={() => setEvaluatingApp(candidate)}
                      variant="outline"
                      className="text-xs font-bold rounded-xl gap-1.5"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Score Panel</span>
                    </Button>
                  )}
                  {(candidate.status === 'Shortlisted' || candidate.status === 'Interviewed') && (
                    <Button
                      onClick={() => void handleSubmitToDirector(candidate.id)}
                      className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl px-4 py-2 flex items-center gap-2 cursor-pointer shadow-xs"
                    >
                      <Send className="w-3.5 h-3.5 text-[#D99B26]" />
                      <span>Submit to Director for Hiring Approval</span>
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-700">
                <div>
                  <span className="text-[10px] text-slate-400 block">Degree / Credentials:</span>
                  <span className="font-semibold text-slate-900">{candidate.degree}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Contact:</span>
                  <span className="font-semibold text-slate-900">{candidate.email || candidate.phone}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Interview Score:</span>
                  <span className="font-bold text-[#0C3B2E]">
                    {candidate.interviewScore !== undefined ? `${candidate.interviewScore} / 100` : 'Pending Score'}
                  </span>
                </div>
              </div>

              {candidate.status === 'SelectedForDirector' && (
                <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-blue-900 flex items-center justify-between">
                  <span>
                    Submitted to the School Director (ACT-03). Awaiting final hiring decision.
                  </span>
                  <span className="text-[10px] font-bold bg-blue-100 px-2 py-0.5 rounded">
                    Director Approval: {candidate.directorApprovalStatus}
                  </span>
                </div>
              )}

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
