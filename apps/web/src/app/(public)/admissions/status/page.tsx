'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Search, CheckCircle2, Clock, Calendar, ShieldCheck, ArrowRight, User, AlertCircle } from 'lucide-react';
import { Heading, Text } from '@/components/ui/typography';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface MockApplicationStatus {
  trackingCode: string;
  studentName: string;
  studentGender: string;
  targetGrade: string;
  streamPreference: string;
  guardianName: string;
  submittedAt: string;
  currentStage: 'SUBMITTED' | 'UNDER_REVIEW' | 'ASSESSMENT_SCHEDULED' | 'ACCEPTED' | 'REJECTED';
  diagnosticDate?: string;
  diagnosticVenue?: string;
  paymentStatus: 'PAID' | 'PENDING' | 'VERIFIED';
}

export default function AdmissionStatusPage() {
  const [searchCode, setSearchCode] = useState('ADM-2026-784129');
  const [result, setResult] = useState<MockApplicationStatus | null>({
    trackingCode: 'ADM-2026-784129',
    studentName: 'Hermela Dawit Mengistu',
    studentGender: 'Female',
    targetGrade: 'Grade 11',
    streamPreference: 'Natural Science (STEM)',
    guardianName: 'Dawit Mengistu Tesfaye',
    submittedAt: '2026-11-15 14:32:00 EAT',
    currentStage: 'ASSESSMENT_SCHEDULED',
    diagnosticDate: 'Saturday, December 05, 2026 at 9:00 AM',
    diagnosticVenue: 'MAFED Main Campus, Hall B, Bole Sub-City, Addis Ababa',
    paymentStatus: 'PAID',
  });
  const [hasSearched, setHasSearched] = useState(true);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchCode.trim()) return;

    if (searchCode.toUpperCase().includes('ADM')) {
      setResult({
        trackingCode: searchCode.toUpperCase(),
        studentName: 'Hermela Dawit Mengistu',
        studentGender: 'Female',
        targetGrade: 'Grade 11',
        streamPreference: 'Natural Science (STEM)',
        guardianName: 'Dawit Mengistu Tesfaye',
        submittedAt: '2026-11-15 14:32:00 EAT',
        currentStage: 'ASSESSMENT_SCHEDULED',
        diagnosticDate: 'Saturday, December 05, 2026 at 9:00 AM',
        diagnosticVenue: 'MAFED Main Campus, Hall B, Bole Sub-City, Addis Ababa',
        paymentStatus: 'PAID',
      });
    } else {
      setResult(null);
    }
    setHasSearched(true);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <Badge variant="gold" size="sm">
          Admissions Docket Tracking (WF-01)
        </Badge>
        <Heading level="h2">Track Application Status</Heading>
        <Text variant="muted" className="max-w-xl mx-auto">
          Enter your official admissions tracking code (ADM-YYYY-NNNNNN) to view real-time screening
          status and diagnostic assessment schedules.
        </Text>
      </div>

      {/* Search Input Box */}
      <Card className="p-4 sm:p-6 shadow-stitch-card">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Input
              placeholder="e.g. ADM-2026-784129"
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>
          <Button type="submit" variant="primary" size="md">
            Check Status
          </Button>
        </form>
      </Card>

      {/* Result View */}
      {result ? (
        <div className="space-y-6 animate-fadeIn">
          {/* Main Status Banner Card */}
          <Card className="border-t-4 border-t-stitch-gold">
            <CardHeader
              action={
                <Badge variant="active" size="md" dot>
                  {result.currentStage.replace('_', ' ')}
                </Badge>
              }
            >
              <div className="space-y-1">
                <span className="text-xs font-mono font-bold text-stitch-gold-700">
                  {result.trackingCode}
                </span>
                <CardTitle>{result.studentName}</CardTitle>
                <CardDescription>
                  {result.targetGrade} • {result.streamPreference}
                </CardDescription>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Timeline Stepper */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stitch-slate-muted">
                  Application Lifecycle Progress
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>1. Submitted</span>
                    </div>
                    <p className="text-[11px] text-emerald-700">{result.submittedAt}</p>
                  </div>

                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>2. Documents</span>
                    </div>
                    <p className="text-[11px] text-emerald-700">Screened & Verified (SC-23)</p>
                  </div>

                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-300 text-xs space-y-1 ring-2 ring-amber-400/50">
                    <div className="flex items-center gap-1.5 font-bold text-amber-900">
                      <Clock className="w-4 h-4 text-amber-600 animate-spin" />
                      <span>3. Assessment</span>
                    </div>
                    <p className="text-[11px] text-amber-800 font-semibold">Scheduled Dec 05</p>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1 opacity-60">
                    <div className="flex items-center gap-1.5 font-bold text-slate-600">
                      <span className="w-4 h-4 rounded-full border border-slate-400 flex items-center justify-center text-[9px]">
                        4
                      </span>
                      <span>4. Enrollment</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Pending Exam Score</p>
                  </div>
                </div>
              </div>

              {/* Diagnostic Assessment Alert */}
              {result.diagnosticDate && (
                <div className="p-5 rounded-xl bg-stitch-surface border border-stitch-gold space-y-3">
                  <div className="flex items-center gap-2 text-stitch-gold-700 font-bold text-sm font-heading">
                    <Calendar className="w-4 h-4" />
                    <span>Upcoming Diagnostic Assessment & Interview</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-stitch-slate-muted block">Date & Time:</span>
                      <span className="font-semibold text-stitch-slate-dark block mt-0.5">
                        {result.diagnosticDate}
                      </span>
                    </div>
                    <div>
                      <span className="text-stitch-slate-muted block">Venue:</span>
                      <span className="font-semibold text-stitch-slate-dark block mt-0.5">
                        {result.diagnosticVenue}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-stitch-slate-muted pt-1">
                    Please bring candidate official birth certificate original and student stationery.
                  </p>
                </div>
              )}

              {/* Candidate Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
                <div>
                  <span className="text-stitch-slate-muted">Registered Primary Guardian:</span>
                  <span className="font-semibold text-stitch-slate-dark block mt-0.5">
                    {result.guardianName}
                  </span>
                </div>
                <div>
                  <span className="text-stitch-slate-muted">Prospective Obligation Status:</span>
                  <div className="mt-0.5 flex items-center gap-2">
                    <Badge variant="active" size="sm">
                      {result.paymentStatus} (1,250.00 ETB)
                    </Badge>
                    <Link
                      href="/verify/receipt/sample"
                      className="text-[11px] text-stitch-primary hover:underline font-medium"
                    >
                      View Receipt
                    </Link>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : hasSearched ? (
        <Card state="empty" emptyTitle="No Application Record Found" emptyDescription="Please verify that your tracking code matches format ADM-YYYY-NNNNNN." />
      ) : null}
    </div>
  );
}
