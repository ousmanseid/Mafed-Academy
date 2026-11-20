'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Receipt, CheckCircle2, ShieldCheck, Printer, Download, CreditCard, Calendar, User } from 'lucide-react';
import { Heading, Text } from '@/components/ui/typography';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export interface ReceiptVerificationData {
  receiptNumber: string;
  payerName: string;
  studentId: string;
  studentName: string;
  paymentMethod: 'TELEBIRR' | 'CBE_BIRR' | 'BANK_DIRECT_TRANSFER';
  transactionReference: string;
  totalAmountEtb: number;
  paidAt: string;
  status: 'RECONCILED' | 'PENDING' | 'REFUNDED' | 'QUARANTINED';
  allocations: { feeItemName: string; amountEtb: number }[];
  qrToken: string;
  cashierSignOff: string;
}

export default function ReceiptVerificationPage({
  params,
}: {
  params: { receiptNumber: string };
}) {
  const currentReceipt = params?.receiptNumber || 'RCT-2026-000142';
  const [searchNumber, setSearchNumber] = useState(currentReceipt);

  const mockReceipt: ReceiptVerificationData = {
    receiptNumber: searchNumber.toUpperCase() === 'INVALID' ? 'UNKNOWN' : searchNumber.toUpperCase(),
    payerName: 'Dawit Mengistu Tesfaye',
    studentId: 'STD-2026-0042',
    studentName: 'Yohannes Dawit Mengistu',
    paymentMethod: 'TELEBIRR',
    transactionReference: 'TLB-20261118-984120',
    totalAmountEtb: 1250,
    paidAt: '2026-11-18 16:45:12 EAT',
    status: 'RECONCILED',
    allocations: [
      { feeItemName: 'Admission Application & Processing Fee', amountEtb: 500 },
      { feeItemName: 'Placement Diagnostic Assessment Fee', amountEtb: 750 },
    ],
    qrToken: 'QR-RCT-2026-000142-SHA256:4f99a81e',
    cashierSignOff: 'MAFED Automated Payment Gateway Reconciliation Engine (ACT-08)',
  };

  const isVerified = mockReceipt.receiptNumber !== 'UNKNOWN';

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <Badge variant="gold" size="sm">
          MOD-10 • Finance & ETB Billing Verification (IC-13)
        </Badge>
        <Heading level="h2">Official ETB Electronic Receipt</Heading>
        <Text variant="muted">
          Real-time institutional verification of financial payments and fee obligation allocations.
        </Text>
      </div>

      {/* Manual lookup input */}
      <div className="flex gap-2 max-w-md mx-auto">
        <Input
          placeholder="Receipt Number (RCT-YYYY-NNNNNN)"
          value={searchNumber}
          onChange={(e) => setSearchNumber(e.target.value)}
          leftIcon={<Receipt className="w-4 h-4" />}
        />
        <Button variant="primary" size="md" onClick={() => setSearchNumber(searchNumber)}>
          Verify
        </Button>
      </div>

      {/* Receipt Card Document */}
      {isVerified ? (
        <div className="space-y-6 animate-fadeIn">
          <div className="bg-white rounded-2xl border-2 border-stitch-border shadow-xl overflow-hidden p-6 sm:p-10 space-y-8">
            {/* Header with MAFED Academy Watermark */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-stitch-border pb-6 gap-4">
              <div>
                <span className="text-xl font-extrabold text-stitch-primary font-heading block">
                  MAFED ACADEMY
                </span>
                <span className="text-xs text-stitch-gold-700 font-semibold uppercase tracking-wider block">
                  Official Institutional Receipt • ይፋዊ ደረሰኝ
                </span>
                <span className="text-[11px] text-stitch-slate-muted block mt-1">
                  Bole Bulbula Campus, Bole Sub-City, Addis Ababa, Ethiopia
                </span>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-xs text-stitch-slate-muted block">Receipt Number (IC-13):</span>
                <span className="font-mono text-lg font-black text-stitch-primary block">
                  {mockReceipt.receiptNumber}
                </span>
                <div className="mt-1">
                  <Badge variant="active" size="sm" dot>
                    Status: {mockReceipt.status}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Payer and Student Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs bg-stitch-surface p-5 rounded-xl border border-stitch-border">
              <div className="space-y-2">
                <div>
                  <span className="text-stitch-slate-muted block">Received From (Payer):</span>
                  <span className="font-bold text-stitch-slate-dark text-sm block">
                    {mockReceipt.payerName}
                  </span>
                </div>
                <div>
                  <span className="text-stitch-slate-muted block">For Student Candidate:</span>
                  <span className="font-semibold text-stitch-slate-dark block">
                    {mockReceipt.studentName} ({mockReceipt.studentId})
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <span className="text-stitch-slate-muted block">Payment Method & Reference:</span>
                  <span className="font-bold text-stitch-slate-dark block">
                    {mockReceipt.paymentMethod} •{' '}
                    <span className="font-mono text-stitch-primary">{mockReceipt.transactionReference}</span>
                  </span>
                </div>
                <div>
                  <span className="text-stitch-slate-muted block">Payment Timestamp:</span>
                  <span className="font-medium text-stitch-slate-dark block">{mockReceipt.paidAt}</span>
                </div>
              </div>
            </div>

            {/* Allocated Fee Items Table (P-7, IC-08) */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stitch-primary font-heading">
                Allocated Fee Obligations Breakdown (IC-08, P-7)
              </h4>
              <div className="border border-stitch-border rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stitch-surface-muted border-b border-stitch-border text-stitch-primary font-semibold">
                    <tr>
                      <th className="p-3">Fee Item Description</th>
                      <th className="p-3 text-right">Amount (ETB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mockReceipt.allocations.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50">
                        <td className="p-3 text-stitch-slate-dark">{item.feeItemName}</td>
                        <td className="p-3 text-right font-mono font-medium text-stitch-slate-dark">
                          {item.amountEtb.toFixed(2)} ETB
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-stitch-primary-50 border-t-2 border-stitch-primary font-bold text-stitch-primary">
                    <tr>
                      <td className="p-3 text-sm font-heading">Total Reconciled Amount</td>
                      <td className="p-3 text-right font-mono text-base font-heading">
                        {mockReceipt.totalAmountEtb.toFixed(2)} ETB
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Dual Sign-off and Security Token */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-[11px] text-stitch-slate-muted gap-4">
              <div className="space-y-1">
                <span className="font-semibold text-stitch-slate-dark block">
                  Dual-Control Authority Sign-off:
                </span>
                <span>{mockReceipt.cashierSignOff}</span>
                <span className="font-mono text-[10px] text-emerald-700 block mt-1">
                  Verified Hash: {mockReceipt.qrToken}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={handlePrint} leftIcon={<Printer className="w-3.5 h-3.5" />}>
                  Print Receipt
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <Card state="error" errorMessage="ETB official receipt not found. Check the receipt number or contact the finance office." />
      )}
    </div>
  );
}
