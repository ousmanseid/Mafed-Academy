'use client';

import React, { useState } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  Users,
  CheckCircle,
  X,
  FileText,
} from 'lucide-react';
import { Button } from '../../ui/button';
import { cn } from '../../../lib/utils';

export interface DisciplinaryCaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  studentId: string;
  section: string;
  onRecordFinding: (severity: string, notes: string) => void;
  className?: string;
}

export const DisciplinaryCaseModal: React.FC<DisciplinaryCaseModalProps> = ({
  isOpen,
  onClose,
  studentName,
  studentId,
  section,
  onRecordFinding,
  className,
}) => {
  const [severity, setSeverity] = useState('LEVEL_2_PARENT_CONFERENCE');
  const [notes, setNotes] = useState('');
  const [parentNotified, setParentNotified] = useState(true);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notes.trim()) return;

    onRecordFinding(severity, notes);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs" data-dialog role="dialog" aria-modal="true" aria-label="Disciplinary Hearing & Investigation">
      <div
        className={cn(
          'w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-stitch-border overflow-hidden',
          className
        )}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-600" />
            <h3 className="text-sm font-bold text-slate-900 font-heading">
              Disciplinary Hearing & Investigation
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
              <span className="text-slate-500 font-medium">Student Subject:</span>
              <span className="font-bold text-slate-900">{studentName} ({studentId})</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Assigned Section:</span>
              <span className="font-semibold text-slate-700">{section}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Disciplinary Determination Level *
            </label>
            <select
              aria-label="Disciplinary Determination Level"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            >
              <option value="LEVEL_1_WARNING">Level 1: Official Behavioral Warning & Counseling</option>
              <option value="LEVEL_2_PARENT_CONFERENCE">Level 2: Mandatory In-Person Parent Conference</option>
              <option value="LEVEL_3_SUSPENSION_REVIEW">Level 3: Escalated to School Director for Suspension</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Hearing Findings & Restorative Agreement *
            </label>
            <textarea
              aria-label="Hearing Findings & Restorative Agreement"
              required
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Record pastoral discussion, student admission, agreed remedial behavioral targets..."
              className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-600 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={parentNotified}
              onChange={(e) => setParentNotified(e.target.checked)}
              className="rounded border-slate-300 text-stitch-primary focus:ring-stitch-primary"
            />
            <span className="font-semibold">Dispatch formal notice to verified guardian portal</span>
          </label>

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
              disabled={!notes.trim()}
              className="px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
            >
              Record Disciplinary Determination
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
