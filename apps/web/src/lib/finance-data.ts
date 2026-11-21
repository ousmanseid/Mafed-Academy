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
  gradeLevel: string; // e.g. Secondary Grades 9-10, Secondary Grades 11-12 STEM, Primary 1-8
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
  id: 'fin-yared-007',
  fullName: 'Yared Shimelis Fekadu',
  staffId: 'STF-FIN-0071',
  roleTitle: 'Chief Accountant & Bursar Lead',
  email: 'accountant@mafed.edu.et',
  phone: '+251 11 663 2107',
  officeLocation: 'Bursar & Finance Directorate, Ground Floor, Admin Wing, Bole HQ',
  tenureStartYear: '2019',
  department: 'Office of Financial Administration & Bursary',
  fiscalYear: '2026 / 2018–2019 E.C.',
  authorityStatement:
    'Chief stewardship over institutional fee billing, Telebirr/CBE payment reconciliation, receipt issuance, and statutory tax reporting. Fee modifications require Director approval.',
};

export const INITIAL_FEE_STRUCTURES: FeeStructureItem[] = [
  {
    id: 'fee-01',
    feeVersionCode: 'FEE-2026-V1',
    academicYear: '2026–2027',
    gradeLevel: 'Secondary Grades 9–10 (Foundation)',
    annualTuitionEtb: 45000,
    monthlyInstallmentEtb: 4500, // 10 equal monthly periods (BR-026)
    registrationFeeEtb: 2500,
    labAndTechFeeEtb: 1800,
    status: 'Active',
    directorApprovedBy: 'Dr. Girma Haile Mekonnen',
    effectiveFrom: '2026-09-01',
  },
  {
    id: 'fee-02',
    feeVersionCode: 'FEE-2026-V2',
    academicYear: '2026–2027',
    gradeLevel: 'Secondary Grades 11–12 (Natural Sciences STEM)',
    annualTuitionEtb: 52000,
    monthlyInstallmentEtb: 5200,
    registrationFeeEtb: 2500,
    labAndTechFeeEtb: 3500,
    status: 'Active',
    directorApprovedBy: 'Dr. Girma Haile Mekonnen',
    effectiveFrom: '2026-09-01',
  },
  {
    id: 'fee-03',
    feeVersionCode: 'FEE-2026-V3',
    academicYear: '2026–2027',
    gradeLevel: 'Primary Foundation (Grades 1–8)',
    annualTuitionEtb: 38000,
    monthlyInstallmentEtb: 3800,
    registrationFeeEtb: 2000,
    labAndTechFeeEtb: 1200,
    status: 'Active',
    directorApprovedBy: 'Dr. Girma Haile Mekonnen',
    effectiveFrom: '2026-09-01',
  },
  {
    id: 'fee-04',
    feeVersionCode: 'FEE-2027-PROP',
    academicYear: '2027–2028',
    gradeLevel: 'Cambridge Advanced International IGCSE',
    annualTuitionEtb: 65000,
    monthlyInstallmentEtb: 6500,
    registrationFeeEtb: 4000,
    labAndTechFeeEtb: 5000,
    status: 'Pending_Director_Approval', // WF-14, BR-023
    effectiveFrom: '2027-09-01',
  },
];

export const INITIAL_STUDENT_INVOICES: StudentInvoiceItem[] = [
  {
    id: 'inv-01',
    invoiceNumber: 'INV-2026-000101',
    studentCode: 'STD-2026-0019',
    studentName: 'Dawit Alemu Haile',
    gradeLevel: 'Grade 11-A',
    guardianName: 'Alemu Haile',
    guardianPhone: '+251 91 123 4567',
    totalDueEtb: 5200,
    paidAmountEtb: 5200,
    outstandingBalanceEtb: 0,
    status: 'PAID',
    periodMonth: 'Meskerem 2017 / Oct 2026',
    dueDate: '2026-10-10',
    createdDate: '2026-09-25',
  },
  {
    id: 'inv-02',
    invoiceNumber: 'INV-2026-000102',
    studentCode: 'STD-2026-0042',
    studentName: 'Selamawit Tadesse',
    gradeLevel: 'Grade 10-B',
    guardianName: 'Tadesse Bekele',
    guardianPhone: '+251 91 234 5678',
    totalDueEtb: 4500,
    paidAmountEtb: 4500,
    outstandingBalanceEtb: 0,
    status: 'PAID',
    periodMonth: 'Meskerem 2017 / Oct 2026',
    dueDate: '2026-10-10',
    createdDate: '2026-09-25',
  },
  {
    id: 'inv-03',
    invoiceNumber: 'INV-2026-000103',
    studentCode: 'STD-2026-0088',
    studentName: 'Yared Getachew Bekele',
    gradeLevel: 'Grade 9-A',
    guardianName: 'Getachew Bekele',
    guardianPhone: '+251 91 345 6789',
    totalDueEtb: 4500,
    paidAmountEtb: 0,
    outstandingBalanceEtb: 4500,
    status: 'UNPAID',
    periodMonth: 'Tikimt 2017 / Nov 2026',
    dueDate: '2026-11-10',
    createdDate: '2026-10-25',
  },
  {
    id: 'inv-04',
    invoiceNumber: 'INV-2026-000104',
    studentCode: 'STD-2026-0104',
    studentName: 'Bethlehem Fikru Alemu',
    gradeLevel: 'Grade 8-A',
    guardianName: 'Fikru Alemu',
    guardianPhone: '+251 91 456 7890',
    totalDueEtb: 2850, // 25% Director scholarship reduction (MOD-08)
    paidAmountEtb: 2850,
    outstandingBalanceEtb: 0,
    status: 'PAID',
    periodMonth: 'Tikimt 2017 / Nov 2026',
    dueDate: '2026-11-10',
    createdDate: '2026-10-25',
  },
];

export const INITIAL_PAYMENT_TRANSACTIONS: PaymentTransactionItem[] = [
  {
    id: 'v-01',
    receiptNumber: 'RCT-2026-000412',
    studentCode: 'STD-2026-0019',
    studentName: 'Dawit Alemu Haile',
    gradeLevel: 'Grade 11-A',
    amountEtb: 5200,
    channel: 'TELEBIRR',
    transactionRef: 'TLB-99812480',
    providerCallbackVerified: true,
    status: 'VERIFIED',
    allocatedObligation: 'Meskerem 2017 Tuition (Grade 11 STEM)',
    verifiedAt: 'Today, 11:15 AM',
    verifiedBy: 'Yared Shimelis Fekadu (ACT-07)',
  },
  {
    id: 'v-02',
    receiptNumber: 'RCT-2026-000413',
    studentCode: 'STD-2026-0042',
    studentName: 'Selamawit Tadesse',
    gradeLevel: 'Grade 10-B',
    amountEtb: 4500,
    channel: 'CBE_BIRR',
    transactionRef: 'CBE-TXN-419280',
    providerCallbackVerified: true,
    status: 'VERIFIED',
    allocatedObligation: 'Meskerem 2017 Tuition (Grade 10 Foundation)',
    verifiedAt: 'Today, 10:40 AM',
    verifiedBy: 'Yared Shimelis Fekadu (ACT-07)',
  },
  {
    id: 'v-03',
    receiptNumber: 'RCT-2026-000414',
    studentCode: 'STD-2026-0088',
    studentName: 'Yared Getachew Bekele',
    gradeLevel: 'Grade 9-A',
    amountEtb: 4500,
    channel: 'BANK_DEPOSIT',
    transactionRef: 'SLIP-BOLE-08912',
    providerCallbackVerified: false,
    paymentProofDoc: 'CBE_Deposit_Slip_Yared_Nov.pdf',
    status: 'PENDING_SLIP_VERIFICATION',
    allocatedObligation: 'Tikimt 2017 Tuition (Pending Slip Verification)',
    verifiedAt: 'Pending Slip Verification',
    verifiedBy: '-',
  },
];

export const INITIAL_REFUND_ADJUSTMENTS: RefundAdjustmentItem[] = [
  {
    id: 'adj-01',
    adjustmentRef: 'ADJ-2026-0011',
    invoiceNumber: 'INV-2026-000104',
    studentCode: 'STD-2026-0104',
    studentName: 'Bethlehem Fikru Alemu',
    amountEtb: 950,
    type: 'SCHOLARSHIP_CREDIT',
    reason: 'Approved 25% Director academic excellence reduction applied retrospectively (MOD-08).',
    status: 'APPROVED',
    directorCoApprovedBy: 'Dr. Girma Haile Mekonnen',
    requestedAt: '2026-11-15',
    disbursedAt: '2026-11-16',
  },
  {
    id: 'adj-02',
    adjustmentRef: 'ADJ-2026-0012',
    invoiceNumber: 'INV-2026-000102',
    studentCode: 'STD-2026-0042',
    studentName: 'Selamawit Tadesse',
    amountEtb: 500,
    type: 'REFUND',
    reason: 'Duplicate registration fee deposit on Telebirr gateway.',
    status: 'PENDING_DIRECTOR_COAPPROVAL',
    requestedAt: '2026-11-20',
  },
];

export const INITIAL_FINANCE_METRICS: FinanceMetrics = {
  totalFiscalTargetEtb: 16000000,
  totalCollectedEtb: 14840000,
  collectionRatePct: 92.8,
  telebirrTotalEtb: 8900000,
  cbeTotalEtb: 4400000,
  bankDepositTotalEtb: 1540000,
  outstandingReceivablesEtb: 1160000,
  reconciledReceiptsCount: 3298,
};
