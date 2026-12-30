'use client';

import React, { useState } from 'react';
import {
  Receipt,
  DollarSign,
  Building2,
  CheckCircle,
  X,
  CreditCard,
  FileCheck,
} from 'lucide-react';
import { Button } from '../../ui/button';
import { cn } from '../../../lib/utils';

export interface PaymentReconciliationModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  studentId: string;
  invoiceNumber: string;
  amountEtb: number;
  onReconcile: (slipNumber: string, bankName: string, confirmedAmount: number) => void;
  className?: string;
}

export const PaymentReconciliationModal: React.FC<PaymentReconciliationModalProps> = ({
  isOpen,
  onClose,
  studentName,
  studentId,
  invoiceNumber,
  amountEtb,
  onReconcile,
  className,
}) => {
  const [bankName, setBankName] = useState('Commercial Bank of Ethiopia (CBE)');
  const [slipNumber, setSlipNumber] = useState('');
  const [confirmedAmount, setConfirmedAmount] = useState<number>(amountEtb);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slipNumber.trim()) return;

    setIsSubmitting(true);
    setTimeout(() => {
      onReconcile(slipNumber, bankName, confirmedAmount);
      setIsSubmitting(false);
      onClose();
    }, 400);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs" data-dialog role="dialog" aria-modal="true" aria-label="Bank Deposit Slip Reconciliation">
      <div
        className={cn(
          'w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-stitch-border overflow-hidden',
          className
        )}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900 font-heading">
              Bank Deposit Slip Reconciliation
            </h3>
          </div>
          <button aria-label="Close"
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-500 hover:text-slate-600 hover:bg-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Student Beneficiary:</span>
              <span className="font-bold text-slate-900">{studentName} ({studentId})</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Tuition Invoice:</span>
              <span className="font-mono font-bold text-stitch-primary">{invoiceNumber}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-xs">
              <span className="text-slate-500 font-medium">Invoice Total:</span>
              <span className="font-mono font-bold text-slate-900">
                ETB {amountEtb.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Deposit Bank & Branch *
            </label>
            <select
              aria-label="Deposit Bank & Branch"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            >
              <option value="Commercial Bank of Ethiopia (CBE)">Commercial Bank of Ethiopia (CBE) - Bole Branch</option>
              <option value="Awash Bank">Awash Bank - Africa Avenue Branch</option>
              <option value="Dashen Bank">Dashen Bank - Bole Medhanialem Branch</option>
              <option value="Bank of Abyssinia">Bank of Abyssinia - Bole Campus Branch</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Bank Slip Reference *
              </label>
              <input
                aria-label="Bank Slip Reference"
                type="text"
                required
                value={slipNumber}
                onChange={(e) => setSlipNumber(e.target.value)}
                placeholder="e.g. SLIP-CBE-98214"
                className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:ring-1 focus:ring-stitch-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Verified Amount (ETB) *
              </label>
              <input
                aria-label="Verified Amount (ETB)"
                type="number"
                min={1}
                step={0.01}
                required
                value={confirmedAmount}
                onChange={(e) => setConfirmedAmount(Number(e.target.value))}
                className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold focus:ring-1 focus:ring-stitch-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] leading-relaxed flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Upon confirmation, an official receipt with its own number is issued.</span>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <Button
              type="submit"
              disabled={isSubmitting || !slipNumber.trim()}
              className="px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
            >
              {isSubmitting ? 'Minting Receipt Voucher...' : 'Reconcile & Issue Receipt'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
