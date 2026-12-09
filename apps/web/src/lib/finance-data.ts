/**
 * MAFED School Management System — Finance & Accountant Domain Engine & Authoritative Data Store
 * Actor: ACT-07 (Accountant / Chief Bursar)
 * Primary Documentation References:
 * - MOD-10 (Finance, Invoicing & ETB Ledger: Sec 8.1–8.5, 16.4, FR-015, FR-016, FR-017)
 * - WF-07 (Monthly Fee & Payment Lifecycle: UC-31, UC-32, UC-33, BR-007, BR-024..027)
 * - WF-14 (Fee Version Approval & Activation: UC-29, UC-30, BR-023, BR-026, IC-12)
 * - Boundary of Authority: Finance operations scope. Cannot verify payments without provider callback or bank evidence (P-6, BR-007). Cannot activate fee changes without School Director approval (BR-023, TC-040). Cannot delete transactions (BR-024).
 */

export interface AccountantProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  tenureStartYear: string;
  department: string;
  fiscalYear: string;
  authorityStatement: string;
}

export interface FeeStructureItem {
  id: string;
  feeVersionCode: string; // e.g. FEE-2026-V1
  academicYear: string;
  gradeLevel: string; // e.g. Grades 9-10, Grades 11-12 Natural Science (high school only: Grades 9-12)
  annualTuitionEtb: number;
  monthlyInstallmentEtb: number; // 10 periods per BR-026
  registrationFeeEtb: number;
  labAndTechFeeEtb: number;
  status: 'Draft' | 'Pending_Director_Approval' | 'Active' | 'Archived';
  directorApprovedBy?: string;
  effectiveFrom: string; // BR-023
}

export interface StudentInvoiceItem {
  id: string;
  invoiceNumber: string; // e.g. INV-2026-000101
  studentCode: string; // e.g. STD-2026-0019
  studentName: string;
  gradeLevel: string;
  guardianName: string;
  guardianPhone: string;
  totalDueEtb: number;
  paidAmountEtb: number;
  outstandingBalanceEtb: number;
  status: 'PAID' | 'PARTIAL' | 'UNPAID' | 'OVERDUE';
  periodMonth: string; // e.g. Meskerem 2017 / October 2026
  dueDate: string;
  createdDate: string;
}

export interface PaymentTransactionItem {
  id: string;
  receiptNumber: string; // e.g. RCT-2026-000412
  studentCode: string;
  studentName: string;
  gradeLevel: string;
  amountEtb: number;
  channel: 'TELEBIRR' | 'CBE_BIRR' | 'BANK_DEPOSIT' | 'AWASH_BANK';
  transactionRef: string;
  providerCallbackVerified: boolean;
  paymentProofDoc?: string;
  status: 'VERIFIED' | 'PENDING_SLIP_VERIFICATION' | 'ALLOCATED' | 'REJECTED';
  allocatedObligation: string; // e.g. Meskerem 2017 Tuition
  verifiedAt: string;
  verifiedBy: string;
  auditNotes?: string;
}

export interface RefundAdjustmentItem {
  id: string;
  adjustmentRef: string; // e.g. ADJ-2026-0012
  invoiceNumber: string;
  studentCode: string;
  studentName: string;
  amountEtb: number;
  type: 'REFUND' | 'CREDIT_ADJUSTMENT' | 'SCHOLARSHIP_CREDIT';
  reason: string;
  status: 'PENDING_DIRECTOR_COAPPROVAL' | 'APPROVED' | 'DISBURSED';
  directorCoApprovedBy?: string; // D-55 dual authorization
  requestedAt: string;
  disbursedAt?: string;
}

export interface FinanceMetrics {
  totalFiscalTargetEtb: number;
  totalCollectedEtb: number;
  collectionRatePct: number;
  telebirrTotalEtb: number;
  cbeTotalEtb: number;
  bankDepositTotalEtb: number;
  outstandingReceivablesEtb: number;
  reconciledReceiptsCount: number;
}

export const INITIAL_ACCOUNTANT_PROFILE: AccountantProfile = {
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
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_FEE_STRUCTURES: FeeStructureItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_STUDENT_INVOICES: StudentInvoiceItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_PAYMENT_TRANSACTIONS: PaymentTransactionItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_REFUND_ADJUSTMENTS: RefundAdjustmentItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_FINANCE_METRICS: FinanceMetrics = {
  totalFiscalTargetEtb: 0,
  totalCollectedEtb: 0,
  collectionRatePct: 0,
  telebirrTotalEtb: 0,
  cbeTotalEtb: 0,
  bankDepositTotalEtb: 0,
  outstandingReceivablesEtb: 0,
  reconciledReceiptsCount: 0,
}; // ZERO-MOCK: fabricated records removed
