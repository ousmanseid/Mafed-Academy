'use client';

import React, { useState } from 'react';
import { CreditCard, Smartphone, Building2, UploadCloud, ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';

export type PaymentMethod = 'TELEBIRR' | 'CBE_BIRR' | 'BANK_DIRECT_TRANSFER';

export interface Step4Data {
  paymentMethod: PaymentMethod;
  telebirrPhone?: string;
  bankReferenceNumber?: string;
  depositSlipFileName?: string;
  totalAmountEtb: number;
}

export interface Step4PaymentSelectionProps {
  initialData?: Partial<Step4Data>;
  targetGrade?: string;
  onNext: (data: Step4Data) => void;
  onBack: () => void;
}

export const Step4PaymentSelection: React.FC<Step4PaymentSelectionProps> = ({
  initialData,
  targetGrade = 'GRADE_9',
  onNext,
  onBack,
}) => {
  const [method, setMethod] = useState<PaymentMethod>(initialData?.paymentMethod || 'TELEBIRR');
  const [telebirrPhone, setTelebirrPhone] = useState(initialData?.telebirrPhone || '');
  const [bankReference, setBankReference] = useState(initialData?.bankReferenceNumber || '');
  const [slipFile, setSlipFile] = useState(initialData?.depositSlipFileName || '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const REGISTRATION_FEE = 500;
  const ASSESSMENT_FEE = 750;
  const TOTAL_DUE = REGISTRATION_FEE + ASSESSMENT_FEE;

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (method === 'TELEBIRR') {
      if (!telebirrPhone.trim()) {
        errs.telebirrPhone = 'Telebirr registered phone number is required (INT-04).';
      } else if (!/^(?:\+251|0)9\d{8}$/.test(telebirrPhone.replace(/\s+/g, ''))) {
        errs.telebirrPhone = 'Enter a valid Ethiopian phone number (e.g. +251 911 234567).';
      }
    } else if (method === 'BANK_DIRECT_TRANSFER') {
      if (!bankReference.trim()) {
        errs.bankReference = 'Bank deposit/transfer transaction reference is required (INT-06).';
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      onNext({
        paymentMethod: method,
        telebirrPhone: method === 'TELEBIRR' ? telebirrPhone : undefined,
        bankReferenceNumber: method === 'BANK_DIRECT_TRANSFER' ? bankReference : undefined,
        depositSlipFileName: method === 'BANK_DIRECT_TRANSFER' ? slipFile : undefined,
        totalAmountEtb: TOTAL_DUE,
      });
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle>Step 4: Admission Fee Order & Payment Gateway (WF-14)</CardTitle>
          <CardDescription>
            Prospective admission fee schedule in Ethiopian Birr (ETB) with zero balance impact until reconciled.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-8">
          {/* Summary Box */}
          <div className="bg-stitch-surface rounded-2xl p-6 border border-stitch-border space-y-4">
            <div className="flex items-center justify-between border-b border-stitch-border pb-3">
              <span className="text-sm font-bold text-stitch-primary font-heading">
                Prospective Admission Obligation Breakdown (IC-12)
              </span>
              <Badge variant="gold" size="sm">
                ETB Currency
              </Badge>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between text-stitch-slate-body">
                <span>Admission Application & Processing Fee</span>
                <span className="font-semibold text-stitch-slate-dark">500.00 ETB</span>
              </div>
              <div className="flex items-center justify-between text-stitch-slate-body">
                <span>Diagnostic Assessment & File Verification</span>
                <span className="font-semibold text-stitch-slate-dark">750.00 ETB</span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-base font-bold text-stitch-primary">
                <span>Total Amount Due (ETB)</span>
                <span className="text-xl text-stitch-primary font-heading">1,250.00 ETB</span>
              </div>
            </div>

            <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex items-center gap-2 text-xs text-stitch-slate-muted">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Prospective invoice is generated upon submission; student balance remains 0.00 ETB until payment is cleared (BR-007, P-6).
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-stitch-primary uppercase tracking-wider font-heading">
              Select Verified Ethiopian Payment Gateway
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Option 1: Telebirr */}
              <label
                className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between space-y-3 ${
                  method === 'TELEBIRR'
                    ? 'border-stitch-primary bg-stitch-primary-50/50 ring-2 ring-stitch-primary'
                    : 'border-stitch-border bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Smartphone className="w-6 h-6 text-stitch-primary" />
                  <input
                    type="radio"
                    name="method"
                    value="TELEBIRR"
                    checked={method === 'TELEBIRR'}
                    onChange={() => setMethod('TELEBIRR')}
                    className="text-stitch-primary focus:ring-stitch-primary"
                  />
                </div>
                <div>
                  <span className="block text-sm font-bold text-stitch-primary">Telebirr Mobile</span>
                  <span className="block text-xs text-stitch-slate-muted mt-1">
                    Instant USSD / App push prompt (INT-04, SC-14)
                  </span>
                </div>
              </label>

              {/* Option 2: CBE-Birr */}
              <label
                className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between space-y-3 ${
                  method === 'CBE_BIRR'
                    ? 'border-stitch-primary bg-stitch-primary-50/50 ring-2 ring-stitch-primary'
                    : 'border-stitch-border bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <CreditCard className="w-6 h-6 text-purple-700" />
                  <input
                    type="radio"
                    name="method"
                    value="CBE_BIRR"
                    checked={method === 'CBE_BIRR'}
                    onChange={() => setMethod('CBE_BIRR')}
                    className="text-stitch-primary focus:ring-stitch-primary"
                  />
                </div>
                <div>
                  <span className="block text-sm font-bold text-stitch-primary">CBE Birr</span>
                  <span className="block text-xs text-stitch-slate-muted mt-1">
                    Commercial Bank of Ethiopia direct gateway (INT-05)
                  </span>
                </div>
              </label>

              {/* Option 3: Bank Direct Transfer */}
              <label
                className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between space-y-3 ${
                  method === 'BANK_DIRECT_TRANSFER'
                    ? 'border-stitch-primary bg-stitch-primary-50/50 ring-2 ring-stitch-primary'
                    : 'border-stitch-border bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Building2 className="w-6 h-6 text-amber-700" />
                  <input
                    type="radio"
                    name="method"
                    value="BANK_DIRECT_TRANSFER"
                    checked={method === 'BANK_DIRECT_TRANSFER'}
                    onChange={() => setMethod('BANK_DIRECT_TRANSFER')}
                    className="text-stitch-primary focus:ring-stitch-primary"
                  />
                </div>
                <div>
                  <span className="block text-sm font-bold text-stitch-primary">Bank Branch Deposit</span>
                  <span className="block text-xs text-stitch-slate-muted mt-1">
                    Direct transfer & slip verification (INT-06)
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Conditional Gateway Details */}
          {method === 'TELEBIRR' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 animate-fadeIn">
              <h5 className="text-xs font-bold uppercase tracking-wider text-stitch-primary">
                Telebirr Payment Authorization
              </h5>
              <Input
                label="Registered Telebirr Mobile Number"
                placeholder="+251 911 234567"
                required
                value={telebirrPhone}
                onChange={(e) => setTelebirrPhone(e.target.value)}
                errorMessage={errors.telebirrPhone}
                helperText="A payment confirmation prompt for 1,250.00 ETB will be pushed to this mobile number."
              />
            </div>
          )}

          {method === 'CBE_BIRR' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 animate-fadeIn">
              <h5 className="text-xs font-bold uppercase tracking-wider text-stitch-primary">
                Commercial Bank of Ethiopia (CBE Birr) Instructions
              </h5>
              <p className="text-xs text-stitch-slate-muted leading-relaxed">
                Dial *847# on your mobile or open the CBE Mobile app. Enter Merchant Code{' '}
                <span className="font-mono font-bold text-stitch-primary">MAFED-SMIS-01</span> and verify the amount of 1,250.00 ETB.
              </p>
            </div>
          )}

          {method === 'BANK_DIRECT_TRANSFER' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4 animate-fadeIn">
              <h5 className="text-xs font-bold uppercase tracking-wider text-stitch-primary">
                Official MAFED Academy Bank Accounts
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-white rounded-lg border border-slate-200">
                  <span className="font-bold block text-stitch-primary">Commercial Bank of Ethiopia (CBE)</span>
                  <span className="font-mono block text-stitch-slate-dark mt-1">1000 1234 5678 9</span>
                  <span className="text-[10px] text-stitch-slate-muted">Account: MAFED Academy SMIS</span>
                </div>
                <div className="p-3 bg-white rounded-lg border border-slate-200">
                  <span className="font-bold block text-stitch-primary">Awash Bank</span>
                  <span className="font-mono block text-stitch-slate-dark mt-1">0130 9876 5432 1</span>
                  <span className="text-[10px] text-stitch-slate-muted">Account: MAFED Academy SMIS</span>
                </div>
              </div>

              <Input
                label="Bank Deposit Slip / Reference Number"
                placeholder="e.g. CBE-TX-9876543210"
                required
                value={bankReference}
                onChange={(e) => setBankReference(e.target.value)}
                errorMessage={errors.bankReference}
                helperText="Required for accountant dual-reconciliation (ACT-08, BR-024)."
              />
            </div>
          )}
        </CardContent>

        <CardFooter className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
          >
            Back to Step 3
          </Button>

          <Button
            type="submit"
            variant="gold"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
          >
            Continue to Step 5: Review & Submit
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
