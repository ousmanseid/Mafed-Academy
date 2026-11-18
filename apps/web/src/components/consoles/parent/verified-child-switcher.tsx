'use client';

import React from 'react';
import { Users, GraduationCap, CheckCircle, ShieldCheck, ChevronDown } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { Card } from '../../ui/card';

export interface LinkedChild {
  id: string;
  studentId: string;
  fullName: string;
  grade: string;
  section: string;
  stream: string;
  termGpa: number;
  attendancePct: number;
  feeBalanceEtb: number;
  avatarInitials?: string;
}

export interface VerifiedChildSwitcherProps {
  childrenList: LinkedChild[];
  selectedChildId: string;
  onSelectChild: (childId: string) => void;
  className?: string;
}

export const DEFAULT_LINKED_CHILDREN: LinkedChild[] = [
  {
    id: 'ch-01',
    studentId: 'STD-2024-0019',
    fullName: 'Dawit Alemu Haile',
    grade: 'Grade 11',
    section: '11-A',
    stream: 'Natural Science STEM',
    termGpa: 3.8,
    attendancePct: 96.5,
    feeBalanceEtb: 0.0,
    avatarInitials: 'DA',
  },
  {
    id: 'ch-02',
    studentId: 'STD-2024-0104',
    fullName: 'Bethlehem Solomon Assefa',
    grade: 'Grade 9',
    section: '9-A',
    stream: 'Foundation Secondary',
    termGpa: 3.65,
    attendancePct: 98.0,
    feeBalanceEtb: 0.0,
    avatarInitials: 'BS',
  },
];

export const VerifiedChildSwitcher: React.FC<VerifiedChildSwitcherProps> = ({
  childrenList = DEFAULT_LINKED_CHILDREN,
  selectedChildId,
  onSelectChild,
  className,
}) => {
  const activeChild =
    childrenList.find((c) => c.id === selectedChildId) || childrenList[0];

  return (
    <Card className={cn('p-5 bg-white border-stitch-border', className)}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
        <div>
          <span className="text-[11px] font-bold text-stitch-gold-700 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Verified Wards & Dependent Children (IC-04)
          </span>
          <h3 className="text-sm font-bold text-slate-900 mt-0.5">
            Select Linked Child Dashboard
          </h3>
        </div>

        <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1">
          <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
          <span>Biological & Legal Guardianship Certified</span>
        </div>
      </div>

      {/* Children Selection Tabs / Pills */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {childrenList.map((child) => {
          const isSelected = child.id === activeChild?.id;

          return (
            <button
              key={child.id}
              type="button"
              onClick={() => onSelectChild(child.id)}
              className={cn(
                'p-3.5 rounded-xl border text-left transition-all flex items-center justify-between group',
                isSelected
                  ? 'border-stitch-primary bg-stitch-primary-50/50 shadow-xs'
                  : 'border-slate-200 bg-white hover:border-stitch-border hover:bg-slate-50/60'
              )}
            >
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    'w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 transition-colors',
                    isSelected
                      ? 'bg-stitch-primary text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 group-hover:bg-slate-200'
                  )}
                >
                  {child.avatarInitials || child.fullName.slice(0, 2).toUpperCase()}
                </div>

                <div>
                  <span className="block text-xs font-bold text-slate-900 leading-tight">
                    {child.fullName}
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                    <span className="font-semibold text-stitch-gold-700">{child.grade} ({child.section})</span>
                    <span>•</span>
                    <span className="font-mono text-slate-400">{child.studentId}</span>
                  </div>
                </div>
              </div>

              {isSelected && (
                <span className="w-2.5 h-2.5 rounded-full bg-stitch-primary ring-4 ring-stitch-primary/10" />
              )}
            </button>
          );
        })}
      </div>
    </Card>
  );
};
