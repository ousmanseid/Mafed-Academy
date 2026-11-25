'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  KeyRound,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  ShieldCheck,
  UserCheck,
  Clock,
  Send,
  Lock,
  Copy,
  FileText,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useItSupportStore } from '@/lib/use-itsupport-store';

export default function SupervisedPasswordResetsPage() {
  const {
    passwordResets,
    verifyInPersonAndDispatchOtp,
    rejectPasswordReset,
    feedbackMessage,
    setFeedbackMessage,
  } = useItSupportStore();

  const [copiedOtp, setCopiedOtp] = useState<string | null>(null);

  const handleCopyOtp = (otp: string) => {
    navigator.clipboard.writeText(otp);
    setCopiedOtp(otp);
    setTimeout(() => setCopiedOtp(null), 2500);
  };

  const pendingRequests = passwordResets.filter((r) => r.status === 'PENDING_PHYSICAL_VERIFICATION');
  const completedRequests = passwordResets.filter((r) => r.status !== 'PENDING_PHYSICAL_VERIFICATION');

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/it-support" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>IT Support Workspace</span>
            </Link>
            <span>/</span>
            <span>Security Standard SC-05</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Supervised Credential & MFA Reset Recovery Desk
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            In-person identity verification workflow, single-use OTP issuance, and MFA authenticator re-enrollment
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>{pendingRequests.length} Pending Physical Verification</span>
          </span>
        </div>
      </div>

      {feedbackMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedbackMessage}</span>
          <button onClick={() => setFeedbackMessage(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Security Standard SC-05 Policy Card */}
      <Card className="p-5 bg-amber-50/60 border border-amber-200 text-amber-900 rounded-xl space-y-2">
        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-amber-800">
          <ShieldCheck className="w-4 h-4 text-amber-700" />
          <span>Security Protocol SC-05: Strict In-Person Staff ID Verification Rule</span>
        </div>
        <p className="text-xs text-amber-800/90 leading-relaxed">
          Per MAFED institutional policy, no password reset or MFA bypass token may be transmitted over unverified channels
          (phone, SMS, or third-party email). The employee must physically present their official photo ID card at the IT Operations Desk
          (Block B-04). Once identity is physically confirmed, a 15-minute one-time recovery pass (OTP) is issued.
        </p>
      </Card>

      {/* Pending Physical Verification Queue */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Pending Physical Verification ({pendingRequests.length} Requests)
            </h3>
          </div>
          <span className="text-xs text-slate-500">Requires Staff ID Card Inspection</span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {pendingRequests.map((r) => (
            <div key={r.requestId} className="py-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                      {r.requestId}
                    </span>
                    <h4 className="font-bold text-slate-900 text-sm">{r.requesterName}</h4>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-mono">
                      {r.requesterStaffId}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                      Awaiting In-Person Check
                    </span>
                  </div>

                  <p className="text-xs text-slate-600">{r.reason}</p>

                  <div className="flex items-center gap-3 text-[11px] text-slate-500 pt-1">
                    <span>Role: <strong className="text-slate-700">{r.requesterRole}</strong></span>
                    <span>•</span>
                    <span>Email: <strong className="text-slate-700">{r.requesterEmail}</strong></span>
                    <span>•</span>
                    <span className="font-mono text-slate-400">Requested {r.requestedAt}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => rejectPasswordReset(r.requestId, 'ID card not presented.')}
                    className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold transition-colors"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => verifyInPersonAndDispatchOtp(r.requestId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-600 text-xs font-bold transition-colors shadow-2xs"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Verify ID & Issue OTP</span>
                  </button>
                </div>
              </div>
            </div>
          ))}

          {pendingRequests.length === 0 && (
            <div className="py-6 text-center text-xs text-slate-500">
              No pending credential reset requests awaiting physical verification.
            </div>
          )}
        </div>
      </Card>

      {/* Completed / Historical Reset Log */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Completed Reset Audits & Dispatched Temporary Credentials
            </h3>
          </div>
          <span className="text-xs text-slate-500">Logged to Forensic Audit Chain (SC-21)</span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {completedRequests.map((r) => (
            <div key={r.requestId} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-700">{r.requestId}</span>
                  <span className="font-bold text-slate-900">{r.requesterName}</span>
                  <span className="text-slate-500">({r.requesterRole})</span>
                  <span
                    className={
                      r.status === 'APPROVED_OTP_DISPATCHED' || r.status === 'COMPLETED'
                        ? 'px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200'
                        : 'px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[10px] font-bold border border-red-200'
                    }
                  >
                    {r.status}
                  </span>
                </div>

                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                  <span>Verifier: <strong className="text-slate-700">{r.verifierTechnician}</strong></span>
                  <span>•</span>
                  <span>Reason: {r.reason}</span>
                  {r.completedAt && (
                    <>
                      <span>•</span>
                      <span className="font-mono text-slate-400">Completed at {r.completedAt}</span>
                    </>
                  )}
                </div>
              </div>

              {r.temporaryOtp && (
                <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200 shrink-0">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Temp OTP:</span>
                  <span className="font-mono font-bold text-stitch-primary text-xs tracking-wider">
                    {r.temporaryOtp}
                  </span>
                  <button
                    onClick={() => handleCopyOtp(r.temporaryOtp!)}
                    className="p-1 text-slate-400 hover:text-slate-600 transition-colors"
                    title="Copy OTP"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {copiedOtp === r.temporaryOtp && (
                    <span className="text-[10px] text-emerald-600 font-bold">Copied!</span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
