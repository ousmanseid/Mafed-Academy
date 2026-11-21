'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileSpreadsheet,
  Plus,
  CheckCircle,
  Clock,
  Shield,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Layers,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';

export default function FeeTariffsPage() {
  const { feeStructures, proposeFeeStructure } = useFinanceStore();

  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    academicYear: '2027–2028',
    gradeLevel: 'Primary Foundation (Grades 1–8)',
    annualTuitionEtb: 42000,
    registrationFeeEtb: 2200,
    labAndTechFeeEtb: 1500,
    effectiveFrom: '2027-09-01',
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created = proposeFeeStructure(formData);
    setShowModal(false);
    setFeedback(`Fee structure version ${created.feeVersionCode} submitted for School Director approval (WF-14, BR-023).`);
    setTimeout(() => setFeedback(null), 5000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Fee Tariffs & Schedules
            </h1>
            <Badge variant="neutral" className="bg-amber-50 text-amber-900 border-amber-200 text-xs">
              Rule BR-023 / BR-026
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Institutional fee structure management with 10-installment monthly division and School Director approval gate
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Propose Fee Structure
        </button>
      </div>

      {/* Governance & Rule Notice */}
      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-amber-950">Statutory Fee Modification Boundary (WF-14, BR-023)</div>
          <p className="mt-0.5 leading-relaxed text-amber-900">
            Accountant creates and drafts fee tariff structures in Ethiopian Birr (ETB). Under business rule <strong>BR-023</strong>, 
            new fee tariff versions cannot be enacted unilaterally. They remain in <em>Pending_Director_Approval</em> state 
            until explicitly ratified by the School Director. All annual tuition schedules divide across strictly <strong>10 monthly installment periods</strong> (BR-026).
          </p>
        </div>
      </div>

      {/* Toast Feedback */}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Fee Structures Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {feeStructures.map((fee) => (
          <Card key={fee.id} className="p-5 border-slate-200 bg-white space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-slate-900">{fee.feeVersionCode}</span>
                  <Badge variant="neutral" className="text-[10px]">
                    {fee.academicYear}
                  </Badge>
                </div>
                <h3 className="font-semibold text-slate-800 text-sm mt-1">{fee.gradeLevel}</h3>
              </div>

              <div>
                {fee.status === 'Active' && (
                  <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
                    <CheckCircle className="w-3 h-3 mr-1" />
                    Director Approved
                  </Badge>
                )}
                {fee.status === 'Pending_Director_Approval' && (
                  <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-xs">
                    <Clock className="w-3 h-3 mr-1" />
                    Pending Director Ratification
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-3 border-y border-slate-100 text-xs">
              <div>
                <div className="text-[10px] text-slate-400 font-medium">Annual Tuition</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  ETB {fee.annualTuitionEtb.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 font-medium">Monthly (10 Inst.)</div>
                <div className="font-mono font-bold text-emerald-700 mt-0.5">
                  ETB {fee.monthlyInstallmentEtb.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 font-medium">Registration</div>
                <div className="font-mono font-semibold text-slate-700 mt-0.5">
                  ETB {fee.registrationFeeEtb.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 font-medium">Lab & Tech</div>
                <div className="font-mono font-semibold text-slate-700 mt-0.5">
                  ETB {fee.labAndTechFeeEtb.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Effective: {fee.effectiveFrom}</span>
              </div>
              {fee.directorApprovedBy && (
                <div className="text-[11px] text-slate-600 font-medium">
                  Signed: <span className="text-slate-900 font-semibold">{fee.directorApprovedBy}</span>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* Propose Fee Structure Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="bg-white p-6 max-w-lg w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 font-serif">Propose New Fee Structure (WF-14)</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={formData.academicYear}
                    onChange={(e) => setFormData({ ...formData, academicYear: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Effective Date</label>
                  <input
                    type="date"
                    value={formData.effectiveFrom}
                    onChange={(e) => setFormData({ ...formData, effectiveFrom: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Grade Level / Track</label>
                <select
                  value={formData.gradeLevel}
                  onChange={(e) => setFormData({ ...formData, gradeLevel: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Primary Foundation (Grades 1–8)">Primary Foundation (Grades 1–8)</option>
                  <option value="Secondary Grades 9–10 (Foundation)">Secondary Grades 9–10 (Foundation)</option>
                  <option value="Secondary Grades 11–12 (Natural Sciences STEM)">Secondary Grades 11–12 (STEM)</option>
                  <option value="Secondary Grades 11–12 (Social Sciences)">Secondary Grades 11–12 (Social Sciences)</option>
                  <option value="Cambridge Advanced International IGCSE">Cambridge International IGCSE</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Annual Tuition (ETB)</label>
                  <input
                    type="number"
                    value={formData.annualTuitionEtb}
                    onChange={(e) => setFormData({ ...formData, annualTuitionEtb: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Registration (ETB)</label>
                  <input
                    type="number"
                    value={formData.registrationFeeEtb}
                    onChange={(e) => setFormData({ ...formData, registrationFeeEtb: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Lab / Tech (ETB)</label>
                  <input
                    type="number"
                    value={formData.labAndTechFeeEtb}
                    onChange={(e) => setFormData({ ...formData, labAndTechFeeEtb: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                    required
                  />
                </div>
              </div>

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 text-[11px]">
                <div className="font-semibold">Automatic 10-Period Division (BR-026):</div>
                <div>Monthly installment will be automatically calculated as <strong>ETB {Math.round(formData.annualTuitionEtb / 10).toLocaleString()}</strong> per month.</div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-700 font-semibold"
                >
                  Submit for Director Approval
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
