'use client';

import React, { useState } from 'react';
import {
  FileCheck,
  CheckCircle,
  X,
  AlertTriangle,
  Lock,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { Card } from '../../ui/card';
import { Button } from '../../ui/button';
import { cn } from '../../../lib/utils';

export interface MarkReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  studentId: string;
  courseTitle: string;
  currentScore: number;
  proposedScore?: number;
  onApproveAmendment: (justification: string, newScore: number) => void;
  className?: string;
}

export const MarkReviewModal: React.FC<MarkReviewModalProps> = ({
  isOpen,
  onClose,
  studentName,
  studentId,
  courseTitle,
  currentScore,
  proposedScore = 88,
  onApproveAmendment,
  className,
}) => {
  const [score, setScore] = useState<number>(proposedScore);
  const [justification, setJustification] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!justification.trim()) return;

    setIsSubmitting(true);
    setTimeout(() => {
      onApproveAmendment(justification, score);
      setIsSubmitting(false);
      onClose();
    }, 400);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs" data-dialog role="dialog" aria-modal="true" aria-label="Grade Amendment Determination">
      <div
        className={cn(
          'w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-stitch-border overflow-hidden',
          className
        )}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900 font-heading">
              Grade Amendment Determination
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

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
            <span className="font-bold flex items-center gap-1.5 mb-1">
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              Locked Assessment Safeguard
            </span>
            This assessment is sealed. Modifying published marks requires dual leadership sign-off and mandatory justification under institutional policy.
          </div>

          <div className="space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Student:</span>
              <span className="font-bold text-slate-900">
                {studentName} ({studentId})
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Course:</span>
              <span className="font-semibold text-slate-700">{courseTitle}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-xs">
              <span className="text-slate-500 font-medium">Locked Score:</span>
              <span className="font-mono font-bold text-slate-900">{currentScore} / 100</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Amended Score Target (0 - 100) *
            </label>
            <input
              aria-label="Amended Score Target (0 - 100)"
              type="number"
              min={0}
              max={100}
              required
              value={score}
              onChange={(e) => setScore(Number(e.target.value))}
              className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Official Clerical Justification *
            </label>
            <textarea
              aria-label="Official Clerical Justification"
              required
              rows={3}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="e.g. Chemistry paper recheck revealed verified tabulation error in Question 4..."
              className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            />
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
              disabled={isSubmitting || !justification.trim()}
              className="px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
            >
              {isSubmitting ? 'Recording Dual Sign-off...' : 'Certify & Amend Mark'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
