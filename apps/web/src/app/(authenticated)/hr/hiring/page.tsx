'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useHrStore, type HrCandidateRecord } from '@/lib/use-hr-store';
import { useVisiblePoll } from '@/lib/use-visible-poll';
import {
  Award,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Building,
  AlertTriangle,
  Loader2,
  UserCheck,
  Send,
  RefreshCw,
  FileSignature,
  Mail,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type ContractType = 'Permanent' | 'FixedTerm' | 'Probation';

interface ContractForm {
  positionTitle: string;
  contractType: ContractType;
  salaryEtb: string;
  startDate: string;
  endDate: string;
  benefits: string;
  workingHours: string;
  otherTerms: string;
  expiresInDays: string;
}

const PENDING_DIRECTOR = ['AwaitingDirectorApproval', 'SelectedForDirector', 'RecommendedForHiring'];

/** Human label for the canonical stage the API derives (no second Director approval after acceptance). */
function stageLabel(item: HrCandidateRecord): { label: string; tone: string } {
  if (PENDING_DIRECTOR.includes(item.status)) {
    return { label: 'Awaiting Director Approval', tone: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  switch (item.status) {
    case 'Approved':
      return { label: 'Director Approved — Contract Not Sent', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' };
    case 'OfferIssued':
      return item.contractStatus === 'EXPIRED'
        ? { label: 'Contract Link Expired', tone: 'bg-amber-50 text-amber-800 border-amber-200' }
        : { label: 'Contract Sent — Awaiting Candidate', tone: 'bg-sky-50 text-sky-800 border-sky-200' };
    case 'OfferAccepted':
      return {
        label: 'Contract Accepted — Awaiting Teacher Registration',
        tone: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'OfferDeclined':
      return { label: 'Contract Declined by Candidate', tone: 'bg-red-50 text-red-700 border-red-200' };
    case 'Hired':
      return { label: 'Teacher Registered', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'Rejected':
      return { label: 'Rejected', tone: 'bg-red-50 text-red-700 border-red-200' };
    default:
      return { label: item.status, tone: 'bg-slate-100 text-slate-800 border-slate-200' };
  }
}

function defaultForm(item: HrCandidateRecord): ContractForm {
  return {
    positionTitle: item.vacancyTitle || '',
    contractType: 'Permanent',
    salaryEtb: '',
    startDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]!,
    endDate: '',
    benefits: '',
    workingHours: '',
    otherTerms: '',
    expiresInDays: '7',
  };
}

function deliveryText(res: any, sentText: string): string {
  const d = res?.emailDelivery;
  if (d?.sent) return sentText;
  return `Email not confirmed by the mail provider (${d?.status || 'SMTP not configured'}). Use "Resend" once email is configured.`;
}

export default function HrHiringDocketPage() {
  const {
    hiringDocket,
    refreshHiringDocket,
    loading,
    error,
    issueEmploymentOffer,
    resendContractOffer,
    onboardHiredCandidate,
    resendEmployeeActivation,
  } = useHrStore();
  // Candidates accept/decline from their email link; keep the docket current while HR has it open.
  useVisiblePoll(refreshHiringDocket, 60_000);

  const [busyId, setBusyId] = useState<string | null>(null);
  // Kept until dismissed: an unreachable link must not disappear with the success toast.
  const noteLinkWarning = (res: any) => {
    const linkWarning = res?.emailDelivery?.linkWarning;
    if (linkWarning) {
      toast.warning('Email link not reachable from other devices.', { description: linkWarning, durationMs: 0 });
    }
  };
  const [formFor, setFormFor] = useState<string | null>(null);
  const [form, setForm] = useState<ContractForm | null>(null);
  const [expandedContractId, setExpandedContractId] = useState<string | null>(null);

  const acceptedAwaitingRegistration = hiringDocket.filter((c) => c.status === 'OfferAccepted');
  const approvedCount = hiringDocket.filter((c) =>
    ['Approved', 'OfferIssued', 'OfferAccepted', 'Hired'].includes(c.status),
  ).length;
  const pendingCount = hiringDocket.filter((c) => PENDING_DIRECTOR.includes(c.status)).length;
  const readyCount = acceptedAwaitingRegistration.length;

  // The action itself succeeded; an email the provider did not confirm is reported as a warning.
  const flash = (msg: string, res?: any) => {
    (res?.emailDelivery?.sent ? toast.success : toast.warning)(msg);
  };

  const openForm = (item: HrCandidateRecord) => {
    setFormFor(item.id);
    setForm(defaultForm(item));
  };

  const handleIssueContract = async (appId: string) => {
    if (!form) return;
    const salary = Number(form.salaryEtb);
    if (!Number.isFinite(salary) || salary <= 0) {
      toast.error('Enter a valid monthly salary (ETB).');
      return;
    }
    if (form.contractType !== 'Permanent' && !form.endDate) {
      toast.error('An end date is required for fixed-term and probation contracts.');
      return;
    }
    setBusyId(appId);
    try {
      const res = await issueEmploymentOffer(appId, {
        positionTitle: form.positionTitle.trim() || undefined,
        contractType: form.contractType,
        salaryEtb: salary,
        startDate: form.startDate,
        endDate: form.contractType === 'Permanent' ? null : form.endDate,
        benefits: form.benefits.trim() || undefined,
        workingHours: form.workingHours.trim() || undefined,
        otherTerms: form.otherTerms.trim() || undefined,
        expiresInDays: Number(form.expiresInDays) || 7,
      });
      setFormFor(null);
      setForm(null);
      noteLinkWarning(res);
      flash(
        `Contract version ${res?.contract?.versionNo ?? ''} sent. ${deliveryText(
          res,
          'The mail provider accepted the contract email.',
        )}`,
        res,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send the contract.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResendContract = async (appId: string) => {
    setBusyId(appId);
    try {
      const res = await resendContractOffer(appId);
      noteLinkWarning(res);
      flash(`New contract link issued; previous links no longer work. ${deliveryText(res, 'Email accepted by the mail provider.')}`, res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to resend the contract.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOnboard = async (appId: string) => {
    setBusyId(appId);
    try {
      const res = await onboardHiredCandidate(appId);
      noteLinkWarning(res);
      flash(
        `Registered as Teacher (${res?.employee?.employeeCode || ''}), username "${res?.username}" with one-time temporary password. Status: awaiting Department Head assignment. ${deliveryText(
          res,
          'Teacher credentials email accepted for delivery.',
        )}`,
        res,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to register the teacher.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResendSetup = async (item: HrCandidateRecord) => {
    if (!item.hiredEmployeeId) return;
    setBusyId(item.id);
    try {
      const res = await resendEmployeeActivation(item.hiredEmployeeId);
      flash(
        `New temporary password & setup link sent to ${res?.email || item.email}; previous temporary credentials no longer work. ${deliveryText(
          res,
          'Email accepted by the mail provider.',
        )}`,
        res,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to resend the account setup email.');
    } finally {
      setBusyId(null);
    }
  };

  const set = (patch: Partial<ContractForm>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const filters = useFilters({ search: '', stage: '', department: '' });
  const { search, stage: stageFilter, department } = filters.applied;
  const visible = hiringDocket.filter(
    (c) =>
      matchesSearch(search, c.candidateName, c.applicationCode, c.email, c.vacancyTitle) &&
      (!stageFilter || stageLabel(c).label === stageFilter) &&
      (!department || c.department === department),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Hiring · Contract &amp; Onboarding
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Hiring Docket &amp; Contract Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Director approval → HR sends the contract → candidate accepts → HR creates the teacher account.
          </p>
        </div>

        <div className="bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl text-xs font-bold text-amber-800 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#B07D4F]" />
          <span>One Director approval — no second approval after acceptance</span>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Awaiting Director</p>
            <p className="text-2xl font-serif font-black text-slate-900 mt-1">{pendingCount}</p>
          </div>
          <Clock className="w-6 h-6 text-[#B07D4F]" />
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Approved / Contract / Hired</p>
            <p className="text-2xl font-serif font-black text-emerald-700 mt-1">{approvedCount}</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Awaiting Registration</p>
            <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">{readyCount}</p>
          </div>
          <UserCheck className="w-6 h-6 text-[#0B1843]" />
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Hiring Dossiers</p>
            <p className="text-2xl font-serif font-black text-slate-900 mt-1">{hiringDocket.length}</p>
          </div>
          <Award className="w-6 h-6 text-[#0B1843]" />
        </Card>
      </div>

      {acceptedAwaitingRegistration.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-serif font-black text-emerald-950 uppercase tracking-wider flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-700" />
              Accepted Contracts — Awaiting Teacher Registration ({acceptedAwaitingRegistration.length})
            </h2>
            <span className="text-[11px] text-emerald-800 font-medium">
              Click Register as Teacher to provision employee ID, username &amp; one-time temporary password
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {acceptedAwaitingRegistration.map((item) => {
              const busy = busyId === item.id;
              const c = item.contract;
              const acceptedAt = c?.respondedAt || item.offer?.respondedAt || null;
              const expanded = expandedContractId === item.id;
              return (
                <Card key={`accepted-${item.id}`} className="p-5 bg-emerald-50/40 border-emerald-200 shadow-xs space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{item.candidateName}</h3>
                        <span className="font-mono text-[10px] font-bold text-[#0B1843] bg-white px-2 py-0.5 rounded border border-[#D4DCF0]">
                          {item.applicationCode}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Contract Accepted (v{c?.acceptedVersion ?? c?.versionNo ?? 1})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-1 text-xs text-slate-700 pt-1">
                        <span><strong>Position:</strong> {c?.positionTitle || item.vacancyTitle}</span>
                        <span><strong>Employer Email:</strong> {item.email || '—'}</span>
                        <span><strong>Acceptance Date:</strong> {acceptedAt ? new Date(acceptedAt).toLocaleString() : 'Recorded'}</span>
                        <span><strong>Teacher Registration:</strong> Pending HR Action</span>
                        <span><strong>Account Creation:</strong> Not Created Yet</span>
                        <span><strong>Salary / Type:</strong> {typeof c?.salaryEtb === 'number' ? `${c.salaryEtb.toLocaleString()} ETB · ${c.contractType}` : 'On file'}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setExpandedContractId((prev) => (prev === item.id ? null : item.id))}
                        className="text-xs font-bold rounded-xl bg-white"
                      >
                        <FileSignature className="w-3.5 h-3.5 mr-1" />
                        {expanded ? 'Hide Contract' : 'View Accepted Contract'}
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleOnboard(item.id)}
                        className="bg-emerald-700 hover:bg-[#07102E] text-white text-xs font-bold rounded-xl"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <UserCheck className="w-3.5 h-3.5 mr-1" />}
                        Register as Teacher
                      </Button>
                    </div>
                  </div>
                  {expanded && c && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-700 bg-white border border-emerald-200 rounded-xl p-3">
                      <span><strong>Department:</strong> {c.departmentName || item.department || 'Academic'}</span>
                      <span><strong>Start Date:</strong> {c.startDate ? String(c.startDate).split('T')[0] : '—'}</span>
                      <span><strong>End Date:</strong> {c.endDate ? String(c.endDate).split('T')[0] : 'Permanent / Open'}</span>
                      {c.workingHours ? <span><strong>Working Hours:</strong> {c.workingHours}</span> : null}
                      {c.benefits ? <span className="sm:col-span-2"><strong>Benefits:</strong> {c.benefits}</span> : null}
                      {c.otherTerms ? <span className="sm:col-span-3"><strong>Other Terms:</strong> {c.otherTerms}</span> : null}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {hiringDocket.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Candidate, application code or vacancy' },
            { id: 'stage', type: 'select', label: 'Stage', allLabel: 'All stages', options: optionsFrom(hiringDocket, (c) => stageLabel(c).label) },
            { id: 'department', type: 'select', label: 'Department', allLabel: 'All departments', options: optionsFrom(hiringDocket, (c) => c.department) },
          ]}
        />
      )}

      <div className="space-y-4">
        {loading && hiringDocket.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading hiring docket...</span>
          </Card>
        ) : hiringDocket.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
            No candidates are currently in the hiring docket.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {visible.map((item) => {
              const stage = stageLabel(item);
              const busy = busyId === item.id;
              const c = item.contract;
              const respondedAt = c?.respondedAt || item.offer?.respondedAt || null;
              const accountStatusLabel = !item.hiredEmployeeId
                ? 'Not Created'
                : item.hiredAccountStatus === 'Active'
                  ? item.hiredMustChangePassword
                    ? 'Active (Temp Password — Must Change)'
                    : 'Active'
                  : item.hiredAccountStatus === 'PendingActivation'
                    ? 'Pending Password Setup'
                    : item.hiredAccountStatus || 'Created';
              return (
                <Card key={item.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-[#0B1843] text-white flex items-center justify-center font-serif font-black text-lg shrink-0">
                        {item.candidateName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-slate-900">{item.candidateName}</h3>
                          <span className="font-mono text-[10px] font-bold text-[#0B1843] bg-[#F2F4FA] px-2 py-0.5 rounded border border-[#D4DCF0]">
                            {item.applicationCode}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${stage.tone}`}>
                            {stage.label}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-600 mt-1">
                          Role: <strong className="text-slate-900">{item.vacancyTitle}</strong> · Evaluation Score:{' '}
                          {item.interviewScore !== undefined ? `${item.interviewScore}/100` : 'Evaluated'}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 mt-1">
                          <span className="flex items-center gap-1">
                            <Building className="w-3.5 h-3.5 text-slate-400" /> {item.department || 'Academic Department'}
                          </span>
                          <span className="flex items-center gap-1">
                            <Mail className="w-3.5 h-3.5 text-slate-400" /> {item.email || '—'}
                          </span>
                          <span>
                            Teacher Account: <strong className={item.hiredAccountStatus === 'Active' ? 'text-emerald-700' : 'text-slate-700'}>{accountStatusLabel}</strong>
                          </span>
                          {respondedAt && (
                            <span>
                              {item.status === 'OfferDeclined' ? 'Declined' : 'Accepted'}:{' '}
                              <strong className="text-slate-700">{new Date(respondedAt).toLocaleString()}</strong>
                            </span>
                          )}
                          {item.hiredEmployeeCode && (
                            <span className="font-mono font-bold text-emerald-700">Employee: {item.hiredEmployeeCode}</span>
                          )}
                        </div>
                        {item.decisionReason && (
                          <p className="text-xs text-slate-600 mt-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                            <strong>Director Decision Note:</strong> {item.decisionReason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.status === 'Approved' && formFor !== item.id && (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => openForm(item)}
                          className="bg-[#0B1843] text-white text-xs font-bold rounded-xl"
                        >
                          <FileSignature className="w-3.5 h-3.5 mr-1 text-[#B07D4F]" />
                          Prepare Contract
                        </Button>
                      )}
                      {item.status === 'OfferIssued' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleResendContract(item.id)}
                          className="text-xs font-bold rounded-xl"
                        >
                          {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}
                          Resend Contract Link
                        </Button>
                      )}
                      {item.status === 'OfferAccepted' && (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleOnboard(item.id)}
                          className="bg-emerald-700 hover:bg-[#07102E] text-white text-xs font-bold rounded-xl"
                        >
                          {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <UserCheck className="w-3.5 h-3.5 mr-1" />}
                          Register as Teacher
                        </Button>
                      )}
                      {item.status === 'Hired' &&
                        item.hiredEmployeeId &&
                        (item.hiredAccountStatus !== 'Active' || item.hiredMustChangePassword) && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void handleResendSetup(item)}
                            className="text-xs font-bold rounded-xl"
                          >
                            <Mail className="w-3.5 h-3.5 mr-1" />
                            Resend Credentials Email
                          </Button>
                        )}
                      {item.status === 'Hired' && item.hiredAccountStatus === 'Active' && !item.hiredMustChangePassword && (
                        <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Teacher account active</span>
                        </div>
                      )}
                      {(item.status === 'Rejected' || item.status === 'OfferDeclined') && (
                        <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                          <XCircle className="w-4 h-4" />
                          <span>{item.status === 'OfferDeclined' ? 'No account will be created' : 'Closed'}</span>
                        </div>
                      )}
                      {PENDING_DIRECTOR.includes(item.status) && (
                        <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-1.5">
                          <Clock className="w-4 h-4" />
                          <span>Awaiting Director decision</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {c && item.status !== 'Approved' && (
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                      <span>Contract v<strong>{c.versionNo}</strong>{c.acceptedVersion ? ` · accepted v${c.acceptedVersion}` : ''}</span>
                      <span>Type: <strong>{readable(c.contractType)}</strong></span>
                      <span>Salary: <strong>{typeof c.salaryEtb === 'number' ? c.salaryEtb.toLocaleString() : '—'} ETB</strong></span>
                      <span>Start: <strong>{c.startDate ? String(c.startDate).split('T')[0] : '—'}</strong>{c.endDate ? ` → ${String(c.endDate).split('T')[0]}` : ''}</span>
                      <span>Link expires: <strong>{c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : '—'}</strong></span>
                    </div>
                  )}

                  {formFor === item.id && form && (
                    <div className="border border-[#D4DCF0] bg-[#F7F8FC] rounded-2xl p-4 space-y-3">
                      <p className="text-xs font-bold text-[#0B1843] flex items-center gap-1.5">
                        <FileSignature className="w-4 h-4" /> Employment contract for {item.candidateName}
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <label className="space-y-1">
                          <span className="font-bold text-slate-600">Position</span>
                          <Input value={form.positionTitle} maxLength={200} onChange={(e) => set({ positionTitle: e.target.value })} className="h-8 text-xs" />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-slate-600">Employment type</span>
                          <select
                            value={form.contractType}
                            onChange={(e) => set({ contractType: e.target.value as ContractType })}
                            className="w-full h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                          >
                            <option value="Permanent">Permanent</option>
                            <option value="FixedTerm">Fixed term</option>
                            <option value="Probation">Probation</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-slate-600">Monthly salary (ETB)</span>
                          <Input type="number" min={1} value={form.salaryEtb} onChange={(e) => set({ salaryEtb: e.target.value })} className="h-8 text-xs" />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-slate-600">Start date</span>
                          <Input type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} className="h-8 text-xs" />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-slate-600">
                            End date {form.contractType === 'Permanent' ? '(not applicable)' : '(required)'}
                          </span>
                          <Input
                            type="date"
                            disabled={form.contractType === 'Permanent'}
                            value={form.contractType === 'Permanent' ? '' : form.endDate}
                            onChange={(e) => set({ endDate: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-slate-600">Link valid for (days)</span>
                          <Input type="number" min={1} max={30} value={form.expiresInDays} onChange={(e) => set({ expiresInDays: e.target.value })} className="h-8 text-xs" />
                        </label>
                        <label className="space-y-1 md:col-span-3">
                          <span className="font-bold text-slate-600">Benefits</span>
                          <Input value={form.benefits} maxLength={1000} onChange={(e) => set({ benefits: e.target.value })} placeholder="e.g. Health cover, transport allowance" className="h-8 text-xs" />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-slate-600">Working hours</span>
                          <Input value={form.workingHours} maxLength={200} onChange={(e) => set({ workingHours: e.target.value })} placeholder="e.g. Mon–Fri 08:00–16:00" className="h-8 text-xs" />
                        </label>
                        <label className="space-y-1 md:col-span-2">
                          <span className="font-bold text-slate-600">Other terms</span>
                          <Input value={form.otherTerms} maxLength={2000} onChange={(e) => set({ otherTerms: e.target.value })} className="h-8 text-xs" />
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleIssueContract(item.id)}
                          className="bg-[#0B1843] text-white text-xs font-bold rounded-xl"
                        >
                          {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Send className="w-3.5 h-3.5 mr-1 text-[#B07D4F]" />}
                          Send Contract to Candidate
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setFormFor(null);
                            setForm(null);
                          }}
                          className="text-xs font-bold rounded-xl"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
