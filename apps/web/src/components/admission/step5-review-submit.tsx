'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, CheckCircle2, ArrowLeft, Send, Copy, Check, AlertCircle } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Step1Data } from './step1-personal-info';
import { Step2Data } from './step2-academic-selection';
import { Step3Data } from './step3-document-upload';
import { Step4Data } from './step4-payment-selection';

export interface CompleteApplicationData {
  step1: Step1Data;
  step2: Step2Data;
  step3: Step3Data;
  step4: Step4Data;
  declarationAgreed: boolean;
  guardianSignature: string;
  idempotencyKey: string;
}

export interface Step5ReviewSubmitProps {
  formData: {
    step1: Step1Data;
    step2: Step2Data;
    step3: Step3Data;
    step4: Step4Data;
  };
  onBack: () => void;
  onSubmit: (data: CompleteApplicationData) => Promise<{ success: boolean; trackingCode: string }>;
}

export const Step5ReviewSubmit: React.FC<Step5ReviewSubmitProps> = ({
  formData,
  onBack,
  onSubmit,
}) => {
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState(formData.step1?.guardianFullName || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<{
    trackingCode: string;
    submittedAt: string;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!agreed) {
      setSubmitError('You must solemnly declare and accept the accuracy of the submitted credentials.');
      return;
    }
    if (!signature.trim()) {
      setSubmitError('Guardian legal electronic signature is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Idempotency token (PR-01)
      const idempotencyKey = `ADM-IDEMP-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const result = await onSubmit({
        step1: formData.step1,
        step2: formData.step2,
        step3: formData.step3,
        step4: formData.step4,
        declarationAgreed: agreed,
        guardianSignature: signature,
        idempotencyKey,
      });

      if (result.success) {
        setSubmissionResult({
          trackingCode: result.trackingCode,
          submittedAt: new Date().toISOString(),
        });
      } else {
        setSubmitError('Application submission failed. Please verify your connection and try again.');
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'A network error occurred while submitting application.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = () => {
    if (submissionResult?.trackingCode && typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(submissionResult.trackingCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (submissionResult) {
    return (
      <Card className="border-2 border-emerald-500 shadow-xl">
        <CardContent className="p-8 sm:p-12 text-center space-y-6">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-md">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <Badge variant="active" size="md">
              Submission Idempotent & Confirmed (PR-01)
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stitch-primary font-heading">
              Application Successfully Registered!
            </h2>
            <p className="text-sm text-stitch-slate-muted max-w-lg mx-auto">
              Your admissions docket has been created and assigned to the registrar screening pool (WF-01, ACT-13).
            </p>
          </div>

          {/* Tracking Box */}
          <div className="max-w-md mx-auto bg-stitch-surface p-5 rounded-xl border border-stitch-border space-y-2 text-center">
            <span className="text-xs font-bold uppercase tracking-wider text-stitch-gold-700">
              Official Application Tracking Code
            </span>
            <div className="flex items-center justify-center gap-2">
              <span className="font-mono text-2xl font-black text-stitch-primary tracking-widest">
                {submissionResult.trackingCode}
              </span>
              <button
                type="button"
                onClick={copyToClipboard}
                className="p-1.5 rounded-md hover:bg-slate-200 text-stitch-slate-muted transition-colors"
                title="Copy tracking code"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-stitch-slate-muted">
              Save this code. You will need it to track status updates and upload supplemental materials.
            </p>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href={`/admissions/status?code=${submissionResult.trackingCode}`}>
              <Button variant="gold" size="md">
                Track Application Status Now
              </Button>
            </Link>
            <Link href="/">
              <Button variant="outline" size="md">
                Return to Home
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleFinalSubmit}>
      <Card>
        <CardHeader>
          <CardTitle>Step 5: Review & Idempotent Submission (PR-01)</CardTitle>
          <CardDescription>
            Carefully verify your applicant details and electronically sign the institutional declaration.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-8">
          {submitError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-700 text-sm">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Review Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Box 1: Student & Guardian */}
            <div className="border border-stitch-border rounded-xl p-5 bg-stitch-surface space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-xs font-bold uppercase text-stitch-primary">
                  Candidate & Guardian Summary
                </span>
                <Badge variant="primary" size="sm">
                  Step 1
                </Badge>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Candidate:</span>
                  <span className="font-bold text-stitch-slate-dark">
                    {formData.step1?.studentFullName} ({formData.step1?.gender})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">DOB:</span>
                  <span className="font-medium text-stitch-slate-dark">{formData.step1?.dateOfBirth}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Birth Cert #:</span>
                  <span className="font-mono text-stitch-slate-dark">
                    {formData.step1?.birthCertificateNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Guardian:</span>
                  <span className="font-medium text-stitch-slate-dark">
                    {formData.step1?.guardianFullName} ({formData.step1?.guardianRelationship})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Guardian Phone:</span>
                  <span className="font-mono text-stitch-slate-dark">{formData.step1?.guardianPhone}</span>
                </div>
              </div>
            </div>

            {/* Box 2: Academic Program & Payment */}
            <div className="border border-stitch-border rounded-xl p-5 bg-stitch-surface space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-xs font-bold uppercase text-stitch-primary">
                  Academic Placement & Payment
                </span>
                <Badge variant="gold" size="sm">
                  Steps 2 & 4
                </Badge>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Academic Year:</span>
                  <span className="font-medium text-stitch-slate-dark">{formData.step2?.academicYear}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Target Grade:</span>
                  <span className="font-bold text-stitch-primary">{formData.step2?.targetGrade}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Stream Preference:</span>
                  <span className="font-bold text-stitch-primary">{formData.step2?.streamPreference}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stitch-slate-muted">Prior School / Avg:</span>
                  <span className="text-stitch-slate-dark">
                    {formData.step2?.previousSchoolName} ({formData.step2?.previousGradeAverage}%)
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1 font-bold">
                  <span className="text-stitch-primary">Prospective Fee:</span>
                  <span className="text-stitch-primary">
                    {formData.step4?.totalAmountEtb || 1250}.00 ETB via {formData.step4?.paymentMethod}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Legal Declaration */}
          <div className="p-5 rounded-xl border border-stitch-border bg-white space-y-4">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                id="declaration"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-stitch-border text-stitch-primary focus:ring-stitch-gold cursor-pointer"
              />
              <label htmlFor="declaration" className="text-xs text-stitch-slate-body leading-relaxed cursor-pointer select-none">
                <strong className="text-stitch-slate-dark block mb-0.5">
                  Institutional Truthfulness & Integrity Declaration:
                </strong>
                I hereby solemnly certify that all personal information and uploaded academic credentials
                contained in this registration docket are authentic, unadulterated, and true. I understand
                that submitting forged or fraudulent documents results in immediate cancellation of
                admission, forfeiture of fees, and notification of the Addis Ababa Education Bureau.
              </label>
            </div>

            <Input
              label="Guardian Electronic Signature (Full Legal Name)"
              placeholder="Abebe Kebede Tesfaye"
              required
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              helperText="Typing your full legal name constitutes an electronic signature under Ethiopian e-commerce law."
            />
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            disabled={isSubmitting}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
          >
            Back to Step 4
          </Button>

          <Button
            type="submit"
            variant="gold"
            size="md"
            isLoading={isSubmitting}
            rightIcon={<Send className="w-4 h-4 ml-1" />}
          >
            Submit Official Application (PR-01)
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
