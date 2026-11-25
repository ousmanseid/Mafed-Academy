'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Search,
  CheckCircle2,
  Clock,
  Calendar,
  ShieldCheck,
  ArrowRight,
  User,
  AlertCircle,
  FileText,
  Send,
} from 'lucide-react';
import { Heading, Text } from '@/components/ui/typography';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface ApplicationRecordView {
  id: string;
  applicationNumber: string;
  pathway: 'NEW' | 'TRANSFER' | 'RETURNING';
  studentFullName: string;
  gender: string;
  residentialAddress?: string;
  targetGrade: string;
  streamPreference: string;
  guardianFullName: string;
  guardianPhone: string;
  submittedAt: string;
  status: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  paymentRequiredEtb: number;
  paymentMethod?: string;
  paymentReference?: string;
  receiptNumber?: string;
  officialStudentId?: string;
  assignedSection?: string;
  accountUsername?: string;
  accountTemporaryPassword?: string;
}

export default function AdmissionStatusPage() {
  const [searchCode, setSearchCode] = useState('');
  const [result, setResult] = useState<ApplicationRecordView | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Correction Resubmission State
  const [showCorrectionForm, setShowCorrectionForm] = useState(false);
  const [correctionText, setCorrectionText] = useState('');
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);
  const [correctionSuccess, setCorrectionSuccess] = useState<string | null>(null);

  const fetchStatus = async (code: string) => {
    if (!code.trim()) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/v1/admissions/applications?search=${encodeURIComponent(code.trim())}`);
      const data = await res.json();

      if (data.success && data.data && data.data.length > 0) {
        const found = data.data.find(
          (a: any) => a.applicationNumber.toUpperCase() === code.trim().toUpperCase()
        ) || data.data[0];
        setResult(found);
      } else {
        setResult(null);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to retrieve application status');
      setResult(null);
    } finally {
      setIsLoading(false);
      setHasSearched(true);
    }
  };

  useEffect(() => {
    fetchStatus(searchCode);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchStatus(searchCode);
  };

  const handleResubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result) return;
    setIsSubmittingCorrection(true);
    setCorrectionSuccess(null);

    try {
      const res = await fetch('/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: result.applicationNumber,
          action: 'RESUBMIT',
          updatedData: {
            residentialAddress: correctionText || result.residentialAddress,
          },
        }),
      });
      const data = await res.json();
      if (data.success) {
        setCorrectionSuccess('Corrections successfully resubmitted to Admission Officer!');
        setShowCorrectionForm(false);
        fetchStatus(result.applicationNumber);
      } else {
        setErrorMessage(data.error || 'Failed to submit correction');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Network error');
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  const getStatusBadge = (status: string) => {
    if (status.includes('Registered') || status.includes('Enrolled')) {
      return <Badge variant="active" size="md">Registered & Enrolled</Badge>;
    }
    if (status.includes('Finance Approved')) {
      return <Badge variant="neutral" className="bg-sky-50 text-sky-800 border-sky-300" size="md">Finance Approved · Awaiting Registration</Badge>;
    }
    if (status.includes('Approved by Admission')) {
      return <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-300" size="md">Admission Approved · Awaiting Finance</Badge>;
    }
    if (status.includes('Correction')) {
      return <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-300" size="md">Correction Requested</Badge>;
    }
    if (status.includes('Rejected')) {
      return <Badge variant="error" size="md">Rejected</Badge>;
    }
    return <Badge variant="neutral" size="md">{status}</Badge>;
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
          status and administrative workflow milestones.
        </Text>
      </div>

      {/* Search Input Box */}
      <Card className="p-4 sm:p-6 shadow-stitch-card">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Input
              placeholder="Enter reference e.g. ADM-YYYY-NNNNNN"
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>
          <Button type="submit" variant="primary" size="md" disabled={isLoading}>
            {isLoading ? 'Checking...' : 'Check Status'}
          </Button>
        </form>
      </Card>

      {correctionSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          <span>{correctionSuccess}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-rose-50 border border-rose-300 rounded-xl text-rose-800 text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Result View */}
      {result ? (
        <div className="space-y-6 animate-fadeIn">
          {/* Main Status Banner Card */}
          <Card className="border-t-4 border-t-[#D99B26]">
            <CardHeader action={getStatusBadge(result.status)}>
              <div className="space-y-1">
                <span className="text-xs font-mono font-bold text-[#0C3B2E]">
                  {result.applicationNumber}
                </span>
                <CardTitle>{result.studentFullName}</CardTitle>
                <CardDescription>
                  {result.targetGrade} • {result.streamPreference} • {result.pathway} Student
                </CardDescription>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Stepper Display */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 font-heading">
                  Integrated Workflow Progress
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  {/* Step 1: Submission */}
                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>1. Submitted</span>
                    </div>
                    <p className="text-[11px] text-emerald-700">{result.submittedAt.split('T')[0]}</p>
                  </div>

                  {/* Step 2: Admission Officer */}
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      result.status.includes('Approved by Admission') ||
                      result.status.includes('Finance Approved') ||
                      result.status.includes('Registered') ||
                      result.status.includes('Enrolled')
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : result.status.includes('Correction')
                        ? 'bg-amber-50 border-amber-300 text-amber-900 ring-2 ring-amber-400/50'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      {result.status.includes('Approved by Admission') ||
                      result.status.includes('Finance Approved') ||
                      result.status.includes('Registered') ||
                      result.status.includes('Enrolled') ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-600" />
                      )}
                      <span>2. Admissions</span>
                    </div>
                    <p className="text-[11px]">
                      {result.status.includes('Correction')
                        ? 'Corrections Required'
                        : result.status.includes('Approved') || result.status.includes('Registered')
                        ? 'Reviewed & Approved'
                        : 'Under Review'}
                    </p>
                  </div>

                  {/* Step 3: Finance Officer */}
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      result.status.includes('Finance Approved') ||
                      result.status.includes('Registered') ||
                      result.status.includes('Enrolled')
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : result.status.includes('Approved by Admission')
                        ? 'bg-amber-50 border-amber-300 text-amber-900 ring-2 ring-amber-400/50'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      {result.receiptNumber ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Clock className="w-4 h-4 text-slate-400" />
                      )}
                      <span>3. Finance</span>
                    </div>
                    <p className="text-[11px]">
                      {result.receiptNumber
                        ? `Paid (${result.receiptNumber})`
                        : result.status.includes('Approved by Admission')
                        ? 'Pending Verification'
                        : 'Awaiting Step 2'}
                    </p>
                  </div>

                  {/* Step 4: Registrar */}
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      result.status.includes('Registered') || result.status.includes('Enrolled')
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : result.status.includes('Finance Approved')
                        ? 'bg-amber-50 border-amber-300 text-amber-900 ring-2 ring-amber-400/50'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      {result.officialStudentId ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Clock className="w-4 h-4 text-slate-400" />
                      )}
                      <span>4. Registrar</span>
                    </div>
                    <p className="text-[11px]">
                      {result.officialStudentId
                        ? `ID: ${result.officialStudentId}`
                        : result.status.includes('Finance Approved')
                        ? 'Ready for ID Issuance'
                        : 'Awaiting Step 3'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Correction Required Banner */}
              {result.status.includes('Correction') && (
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-3">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                    <AlertCircle className="w-5 h-5 text-amber-600" />
                    <span>Admission Officer Requested Corrections</span>
                  </div>
                  <p className="text-xs text-amber-800">
                    <strong>Note:</strong> {result.correctionRequestedNotes || 'Please update missing documents or contact admissions.'}
                  </p>
                  {!showCorrectionForm ? (
                    <Button
                      size="sm"
                      className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                      onClick={() => setShowCorrectionForm(true)}
                    >
                      Update &amp; Resubmit Application
                    </Button>
                  ) : (
                    <form onSubmit={handleResubmitCorrection} className="space-y-3 pt-2">
                      <Input
                        placeholder="Provide updated information or clarification..."
                        value={correctionText}
                        onChange={(e) => setCorrectionText(e.target.value)}
                        className="bg-white text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={isSubmittingCorrection}
                          className="bg-emerald-700 text-white text-xs"
                        >
                          {isSubmittingCorrection ? 'Resubmitting...' : 'Send to Admission Officer'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setShowCorrectionForm(false)}
                          className="text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Enrolled Success Card with Login Credentials */}
              {result.officialStudentId && (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-300 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <span>Official Registration Complete · Student Account Activated</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                      <span className="text-slate-500 block">Official Student ID:</span>
                      <span className="font-mono font-bold text-emerald-900 text-sm mt-0.5 block">
                        {result.officialStudentId}
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                      <span className="text-slate-500 block">Assigned Section:</span>
                      <span className="font-bold text-slate-800 text-sm mt-0.5 block">
                        {result.assignedSection || 'Section A'}
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                      <span className="text-slate-500 block">Portal Username:</span>
                      <span className="font-mono font-bold text-slate-800 text-sm mt-0.5 block">
                        {result.accountUsername || 'student'}
                      </span>
                    </div>
                  </div>
                  <div className="pt-2 flex items-center justify-between">
                    <p className="text-[11px] text-emerald-700">
                      You can now activate your account via email and log in to the Student Portal using your username.
                    </p>
                    <Link
                      href="/login"
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 text-xs font-semibold transition-colors"
                    >
                      Go to Login
                    </Link>
                  </div>
                </div>
              )}

              {/* Candidate Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
                <div>
                  <span className="text-slate-500">Registered Guardian:</span>
                  <span className="font-semibold text-slate-800 block mt-0.5">
                    {result.guardianFullName} ({result.guardianPhone})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Admission Fee Requirement:</span>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {result.paymentRequiredEtb.toLocaleString()} ETB
                    </span>
                    {result.receiptNumber ? (
                      <Badge variant="active" size="sm">
                        Verified ({result.receiptNumber})
                      </Badge>
                    ) : (
                      <Badge variant="neutral" size="sm">
                        Awaiting Payment
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : hasSearched ? (
        <Card
          state="empty"
          emptyTitle="No Application Record Found"
          emptyDescription="Please verify that your tracking code matches format ADM-2026-XXXXXX."
        />
      ) : null}
    </div>
  );
}
