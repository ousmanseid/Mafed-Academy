'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ActorCode } from '@mafed/shared';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  User,
  Phone,
  Mail,
  MapPin,
  School,
  CreditCard,
  ShieldCheck,
  Send,
  Clock,
  MessageSquarePlus,
  RefreshCw,
  Eye,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DocumentViewer } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache, expireClientCache } from '@/lib/client-cache';
import { fetchAuthMe } from '@/lib/auth-me';
import {
  normalizeApplicationRecord,
  NormalizedApplicationRecord,
  NormalizedApplicationDocument,
  evaluateFinanceTransferReadiness,
  getReadableAdmissionStatus,
  getAdmissionStatusBadgeClass,
} from '@/lib/admissions-normalize';
import { toast } from '@/lib/toast';

export default function AdmissionApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const appId = decodeURIComponent(String(params?.id || ''));

  const detailUrl = `/api/v1/admissions/applications/${encodeURIComponent(appId)}`;
  const [app, setApp] = useState<NormalizedApplicationRecord | null>(() => {
    if (!appId) return null;
    const cached = getCachedSnapshot<any>(detailUrl);
    return cached && cached?.success !== false ? normalizeApplicationRecord(cached?.data ?? cached) : null;
  });
  const [selectedDoc, setSelectedDoc] = useState<NormalizedApplicationDocument | null>(null);
  const [fullScreenDoc, setFullScreenDoc] = useState<NormalizedApplicationDocument | null>(null);
  const [isLoading, setIsLoading] = useState(() => !appId || !getCachedSnapshot<any>(detailUrl));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actorCode, setActorCode] = useState<string | null>(null);
  const actionInFlightRef = useRef(false);

  // Action Inputs
  const [internalRemark, setInternalRemark] = useState('');
  const [actionMode, setActionMode] = useState<'NONE' | 'REJECT' | 'CORRECTION' | 'WAITLIST'>('NONE');
  const [actionReason, setActionReason] = useState('');

  useEffect(() => {
    let active = true;
    void fetchAuthMe().then((res) => {
      if (active && res.ok && res.data?.user?.actorCode) {
        setActorCode(String(res.data.user.actorCode));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const loadDetail = useCallback(async (silent = false, force = false) => {
    if (!appId) return;
    if (!silent && !getCachedSnapshot(detailUrl)) setIsLoading(true);
    setErrorMsg(null);
    try {
      if (force) expireClientCache(detailUrl);
      const { ok, data: json } = await cachedJsonFetch<any>(detailUrl, { ttlMs: 15_000, force });
      if (!ok || json?.success === false) {
        const loadMessage = json?.error?.message || json?.error || `Failed to load application ${appId}`;
        setErrorMsg(loadMessage);
        toast.error(loadMessage, { id: 'admission-dossier-load' });
        return;
      }
      const normalized = normalizeApplicationRecord(json?.data ?? json);
      setApp(normalized);
      setSelectedDoc((prev) => {
        if (normalized.documents.length === 0) return null;
        if (prev) {
          const match = normalized.documents.find((d) => d.documentFileId === prev.documentFileId);
          if (match) return match;
        }
        return normalized.documents[0] ?? null;
      });
    } catch (err: any) {
      const loadMessage = err?.message || 'Unable to load application dossier.';
      setErrorMsg(loadMessage);
      toast.error(loadMessage, { id: 'admission-dossier-load' });
    } finally {
      setIsLoading(false);
    }
  }, [appId, detailUrl]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useRealtimeSync(['admissions', 'finance', 'registrar'], () => {
    void loadDetail(true, true);
  });

  const runAction = async (
    payload: {
      action: string;
      notes?: string;
      correctionNotes?: string;
      reason?: string;
      documentId?: string;
      approved?: boolean;
    },
    successText: string,
  ) => {
    if (!app || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/admissions/applications/${encodeURIComponent(app.applicationNumber)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message ||
          (typeof json?.error === 'string' ? json.error : null) ||
          json?.message ||
          'Operation failed';
        toast.error(msg);
        return;
      }
      if (json?.data) {
        setApp(normalizeApplicationRecord(json.data));
      }
      invalidateClientCache('/api/v1/admissions/');
      invalidateClientCache('/api/v1/finance/');
      invalidateClientCache('/api/v1/registrar/');
      const emailHint = json?.emailStatus && json.emailStatus !== 'SENT' ? ` (email notice: ${json.emailStatus})` : '';
      toast.success(`${successText}${emailHint}`);
      setActionMode('NONE');
      setActionReason('');
      setInternalRemark('');
      await loadDetail(true, true);
    } catch (err: any) {
      toast.error(err?.message || 'Network error executing action');
    } finally {
      actionInFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto p-12 text-center space-y-3">
        <RefreshCw className="w-8 h-8 text-[#0B1843] animate-spin mx-auto" />
        <p className="text-sm text-slate-600 font-medium">
          Loading full official application dossier for {appId}...
        </p>
      </div>
    );
  }

  if (!app) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Application Not Found</h2>
        <p className="text-xs text-slate-600">{errorMsg || 'Unable to locate this application.'}</p>
        <Link
          href="/admissions/portal"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1843] text-white text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Admission Queue
        </Link>
      </div>
    );
  }

  const isFinanceViewer = actorCode === ActorCode.ACT_07;
  const canPerformAdmissionActions = [
    ActorCode.ACT_05,
    ActorCode.ACT_04,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
  ].includes(actorCode as ActorCode);

  const readiness = evaluateFinanceTransferReadiness(app);
  const allDocsVerified = readiness.allDocsVerified;
  const canDecide = readiness.canDecideStatus;
  const backHref = isFinanceViewer ? '/finance' : '/admissions/portal';
  const backLabel = isFinanceViewer ? 'Back to Finance Dashboard' : 'Back to Admission Queue';

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-16">
      {/* Top Breadcrumb + Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1843] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> {backLabel}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <span className="font-mono text-xs font-black bg-[#0B1843] text-white px-2.5 py-1 rounded-md">
              {app.applicationNumber}
            </span>
            <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
              {app.studentFullName}
            </h1>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${getAdmissionStatusBadgeClass(app.status)}`}>
              {getReadableAdmissionStatus(app.status)}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Pathway: <strong className="text-slate-700">{app.pathway} Student</strong> · Applied Grade:{' '}
            <strong className="text-slate-700">{app.targetGrade}</strong> ({app.streamPreference}) · Submitted:{' '}
            <span className="font-mono">{new Date(app.submittedAt).toLocaleString()}</span>
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadDetail(false, true)}
          className="text-xs self-start"
        >
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh Dossier
        </Button>
      </div>

      {/* Main Split: Dossier Info & Document Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Applicant Profile & Decision Controls */}
        <div className="lg:col-span-5 space-y-5">
          {/* Personal & Contact Card */}
          <Card className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-[#0B1843] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <User className="w-4 h-4 text-[#B07D4F]" />
              Applicant &amp; Guardian Details
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block text-[11px]">Gender</span>
                <span className="font-bold text-slate-900">{app.gender || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Date of Birth</span>
                <span className="font-bold text-slate-900">{app.dateOfBirth || 'N/A'}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block text-[11px]">Contact Phone &amp; Email</span>
                <span className="font-bold text-slate-900 inline-flex items-center gap-1 mr-3">
                  <Phone className="w-3 h-3 text-slate-400" /> {app.phone || app.guardianPhone || 'N/A'}
                </span>
                <span className="font-medium text-slate-700 inline-flex items-center gap-1">
                  <Mail className="w-3 h-3 text-slate-400" /> {app.email || app.guardianEmail || 'N/A'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block text-[11px]">Residential Address</span>
                <span className="font-medium text-slate-800 inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400" /> {app.address || 'Not provided'}
                </span>
              </div>
              <div className="col-span-2 pt-2 border-t border-slate-100">
                <span className="text-slate-400 block text-[11px]">Parent / Legal Guardian</span>
                <span className="font-bold text-slate-900 block">
                  {app.guardianFullName || 'N/A'} ({app.guardianRelationship})
                </span>
                <span className="text-slate-600 text-[11px]">
                  {app.guardianPhone} · {app.guardianEmail}
                  {app.guardianNationalId ? ` · ID: ${app.guardianNationalId}` : ''}
                </span>
              </div>
            </div>
          </Card>

          {/* Academic & Previous School Info */}
          <Card className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-3 text-xs">
            <h2 className="text-sm font-bold text-[#0B1843] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <School className="w-4 h-4 text-[#B07D4F]" />
              Applied Program &amp; Previous School
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400 block text-[11px]">Applied Grade</span>
                <span className="font-bold text-slate-900">{app.targetGrade}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Academic Year</span>
                <span className="font-bold text-slate-900">{app.academicYear}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block text-[11px]">Previous School</span>
                <span className="font-bold text-slate-900">{app.previousSchoolName || 'Not Specified'}</span>
                {app.lastGradeCompleted && (
                  <span className="text-slate-500 block text-[11px]">
                    Last Grade Completed: {app.lastGradeCompleted}
                  </span>
                )}
                {app.pathway === 'Transfer' && app.transferRecord && (
                  <span
                    className={`inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded font-bold text-[10px] ${app.transferRecord.verificationStatus === 'Verified'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : app.transferRecord.verificationStatus === 'Rejected'
                        ? 'bg-rose-50 text-rose-800 border border-rose-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                  >
                    Transfer Clearance: {readable(app.transferRecord.verificationStatus)}
                  </span>
                )}
              </div>
              {app.transferReason && (
                <div className="col-span-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-slate-500 font-semibold block">Transfer Reason:</span>
                  <span>{app.transferReason}</span>
                </div>
              )}
            </div>
          </Card>

          {/* Payment Status Card */}
          <Card className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-3 text-xs">
            <h2 className="text-sm font-bold text-[#0B1843] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <CreditCard className="w-4 h-4 text-[#B07D4F]" />
              Payment &amp; Finance Status
            </h2>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Application Fee:</span>
              <span className="font-mono font-bold text-slate-900">
                {app.paymentRequiredEtb.toLocaleString()} ETB
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Finance Clearance:</span>
              <span
                className={`px-2 py-0.5 rounded font-bold text-[11px] ${app.paymentVerified
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : app.financeStatus === 'Rejected'
                    ? 'bg-rose-50 text-rose-800 border border-rose-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
              >
                {app.paymentVerified ? 'Payment Verified' : app.financeStatus}
              </span>
            </div>
            {app.paymentReference && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Transaction Reference:</span>
                <span className="font-mono font-bold text-slate-800">{app.paymentReference}</span>
              </div>
            )}
          </Card>

          {/* Admission Officer Decisions & Remarks */}
          <Card className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-4 text-xs">
            <h2 className="text-sm font-bold text-[#0B1843] uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <ShieldCheck className="w-4 h-4 text-[#B07D4F]" />
              Admission Decisions &amp; Actions
            </h2>

            {app.correctionReason && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                <strong>Active Correction Request:</strong> {app.correctionReason}
              </div>
            )}
            {app.rejectionReason && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
                <strong>Rejection Reason:</strong> {app.rejectionReason}
              </div>
            )}

            {readiness.alreadyTransferred && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                <strong className="block">Transferred to Finance</strong>
                <span>
                  Approved &amp; forwarded
                  {app.transferredByName ? ` by ${app.transferredByName}` : ''}
                  {app.transferredAt ? ` on ${new Date(app.transferredAt).toLocaleString()}` : ''}.
                </span>
              </div>
            )}

            {canPerformAdmissionActions ? (
              <>
                {readiness.canDecideStatus && !readiness.readyToSend && readiness.blockerReason && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                    <strong>Before Sending to Finance:</strong> {readiness.blockerReason}
                  </div>
                )}

                {/* Primary Decision Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting || app.documents.length === 0 || !canDecide}
                    onClick={() =>
                      void runAction(
                        { action: 'VERIFY_DOCUMENTS', notes: 'Supporting documents visually examined and verified.' },
                        'All supporting documents marked Verified.',
                      )
                    }
                    className="justify-center text-xs border-[#0B1843] text-[#0B1843] font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                    {allDocsVerified ? 'Documents Verified' : 'Verify All Documents'}
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    disabled={isSubmitting || !readiness.readyToSend}
                    title={readiness.blockerReason || 'Approve and forward this application to Finance'}
                    onClick={() =>
                      void runAction(
                        {
                          action: 'APPROVE',
                          notes: 'Approved by Admission Officer after document inspection. Forwarded to Finance.',
                        },
                        `Application ${app.applicationNumber} approved and automatically forwarded to Finance.`,
                      )
                    }
                    className="justify-center text-xs bg-[#0B1843] hover:bg-[#07102E] text-white font-bold disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5 mr-1.5" />
                    {readiness.alreadyTransferred ? 'Sent to Finance' : 'Approve & Send to Finance'}
                  </Button>

                  {app.pathway === 'Transfer' && app.transferRecord && !readiness.transferCleared && canDecide && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSubmitting}
                      onClick={() =>
                        void runAction(
                          {
                            action: 'VERIFY_TRANSFER_CLEARANCE',
                            approved: true,
                            notes: 'Prior school transfer clearance and official transcripts verified.',
                          },
                          'Transfer clearance marked Verified.',
                        )
                      }
                      className="sm:col-span-2 justify-center text-xs border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 font-bold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                      Verify Prior School Transfer Clearance
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting || !canDecide}
                    onClick={() => {
                      setActionMode('CORRECTION');
                      setActionReason('');
                    }}
                    className="justify-center text-xs border-amber-300 text-amber-800 hover:bg-amber-50 font-bold"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 mr-1.5" />
                    Request Correction
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting || !canDecide}
                    onClick={() => {
                      setActionMode('REJECT');
                      setActionReason('');
                    }}
                    className="justify-center text-xs border-rose-300 text-rose-700 hover:bg-rose-50 font-bold"
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1.5" />
                    Reject Application
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting || !canDecide}
                    onClick={() => {
                      setActionMode('WAITLIST');
                      setActionReason('');
                    }}
                    className="sm:col-span-2 justify-center text-xs border-blue-200 text-blue-800 hover:bg-blue-50 font-bold"
                  >
                    <Clock className="w-3.5 h-3.5 mr-1.5" />
                    Place on Waitlist
                  </Button>
                </div>
              </>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 space-y-2">
                <p>
                  You are viewing this dossier in <strong>{isFinanceViewer ? 'Finance Review' : 'Read-Only'}</strong> mode.
                  All approved documents on the right can be inspected or downloaded directly.
                </p>
                {isFinanceViewer && (
                  <Link
                    href="/finance"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0C1840] text-white font-bold text-xs hover:bg-[#081233]"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Return to Finance Payment Queue
                  </Link>
                )}
              </div>
            )}

            {/* Inline Reason Drawer for Reject / Correction / Waitlist */}
            {actionMode !== 'NONE' && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <span className="font-bold text-slate-900 block">
                  {actionMode === 'REJECT'
                    ? 'Mandatory Rejection Reason'
                    : actionMode === 'CORRECTION'
                      ? 'Correction Instructions for Applicant'
                      : 'Waitlist Justification Note'}
                </span>
                <textarea
                  rows={3}
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder={
                    actionMode === 'REJECT'
                      ? 'Specify formal academic or eligibility reason for rejection...'
                      : actionMode === 'CORRECTION'
                        ? 'Explain which document needs replacement or clarification...'
                        : 'Optional note for waitlist placement...'
                  }
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-[#0B1843]"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActionMode('NONE')}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      isSubmitting ||
                      ((actionMode === 'REJECT' || actionMode === 'CORRECTION') && actionReason.trim().length < 5)
                    }
                    onClick={() => {
                      if (actionMode === 'REJECT') {
                        void runAction(
                          { action: 'REJECT', reason: actionReason.trim() },
                          `Application ${app.applicationNumber} rejected and applicant notified.`,
                        );
                      } else if (actionMode === 'CORRECTION') {
                        void runAction(
                          { action: 'REQUEST_CORRECTION', correctionNotes: actionReason.trim() },
                          `Correction request dispatched for ${app.applicationNumber}.`,
                        );
                      } else {
                        void runAction(
                          { action: 'WAITLIST', notes: actionReason.trim() || 'Placed on Waitlist.' },
                          `Application ${app.applicationNumber} placed on Waitlist.`,
                        );
                      }
                    }}
                    className={
                      actionMode === 'REJECT'
                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                        : actionMode === 'CORRECTION'
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                    }
                  >
                    Confirm
                  </Button>
                </div>
              </div>
            )}

            {/* Add Internal Remark */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#0B1843]" />
                Add Internal Officer Remark
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={internalRemark}
                  onChange={(e) => setInternalRemark(e.target.value)}
                  placeholder="Enter verification note for admissions & audit log..."
                  className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-[#0B1843]"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmitting || !internalRemark.trim()}
                  onClick={() =>
                    void runAction(
                      { action: 'ADD_REMARK', notes: internalRemark.trim() },
                      'Internal remark saved to application audit trail.',
                    )
                  }
                >
                  Save Remark
                </Button>
              </div>
              {app.admissionNotes && (
                <pre className="whitespace-pre-wrap font-sans text-[11px] bg-slate-50 p-3 rounded-lg border border-slate-100 text-slate-700">
                  {app.admissionNotes}
                </pre>
              )}
            </div>
          </Card>

          {/* Status History */}
          {app.statusHistory.length > 0 && (
            <Card className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">Audit Status Timeline</h3>
              <div className="space-y-2">
                {app.statusHistory.map((h) => (
                  <div key={h.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="flex justify-between font-bold text-slate-800">
                      <span>{readable(h.toStatus)}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {h.reason && <p className="text-[11px] text-slate-600 mt-0.5">{h.reason}</p>}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right Column: Supporting Documents & Full-Resolution Document Viewer */}
        <div className="lg:col-span-7 space-y-5">
          <Card className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#0B1843] uppercase tracking-wider flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#B07D4F]" />
                  Supporting Documents ({app.documents.length})
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Select a document below to examine original scans with zoom, rotation, page navigation, and download.
                </p>
              </div>
            </div>

            {app.documents.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-4">No supporting documents uploaded.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {app.documents.map((doc) => {
                  const isActive = selectedDoc?.documentFileId === doc.documentFileId;
                  return (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedDoc(doc)}
                      className={`p-3 rounded-xl border cursor-pointer transition-all text-xs flex flex-col justify-between gap-2 ${isActive
                        ? 'border-[#0B1843] bg-[#0B1843]/5 ring-1 ring-[#0B1843]'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-white'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 block truncate">{doc.fileName}</span>
                          <span className="text-[11px] text-slate-500 block">{doc.docRequirementCode}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${doc.verificationStatus === 'Verified'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                            }`}
                        >
                          {readable(doc.verificationStatus)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFullScreenDoc(doc);
                            }}
                            className="px-2 py-1 rounded bg-white border border-slate-300 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> Full Screen
                          </button>
                          {doc.downloadUrl && (
                            <a
                              href={doc.downloadUrl}
                              download={doc.fileName}
                              onClick={(e) => e.stopPropagation()}
                              className="px-2 py-1 rounded bg-slate-800 text-white font-bold text-[11px] inline-flex items-center gap-1"
                            >
                              <Download className="w-3 h-3" /> Save
                            </a>
                          )}
                        </div>
                        {canPerformAdmissionActions && doc.verificationStatus !== 'Verified' && (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={(e) => {
                              e.stopPropagation();
                              void runAction(
                                { action: 'VERIFY_DOCUMENTS', documentId: doc.id },
                                `Document "${doc.fileName}" marked Verified.`,
                              );
                            }}
                            className="px-2.5 py-1 rounded bg-[#0B1843] text-white font-bold text-[11px]"
                          >
                            Verify
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Inline High-Resolution Document Viewer */}
          {selectedDoc && (
            <DocumentViewer
              document={selectedDoc}
              inline
              title={`${selectedDoc.docRequirementCode} — Original Resolution Viewer`}
            />
          )}
        </div>
      </div>

      {fullScreenDoc && (
        <DocumentViewer
          document={fullScreenDoc}
          title={fullScreenDoc.docRequirementCode}
          onClose={() => setFullScreenDoc(null)}
        />
      )}
    </div>
  );
}
