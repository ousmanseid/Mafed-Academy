'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useDirectorStore } from '@/lib/use-director-store';
import {
  Shield,
  CheckCircle2,
  XCircle,
  Award,
  ClipboardCheck,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

const DECIDED_LABEL: Record<string, string> = {
  Approved: 'Approved — HR preparing contract',
  OfferIssued: 'Approved — contract sent',
  OfferAccepted: 'Approved — contract accepted, HR onboarding',
  OfferDeclined: 'Approved — candidate rejected contract',
  Hired: 'Approved — teacher account created',
  Rejected: 'Rejected',
  Closed: 'Closed',
};

export default function DirectorAppealsPage() {
  const {
    appeals,
    loading,
    error,
    decideHiring,
    decideCorrection,
    publishCorrection,
    decideRestrictionAppeal,
    transitionDisciplinary,
  } = useDirectorStore();

  const [activeTab, setActiveTab] = useState<'hiring' | 'corrections' | 'restrictions' | 'disciplinary'>('hiring');
  const [reasonNote, setReasonNote] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const runAction = async (rowId: string, fn: () => Promise<unknown>, successMsg: string) => {
    if (busyId) return;
    setBusyId(rowId);
    try {
      await fn();
      toast.success(successMsg);
      setReasonNote((prev) => {
        const next = { ...prev };
        delete next[rowId];
        return next;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to record Director decision.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Exclusive Executive Authority
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Executive Approvals, Hiring &amp; Appeals Docket
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Approve or decline HR-submitted hiring candidates, adjudicate score correction petitions, review account restriction appeals, and resolve escalated discipline cases.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { key: 'hiring', label: `Hiring Sign-Offs (${appeals.hiringDocket.length})` },
          { key: 'corrections', label: `Mark Corrections (${appeals.correctionRequests.length})` },
          { key: 'restrictions', label: `Restriction Appeals (${appeals.restrictionAppeals.length})` },
          { key: 'disciplinary', label: `Disciplinary Cases (${appeals.disciplinaryCases.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === tab.key
                ? 'bg-[#0B1843] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && appeals.hiringDocket.length === 0 && appeals.correctionRequests.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading executive appeals and approvals docket...</span>
        </Card>
      ) : null}

      {activeTab === 'hiring' && (
        <div className="space-y-4">
          {appeals.hiringDocket.length === 0 ? (
            <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
              No recruitment applications are awaiting your decision.
            </Card>
          ) : (
            appeals.hiringDocket.map((item) => (
              <Card key={item.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#0B1843]">{item.applicationCode}</span>
                      <h3 className="text-base font-bold text-slate-900">{item.candidateName}</h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        {readable(item.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      <strong>{item.vacancyTitle}</strong> · {item.department}
                      {item.interviewScore !== undefined ? ` · Interview Avg: ${item.interviewScore}/100` : ''}
                    </p>
                    {item.decisionReason && (
                      <p className="text-xs text-slate-500 mt-1">Note: {item.decisionReason}</p>
                    )}
                  </div>

                  {['SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring'].includes(item.status) && (
                    <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                      <Input
                        placeholder="Decision rationale (required to reject)..."
                        value={reasonNote[item.id] || ''}
                        onChange={(e) => setReasonNote((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        className="h-9 text-xs sm:w-64"
                      />
                      <Button
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void runAction(
                            item.id,
                            () => decideHiring(item.id, 'Approved', reasonNote[item.id]),
                            `Hiring approved for ${item.candidateName}. HR has been notified to send the employment contract; no further Director approval is required.`,
                          )
                        }
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Approve Hiring
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void runAction(
                            item.id,
                            () => decideHiring(item.id, 'Rejected', reasonNote[item.id] || ''),
                            `Hiring declined for ${item.candidateName}.`,
                          )
                        }
                        className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold cursor-pointer"
                      >
                        <XCircle className="w-4 h-4 mr-1" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {activeTab === 'hiring' && (appeals.hiringDecided?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recently decided · HR handles contract and onboarding (no further Director action)
          </h3>
          <Card className="bg-white border-slate-200 shadow-sm divide-y divide-slate-100">
            {appeals.hiringDecided!.map((item) => (
              <div key={item.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-[#0B1843]">{item.applicationCode}</span>
                  <span className="font-bold text-slate-900">{item.candidateName}</span>
                  <span className="text-slate-500">
                    {item.vacancyTitle} · {item.department}
                  </span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {DECIDED_LABEL[item.status] || item.status}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {activeTab === 'corrections' && (
        <div className="space-y-4">
          {appeals.correctionRequests.length === 0 ? (
            <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
              No post-publication mark correction petitions recorded.
            </Card>
          ) : (
            appeals.correctionRequests.map((c) => (
              <Card key={c.id} className="p-5 bg-white border-slate-200 shadow-sm">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <ClipboardCheck className="w-4 h-4 text-[#0B1843]" />
                      <h3 className="text-base font-bold text-slate-900">
                        {c.studentName} ({c.studentCode}) — {c.subjectName}
                      </h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {readable(c.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Proposed Score: <strong>{c.proposedScore}</strong> · Reason: "{c.reason}"
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                    {c.status === 'CorrectionRequested' && (
                      <>
                        <Input
                          placeholder="Decision rationale (required to reject)..."
                          value={reasonNote[`corr:${c.id}`] || ''}
                          onChange={(e) => setReasonNote((prev) => ({ ...prev, [`corr:${c.id}`]: e.target.value }))}
                          className="h-9 text-xs sm:w-56"
                        />
                        <Button
                          size="sm"
                          disabled={busyId === `corr:${c.id}`}
                          onClick={() =>
                            void runAction(
                              `corr:${c.id}`,
                              () => decideCorrection(c.id, 'Approved', reasonNote[`corr:${c.id}`]?.trim() || 'Approved by School Director'),
                              'Correction approved (ready to mint N+1 revision).',
                            )
                          }
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Approve Correction
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === `corr:${c.id}`}
                          onClick={() => {
                            const note = reasonNote[`corr:${c.id}`]?.trim() || '';
                            if (note.length < 5) {
                              toast.error('Please enter a rationale (at least 5 characters) before rejecting.');
                              return;
                            }
                            void runAction(
                              `corr:${c.id}`,
                              () => decideCorrection(c.id, 'Rejected', note),
                              'Correction petition rejected.',
                            );
                          }}
                          className="text-red-700 border-red-200 text-xs font-bold cursor-pointer"
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {c.status === 'Approved' && (
                      <Button
                        size="sm"
                        disabled={busyId === `corr:${c.id}`}
                        onClick={() =>
                          void runAction(
                            `corr:${c.id}`,
                            () => publishCorrection(c.id),
                            'Corrected mark published. The earlier mark is kept in the history.',
                          )
                        }
                        className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer"
                      >
                        <Award className="w-4 h-4 mr-1" /> Publish Version N+1
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {activeTab === 'restrictions' && (
        <div className="space-y-4">
          {appeals.restrictionAppeals.length === 0 ? (
            <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
              No account restriction appeals are pending adjudication.
            </Card>
          ) : (
            appeals.restrictionAppeals.map((r) => (
              <Card key={r.id} className="p-5 bg-white border-slate-200 shadow-sm">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Shield className="w-4 h-4 text-[#0B1843]" />
                      <h3 className="text-base font-bold text-slate-900">
                        {r.fullName} (@{r.username})
                      </h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        {r.outcome}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Restriction Reason: {r.restrictionReason}
                    </p>
                    <p className="text-xs text-slate-700 mt-1 italic">Appeal: "{r.appealText}"</p>
                  </div>

                  {r.outcome === 'Pending' && (
                    <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                      <Input
                        placeholder="Decision rationale (required to uphold)..."
                        value={reasonNote[`rest:${r.id}`] || ''}
                        onChange={(e) => setReasonNote((prev) => ({ ...prev, [`rest:${r.id}`]: e.target.value }))}
                        className="h-9 text-xs sm:w-56"
                      />
                      <Button
                        size="sm"
                        disabled={busyId === `rest:${r.id}`}
                        onClick={() =>
                          void runAction(
                            `rest:${r.id}`,
                            () => decideRestrictionAppeal(r.id, 'Restored', reasonNote[`rest:${r.id}`]?.trim() || 'Restored by Director appeal review'),
                            'Account access restored.',
                          )
                        }
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Restore Account
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === `rest:${r.id}`}
                        onClick={() => {
                          const note = reasonNote[`rest:${r.id}`]?.trim() || '';
                          if (note.length < 5) {
                            toast.error('Please enter a rationale (at least 5 characters) to uphold the restriction.');
                            return;
                          }
                          void runAction(
                            `rest:${r.id}`,
                            () => decideRestrictionAppeal(r.id, 'Upheld', note),
                            'Restriction upheld.',
                          );
                        }}
                        className="text-red-700 border-red-200 text-xs font-bold cursor-pointer"
                      >
                        Uphold Restriction
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {activeTab === 'disciplinary' && (
        <div className="space-y-4">
          {appeals.disciplinaryCases.length === 0 ? (
            <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
              No disciplinary cases on institutional docket.
            </Card>
          ) : (
            appeals.disciplinaryCases.map((d) => (
              <Card key={d.id} className="p-5 bg-white border-slate-200 shadow-sm">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {d.studentName} ({d.studentCode})
                      </h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                        {d.severity}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                        {readable(d.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{d.summary}</p>
                  </div>

                  {d.status !== 'Closed' && (
                    <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                      <Input
                        placeholder="Ruling / closing note..."
                        value={reasonNote[`disc:${d.id}`] || ''}
                        onChange={(e) => setReasonNote((prev) => ({ ...prev, [`disc:${d.id}`]: e.target.value }))}
                        className="h-9 text-xs sm:w-56"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === `disc:${d.id}`}
                        onClick={() =>
                          void runAction(
                            `disc:${d.id}`,
                            () => transitionDisciplinary(d.id, 'DecisionMade', reasonNote[`disc:${d.id}`]?.trim() || 'Executive ruling issued'),
                            'Disciplinary ruling recorded.',
                          )
                        }
                        className="text-xs font-bold cursor-pointer"
                      >
                        Issue Ruling
                      </Button>
                      <Button
                        size="sm"
                        disabled={busyId === `disc:${d.id}`}
                        onClick={() =>
                          void runAction(
                            `disc:${d.id}`,
                            () => transitionDisciplinary(d.id, 'Closed', reasonNote[`disc:${d.id}`]?.trim() || 'Closed by School Director'),
                            'Case closed.',
                          )
                        }
                        className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer"
                      >
                        Close Case
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
