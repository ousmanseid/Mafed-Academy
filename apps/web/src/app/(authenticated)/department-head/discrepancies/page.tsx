'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Shield,
  CheckCircle,
  Clock,
  Eye,
  FileCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

interface DiscrepancyItem {
  id: string;
  batchCode: string;
  course: string;
  section: string;
  issue: string;
  severity: 'MEDIUM' | 'HIGH';
  detectedAt: string;
  recommendation: string;
  status: 'UNDER_INVESTIGATION' | 'RETURNED_TO_TEACHER';
}

const DISCREPANCIES: DiscrepancyItem[] = []; // ZERO-MOCK: fabricated records removed; live data hydration pending.

export default function AcademicDiscrepanciesPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/department-head" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Assessment Discrepancies & Outlier Log
            </h1>
            <Badge variant="neutral" className="bg-amber-50 text-amber-900 border-amber-200 text-xs">
              Rule IC-05 / BR-005
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Automated statistical anomaly detection, weighting variance flags, and examination outliers
          </p>
        </div>
      </div>

      {/* Discrepancies List */}
      <div className="space-y-4">
        {DISCREPANCIES.map((disc) => (
          <Card key={disc.id} className="p-5 border-slate-200 bg-white space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className={`w-5 h-5 shrink-0 ${
                    disc.severity === 'HIGH' ? 'text-red-600' : 'text-amber-600'
                  }`}
                />
                <div>
                  <span className="font-mono text-xs font-bold text-slate-500">{disc.id}</span>
                  <h3 className="font-bold text-sm text-slate-900 mt-0.5">
                    {disc.course} ({disc.section}) · Ref: {disc.batchCode}
                  </h3>
                </div>
              </div>

              <div>
                {disc.status === 'UNDER_INVESTIGATION' && (
                  <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-200 text-xs">
                    Under Investigation
                  </Badge>
                )}
                {disc.status === 'RETURNED_TO_TEACHER' && (
                  <Badge variant="neutral" className="bg-red-50 text-red-800 border-red-200 text-xs">
                    Returned for Revision
                  </Badge>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100 leading-relaxed">
              <strong>Observation:</strong> {disc.issue}
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 gap-2 pt-2 border-t border-slate-100">
              <div>
                <strong>Recommended Action:</strong> {disc.recommendation}
              </div>
              <div className="text-[11px] font-mono text-slate-400">{disc.detectedAt}</div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
