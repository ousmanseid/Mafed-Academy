'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, UserCheck, ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui/card';

export interface LinkedChild {
  id: string;
  studentCode: string;
  fullName: string;
  grade: string;
  section: string;
  stream?: string;
  verificationStatus: 'Verified' | 'Pending' | 'Revoked';
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
  relationshipType: string;
}

export function VerifiedChildSwitcher({
  onSelectChild,
  selectedChildId,
  childrenList,
}: {
  onSelectChild?: (child: LinkedChild) => void;
  selectedChildId?: string;
  childrenList?: LinkedChild[];
}) {
  const [children, setChildren] = useState<LinkedChild[]>(childrenList ?? []);
  const [selectedId, setSelectedId] = useState(selectedChildId || '');
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (childrenList) {
      setChildren(childrenList);
      if (!selectedId && childrenList[0]) setSelectedId(childrenList[0].id);
      return;
    }

    fetch('/api/v1/parents/children', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((rows) => {
        if (!Array.isArray(rows)) return;
        const mapped: LinkedChild[] = rows.map((link: any) => ({
          id: link.studentId,
          studentCode: link.student?.studentCode || '',
          fullName: `${link.student?.person?.firstName ?? ''} ${link.student?.person?.lastName ?? ''}`.trim(),
          grade: link.student?.enrollments?.[0]?.gradeId || 'Enrolled',
          section: link.student?.enrollments?.[0]?.sectionId || 'Assigned',
          verificationStatus: link.verificationStatus,
          academicAccess: Boolean(link.academicAccess),
          financialAccess: Boolean(link.financialAccess),
          notificationAccess: Boolean(link.notificationAccess),
          relationshipType: link.relationshipType || 'Guardian',
        }));
        setChildren(mapped);
        if (!selectedId && mapped[0]) setSelectedId(mapped[0].id);
      })
      .catch(() => {});
  }, [childrenList, selectedId]);

  if (children.length === 0) {
    return (
      <Card className="p-4 bg-white border-stitch-border flex items-center gap-3 text-xs text-slate-600">
        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
        <span>No verified parent-student links exist yet. Submit a guardian verification request below.</span>
      </Card>
    );
  }

  const activeChild = children.find((c) => c.id === selectedId) || children[0];
  if (!activeChild) return null;

  const handleSelect = (child: LinkedChild) => {
    setSelectedId(child.id);
    setIsOpen(false);
    if (onSelectChild) onSelectChild(child);
  };

  return (
    <div className="relative">
      <Card className="p-4 bg-white border-stitch-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${
              activeChild.verificationStatus === 'Verified'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">{activeChild.fullName}</h3>
              {activeChild.verificationStatus === 'Verified' ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
                  <ShieldCheck className="w-3 h-3" /> VERIFIED LINK
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-50 text-amber-700 px-2 py-0.5 rounded border border-amber-200">
                  <Lock className="w-3 h-3" /> {activeChild.verificationStatus.toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span className="font-mono font-medium text-slate-700">{activeChild.studentCode}</span>
              <span>•</span>
              <span>{activeChild.relationshipType}</span>
            </div>
          </div>
        </div>

        <button
          onClick={() => setIsOpen(!isOpen)}
          className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-between gap-2 transition-colors min-w-[180px]"
        >
          <span>Select Linked Child ({children.length})</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      </Card>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-2">
          {children.map((child) => (
            <button
              key={child.id}
              onClick={() => handleSelect(child)}
              className={`w-full text-left px-4 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors ${
                child.id === activeChild.id ? 'bg-slate-50/80 font-semibold' : ''
              }`}
            >
              <div>
                <div className="text-xs font-bold text-slate-900">{child.fullName}</div>
                <div className="text-[11px] text-slate-500 font-mono">{child.studentCode}</div>
              </div>
              <span className="text-[10px] font-bold text-emerald-600">{child.verificationStatus}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
