'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Award,
  GraduationCap,
  CheckCircle2,
  AlertTriangle,
  Building,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function HrCredentialsPage() {
  const { credentials, verifyCredential } = useHrStore();
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleVerify = (credId: string) => {
    verifyCredential(credId);
    setFeedback(`Pedagogical credential ${credId} recorded locally as verified (not connected to a live service).`);
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Faculty Compliance · MOD-07
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Pedagogical Licensing & Academic Credentials
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authenticate university degrees, teacher certification licensing, and Ministry of Education equivalency seals.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Credentials Table */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
            <tr>
              <th className="py-4 px-6">Faculty Staff</th>
              <th className="py-4 px-4">Degree / Qualification</th>
              <th className="py-4 px-4">Accredited Institution</th>
              <th className="py-4 px-4">Graduation</th>
              <th className="py-4 px-4">MoE Equivalence</th>
              <th className="py-4 px-6 text-right">Audit Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-sans">
            {credentials.map((cred) => (
              <tr key={cred.id} className="hover:bg-slate-50/80">
                <td className="py-4 px-6">
                  <span className="font-bold text-slate-900 block">{cred.employeeName}</span>
                  <span className="font-mono text-[11px] text-slate-400">{cred.employeeCode}</span>
                </td>
                <td className="py-4 px-4 font-semibold text-slate-800">{cred.qualificationName}</td>
                <td className="py-4 px-4 text-slate-600">{cred.institutionName}</td>
                <td className="py-4 px-4 text-slate-600">{cred.graduationYear}</td>
                <td className="py-4 px-4">
                  {cred.moeEquivalenceCertified ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                      MoE Certified
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      Pending MoE Seal
                    </span>
                  )}
                </td>
                <td className="py-4 px-6 text-right">
                  {cred.status !== 'Verified' ? (
                    <Button
                      onClick={() => handleVerify(cred.id)}
                      className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-[11px] font-bold rounded-lg px-2.5 py-1"
                    >
                      Authenticate
                    </Button>
                  ) : (
                    <span className="text-[11px] text-emerald-700 font-semibold flex items-center justify-end gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
