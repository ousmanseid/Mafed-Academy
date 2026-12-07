'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback } from 'react';
import { createSharedRoleStore } from './shared-role-store';
import {
  AccountantProfile,
  FeeStructureItem,
  StudentInvoiceItem,
  PaymentTransactionItem,
  RefundAdjustmentItem,
  FinanceMetrics,
} from './finance-data';

const STORAGE_KEY = 'mafed_finance_store_v1';

const EMPTY_ACCOUNTANT_PROFILE: AccountantProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  tenureStartYear: '',
  department: '',
  fiscalYear: '',
  authorityStatement: '',
};

const EMPTY_FINANCE_METRICS: FinanceMetrics = {
  totalFiscalTargetEtb: 0,
  totalCollectedEtb: 0,
  collectionRatePct: 0,
  telebirrTotalEtb: 0,
  cbeTotalEtb: 0,
  bankDepositTotalEtb: 0,
  outstandingReceivablesEtb: 0,
  reconciledReceiptsCount: 0,
};

interface FinanceStoreState {
  profile: AccountantProfile;
  feeStructures: FeeStructureItem[];
  invoices: StudentInvoiceItem[];
  transactions: PaymentTransactionItem[];
  refunds: RefundAdjustmentItem[];
  metrics: FinanceMetrics;
}

function useFinanceStoreState() {
  const [state, setState] = useState<FinanceStoreState>({
    profile: EMPTY_ACCOUNTANT_PROFILE,
    feeStructures: [],
    invoices: [],
    transactions: [],
    refunds: [],
    metrics: EMPTY_FINANCE_METRICS,
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // Hydrate from localStorage on client mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setState((prev) => ({
          ...prev,
          ...parsed,
        }));
      }
    } catch {
      // Keep empty cache state when storage is unavailable
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Persist to localStorage on change
  const persistState = useCallback((updater: (prev: FinanceStoreState) => FinanceStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // quota exceeded or SSR
      }
      return next;
    });
  }, []);

  /**
   * WF-07 / BR-007 / P-6: Verify bank slip or manual payment.
   * Mark transaction as VERIFIED, allocate obligation, and update invoice balance.
   */
  const verifyPaymentSlip = useCallback(
    (transactionId: string, auditNotes?: string) => {
      persistState((prev) => {
        let matchedTxn: PaymentTransactionItem | undefined;
        const updatedTransactions = prev.transactions.map((t) => {
          if (t.id === transactionId) {
            matchedTxn = {
              ...t,
              status: 'VERIFIED' as const,
              providerCallbackVerified: true,
              verifiedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              verifiedBy: `${prev.profile.fullName} (ACT-07)`,
              auditNotes: auditNotes || 'Verified against CBE/Telebirr physical deposit proof.',
            };
            return matchedTxn;
          }
          return t;
        });

        if (!matchedTxn) return prev;

        // Allocate towards student's unpaid or partial invoice
        let allocatedAmount = matchedTxn.amountEtb;
        const updatedInvoices = prev.invoices.map((inv) => {
          if (inv.studentCode === matchedTxn!.studentCode && inv.status !== 'PAID' && allocatedAmount > 0) {
            const needed = inv.outstandingBalanceEtb;
            const pay = Math.min(needed, allocatedAmount);
            allocatedAmount -= pay;
            const newPaid = inv.paidAmountEtb + pay;
            const newOutstanding = inv.totalDueEtb - newPaid;
            return {
              ...inv,
              paidAmountEtb: newPaid,
              outstandingBalanceEtb: newOutstanding,
              status: newOutstanding <= 0 ? ('PAID' as const) : ('PARTIAL' as const),
            };
          }
          return inv;
        });

        // Update metrics
        const updatedMetrics = {
          ...prev.metrics,
          totalCollectedEtb: prev.metrics.totalCollectedEtb + matchedTxn.amountEtb,
          outstandingReceivablesEtb: Math.max(0, prev.metrics.outstandingReceivablesEtb - matchedTxn.amountEtb),
          reconciledReceiptsCount: prev.metrics.reconciledReceiptsCount + 1,
        };

        return {
          ...prev,
          transactions: updatedTransactions,
          invoices: updatedInvoices,
          metrics: updatedMetrics,
        };
      });
    },
    [persistState]
  );

  /**
   * Reject invalid or unverified deposit slip
   */
  const rejectPaymentSlip = useCallback(
    (transactionId: string, reason: string) => {
      persistState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === transactionId
            ? {
                ...t,
                status: 'REJECTED' as const,
                auditNotes: `Rejected: ${reason}`,
                verifiedBy: `${prev.profile.fullName} (ACT-07)`,
                verifiedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              }
            : t
        ),
      }));
    },
    [persistState]
  );

  /**
   * WF-14 / BR-023 / BR-026: Propose a new Fee Structure version.
   * Status defaults to 'Pending_Director_Approval' because Accountant cannot unilaterally activate tariffs.
   */
  const proposeFeeStructure = useCallback(
    async (feeData: {
      academicYear: string;
      gradeLevel: string;
      annualTuitionEtb: number;
      registrationFeeEtb: number;
      labAndTechFeeEtb: number;
      effectiveFrom: string;
    }) => {
      const monthlyInstallmentEtb = Math.round(feeData.annualTuitionEtb / 10); // BR-026 10 periods
      const response = await fetch('/api/v1/finance/tariffs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: `Tuition ${feeData.academicYear}`,
          academicYearName: feeData.academicYear,
          gradeName: feeData.gradeLevel,
          totalAnnualAmountEtb: feeData.annualTuitionEtb,
          registrationFeeEtb: feeData.registrationFeeEtb,
          labAndTechFeeEtb: feeData.labAndTechFeeEtb,
          effectiveFrom: feeData.effectiveFrom,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || result?.message || 'Failed to propose fee structure.');
      }
      const newFee: FeeStructureItem = {
        id: result?.id || result?.feeVersion?.id || `fee-${Date.now()}`,
        feeVersionCode: result?.code || result?.feeVersionCode || `FEE-${feeData.academicYear.slice(0, 4)}`,
        academicYear: feeData.academicYear,
        gradeLevel: feeData.gradeLevel,
        annualTuitionEtb: feeData.annualTuitionEtb,
        monthlyInstallmentEtb,
        registrationFeeEtb: feeData.registrationFeeEtb,
        labAndTechFeeEtb: feeData.labAndTechFeeEtb,
        status: 'Pending_Director_Approval', // BR-023 requires Director approval
        effectiveFrom: feeData.effectiveFrom,
      };

      persistState((prev) => ({
        ...prev,
        feeStructures: [newFee, ...prev.feeStructures],
      }));

      return newFee;
    },
    [persistState]
  );

  /**
   * UC-30 / IC-12 / BR-024: Generate a student invoice
   */
  const generateStudentInvoice = useCallback(
    async (invoiceData: {
      studentCode: string;
      studentName: string;
      gradeLevel: string;
      guardianName: string;
      guardianPhone: string;
      totalDueEtb: number;
      periodMonth: string;
      dueDate: string;
    }) => {
      const response = await fetch('/api/v1/finance/invoices', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          studentCode: invoiceData.studentCode,
          studentName: invoiceData.studentName,
          gradeLevel: invoiceData.gradeLevel,
          totalDueEtb: invoiceData.totalDueEtb,
          periodMonth: invoiceData.periodMonth,
          dueDate: invoiceData.dueDate,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || result?.message || 'Failed to generate invoice.');
      }
      const newInvoice: StudentInvoiceItem = {
        id: result?.id || result?.invoiceId || `invoice-${Date.now()}`,
        invoiceNumber: result?.invoiceNumber || '',
        studentCode: invoiceData.studentCode,
        studentName: invoiceData.studentName,
        gradeLevel: invoiceData.gradeLevel,
        guardianName: invoiceData.guardianName,
        guardianPhone: invoiceData.guardianPhone,
        totalDueEtb: invoiceData.totalDueEtb,
        paidAmountEtb: 0,
        outstandingBalanceEtb: invoiceData.totalDueEtb,
        status: 'UNPAID',
        periodMonth: invoiceData.periodMonth,
        dueDate: invoiceData.dueDate,
        createdDate: new Date().toISOString().split('T')[0] ?? '',
      };

      persistState((prev) => ({
        ...prev,
        invoices: [newInvoice, ...prev.invoices],
        metrics: {
          ...prev.metrics,
          outstandingReceivablesEtb: prev.metrics.outstandingReceivablesEtb + invoiceData.totalDueEtb,
        },
      }));

      return newInvoice;
    },
    [persistState]
  );

  /**
   * UC-33 / IC-13: Record verified payment and generate official receipt
   */
  const recordDirectPayment = useCallback(
    async (paymentData: {
      studentCode: string;
      studentName: string;
      gradeLevel: string;
      amountEtb: number;
      channel: 'TELEBIRR' | 'CBE_BIRR' | 'BANK_DEPOSIT' | 'AWASH_BANK';
      transactionRef: string;
      allocatedObligation: string;
    }) => {

      const response = await fetch('/api/v1/finance/payments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          provider:
            paymentData.channel === 'TELEBIRR'
              ? 'telebirr'
              : paymentData.channel === 'CBE_BIRR'
                ? 'cbe_birr'
                : 'bank_transfer',
          amountEtb: paymentData.amountEtb,
          providerReference: paymentData.transactionRef,
          studentCode: paymentData.studentCode,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || result?.message || 'Failed to record payment.');
      }
      const newTxn: PaymentTransactionItem = {
        id: result?.paymentId || result?.id || `payment-${Date.now()}`,
        receiptNumber: result?.receiptNumber || '',
        studentCode: paymentData.studentCode,
        studentName: paymentData.studentName,
        gradeLevel: paymentData.gradeLevel,
        amountEtb: paymentData.amountEtb,
        channel: paymentData.channel,
        transactionRef: paymentData.transactionRef,
        providerCallbackVerified: true,
        status: 'VERIFIED',
        allocatedObligation: paymentData.allocatedObligation,
        verifiedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        verifiedBy: `${state.profile.fullName} (ACT-07)`,
      };

      persistState((prev) => {
        // Allocate to invoices
        let remainder = paymentData.amountEtb;
        const updatedInvoices = prev.invoices.map((inv) => {
          if (inv.studentCode === paymentData.studentCode && inv.status !== 'PAID' && remainder > 0) {
            const due = inv.outstandingBalanceEtb;
            const paid = Math.min(due, remainder);
            remainder -= paid;
            const newPaid = inv.paidAmountEtb + paid;
            const newBalance = inv.totalDueEtb - newPaid;
            return {
              ...inv,
              paidAmountEtb: newPaid,
              outstandingBalanceEtb: newBalance,
              status: newBalance <= 0 ? ('PAID' as const) : ('PARTIAL' as const),
            };
          }
          return inv;
        });

        return {
          ...prev,
          transactions: [newTxn, ...prev.transactions],
          invoices: updatedInvoices,
          metrics: {
            ...prev.metrics,
            totalCollectedEtb: prev.metrics.totalCollectedEtb + paymentData.amountEtb,
            outstandingReceivablesEtb: Math.max(0, prev.metrics.outstandingReceivablesEtb - paymentData.amountEtb),
            reconciledReceiptsCount: prev.metrics.reconciledReceiptsCount + 1,
          },
        };
      });

      return newTxn;
    },
    [persistState, state.profile.fullName]
  );

  /**
   * UC-33 / D-55 / BR-025: Request refund or credit adjustment.
   * If amount > 500 ETB or refund, status is PENDING_DIRECTOR_COAPPROVAL.
   */
  const requestRefundAdjustment = useCallback(
    async (adjData: {
      invoiceNumber: string;
      studentCode: string;
      studentName: string;
      amountEtb: number;
      type: 'REFUND' | 'CREDIT_ADJUSTMENT' | 'SCHOLARSHIP_CREDIT';
      reason: string;
    }) => {
      const response = await fetch('/api/v1/finance/refunds', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          invoiceId: adjData.invoiceNumber,
          invoiceNumber: adjData.invoiceNumber,
          paymentId: adjData.invoiceNumber,
          studentCode: adjData.studentCode,
          studentName: adjData.studentName,
          amountEtb: adjData.amountEtb,
          adjustmentType:
            adjData.type === 'REFUND'
              ? 'Refund'
              : adjData.type === 'SCHOLARSHIP_CREDIT'
                ? 'Credit'
                : 'Credit',
          reason: adjData.reason,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || result?.message || 'Failed to record refund or adjustment.');
      }
      const adjustmentRef =
        result?.refundId
          ? `REF-${String(result.refundId).slice(0, 8).toUpperCase()}`
          : result?.adjustmentId
            ? `ADJ-${String(result.adjustmentId).slice(0, 8).toUpperCase()}`
            : adjData.invoiceNumber;
      const newAdjustment: RefundAdjustmentItem = {
        id: result?.refundId || result?.adjustmentId || adjustmentRef,
        adjustmentRef,
        invoiceNumber: adjData.invoiceNumber,
        studentCode: adjData.studentCode,
        studentName: adjData.studentName,
        amountEtb: adjData.amountEtb,
        type: adjData.type,
        reason: adjData.reason,
        status:
          result?.status === 'Pending'
            ? 'PENDING_DIRECTOR_COAPPROVAL'
            : 'APPROVED',
        requestedAt: new Date().toISOString().slice(0, 10),
      };
      persistState((prev) => ({
        ...prev,
        refunds: [newAdjustment, ...prev.refunds],
      }));
      return newAdjustment;
    },
    [persistState]
  );

  /**
   * Update Accountant profile info
   */
  const updateProfile = useCallback(
    async (patch: Partial<AccountantProfile>) => {
      const response = await fetch('/api/v1/hr/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          phone: patch.phone,
          officeLocation: patch.officeLocation,
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || result?.message || 'Failed to update staff profile.');
      }
      persistState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));
    },
    [persistState]
  );

  return {
    state,
    isLoaded,
    profile: state.profile,
    feeStructures: state.feeStructures,
    invoices: state.invoices,
    transactions: state.transactions,
    refunds: state.refunds,
    metrics: state.metrics,
    verifyPaymentSlip,
    rejectPaymentSlip,
    proposeFeeStructure,
    generateStudentInvoice,
    recordDirectPayment,
    requestRefundAdjustment,
    updateProfile,
  };
}

const sharedFinanceStore = createSharedRoleStore(useFinanceStoreState, () => undefined);

export const FinanceStoreProvider = sharedFinanceStore.Provider;
export const useFinanceStore = sharedFinanceStore.useStore;
