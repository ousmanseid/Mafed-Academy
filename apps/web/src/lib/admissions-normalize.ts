import type { ViewableDocumentItem } from '@/components/documents/document-viewer';
import type { DocumentCheck } from '@/components/admission/document-check';

export interface NormalizedApplicationDocument extends ViewableDocumentItem {
  id: string;
  documentFileId: string;
  fileName: string;
  mimeType: string;
  docRequirementCode: string;
  verificationStatus: string;
  viewUrl: string;
  downloadUrl: string;
  byteSize: number;
  createdAt?: string;
  /** Latest automatic check; null when it never ran or the viewer may not see it. */
  check: DocumentCheck | null;
}

export interface NormalizedApplicationRecord {
  id: string;
  applicationNumber: string;
  studentFullName: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  address: string;
  pathway: string;
  targetGrade: string;
  targetGradeId?: string | null;
  streamPreference: string;
  academicYear: string;
  previousSchoolName: string;
  lastGradeCompleted?: string | null;
  transferReason?: string | null;
  guardianFullName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianNationalId: string;
  status: string;
  financeStatus: string;
  financeNotes?: string | null;
  financeVerifiedAt?: string | null;
  registrarStatus: string;
  admissionNotes?: string | null;
  rejectionReason?: string | null;
  correctionReason?: string | null;
  enrolledStudentId?: string | null;
  paymentMethod?: string;
  paymentReference?: string;
  paymentRequiredEtb: number;
  paymentVerified: boolean;
  payments: Array<{
    id: string;
    provider: string;
    providerReference: string;
    amount: number;
    status: string;
    evidenceFileId?: string | null;
    notes?: string | null;
    rejectedReason?: string | null;
    receiptNumber?: string | null;
    createdAt: string;
    verifiedAt?: string | null;
  }>;
  documents: NormalizedApplicationDocument[];
  submittedAt: string;
  updatedAt?: string;
  transferredAt?: string | null;
  transferredByUserId?: string | null;
  transferredByName?: string | null;
  statusHistory: Array<{
    id: string;
    fromStatus?: string | null;
    toStatus: string;
    reason?: string | null;
    actorUserId?: string | null;
    actorName?: string | null;
    createdAt: string;
  }>;
  transferRecord?: {
    id: string;
    previousSchoolName: string;
    lastGradeCompleted: string | number;
    transcriptFileId?: string | null;
    verificationStatus: string;
    verifiedByUserId?: string | null;
    verifiedByName?: string | null;
  } | null;
}

export function normalizeApplicationRecord(raw: any): NormalizedApplicationRecord {
  const personal = raw?.personalInfo || raw?.personalInfoJson || {};
  const parent = raw?.parentContact || raw?.parentContactJson || {};
  const payInfo = raw?.paymentInfo || raw?.paymentInfoJson || {};

  const docs: NormalizedApplicationDocument[] = (raw?.documents || []).map((d: any, i: number) => {
    const fileId = String(d.documentFileId || d.id || `doc-${i}`);
    const fileName = d.fileName || d.name || 'Document.pdf';
    return {
      id: String(d.id || fileId),
      documentFileId: fileId,
      fileName,
      mimeType: d.mimeType || (/\.pdf$/i.test(fileName) ? 'application/pdf' : 'image/jpeg'),
      docRequirementCode: d.docRequirementCode || d.documentType || 'Credential',
      verificationStatus: d.verificationStatus || (d.verified ? 'Verified' : 'Pending'),
      viewUrl: d.viewUrl || (d.documentFileId ? `/api/v1/files/${d.documentFileId}/view` : d.fileUrl || ''),
      downloadUrl:
        d.downloadUrl || (d.documentFileId ? `/api/v1/files/${d.documentFileId}/download` : d.fileUrl || ''),
      byteSize: Number(d.byteSize || 0),
      createdAt: d.createdAt || d.uploadedAt,
      check: d.check ?? null,
    };
  });

  const latestPay = Array.isArray(raw?.payments) && raw.payments.length > 0 ? raw.payments[0] : null;

  return {
    id: String(raw?.id || raw?.applicationNumber || ''),
    applicationNumber: String(raw?.applicationNumber || ''),
    studentFullName: String(raw?.studentName || raw?.applicantFullName || raw?.studentFullName || personal.fullName || ''),
    email: String(raw?.email || personal.email || ''),
    phone: String(raw?.phone || personal.phone || ''),
    gender: String(raw?.gender || personal.gender || ''),
    dateOfBirth: String(raw?.dateOfBirth || personal.dateOfBirth || ''),
    address: String(raw?.address || personal.address || ''),
    pathway: String(raw?.pathway || 'New'),
    targetGrade: String(raw?.gradeLevel || raw?.targetGrade || ''),
    targetGradeId: raw?.targetGradeId || null,
    streamPreference: String(raw?.streamName || raw?.streamPreference || 'GENERAL'),
    academicYear: String(raw?.admissionCycle || raw?.academicYear || '2026/2027'),
    previousSchoolName: String(raw?.previousSchool || raw?.previousSchoolName || ''),
    lastGradeCompleted: raw?.lastGradeCompleted || raw?.transferRecord?.lastGradeCompleted || null,
    transferReason: personal.transferReason || raw?.transferReason || null,
    guardianFullName: String(parent.guardianFullName || raw?.guardianFullName || ''),
    guardianRelationship: String(parent.guardianRelationship || raw?.guardianRelationship || 'Parent'),
    guardianPhone: String(parent.guardianPhone || raw?.guardianPhone || raw?.phone || ''),
    guardianEmail: String(parent.guardianEmail || raw?.guardianEmail || raw?.email || ''),
    guardianNationalId: String(parent.guardianNationalId || raw?.guardianNationalId || ''),
    status: String(raw?.status || 'Submitted'),
    financeStatus: String(raw?.financeStatus || 'Pending'),
    financeNotes: raw?.financeNotes || null,
    financeVerifiedAt: raw?.financeVerifiedAt || null,
    registrarStatus: String(raw?.registrarStatus || 'NotReady'),
    admissionNotes: raw?.admissionNotes || null,
    rejectionReason: raw?.rejectionReason || null,
    correctionReason: raw?.correctionReason || raw?.correctionRequestedNotes || null,
    enrolledStudentId: raw?.enrolledStudentId || null,
    paymentMethod: latestPay?.provider || payInfo.method || raw?.paymentMethod || undefined,
    paymentReference: latestPay?.providerReference || payInfo.providerReference || payInfo.reference || raw?.paymentReference || undefined,
    // From the approved tariff (server). 0 = not set yet; never a built-in default amount.
    paymentRequiredEtb: Number(raw?.paymentRequiredEtb ?? payInfo.requiredAmountEtb ?? 0) || 0,
    paymentVerified: Boolean(raw?.paymentVerified || raw?.financeStatus === 'Verified'),
    payments: Array.isArray(raw?.payments) ? raw.payments : [],
    documents: docs,
    statusHistory: Array.isArray(raw?.statusHistory) ? raw.statusHistory : [],
    transferRecord: raw?.transferRecord || null,
    submittedAt: String(raw?.submittedAt || raw?.createdAt || new Date().toISOString()),
    updatedAt: raw?.updatedAt,
    transferredAt: raw?.transferredAt || null,
    transferredByUserId: raw?.transferredByUserId || null,
    transferredByName: raw?.transferredByName || null,
  };
}

export interface FinanceTransferReadiness {
  canDecideStatus: boolean;
  alreadyTransferred: boolean;
  allDocsVerified: boolean;
  transferCleared: boolean;
  isComplete: boolean;
  readyToSend: boolean;
  blockerReason: string | null;
}

export function evaluateFinanceTransferReadiness(app: NormalizedApplicationRecord): FinanceTransferReadiness {
  const alreadyTransferred = [
    'ApprovedByAdmissions',
    'FinancePending',
    'PaymentVerified',
    'RegistrationProcessing',
    'Enrolled',
  ].includes(app.status);
  const canDecideStatus = ['Submitted', 'UnderReview', 'WaitingList'].includes(app.status);
  const allDocsVerified =
    app.documents.length > 0 && app.documents.every((d) => d.verificationStatus === 'Verified');
  const transferCleared =
    app.pathway !== 'Transfer' ||
    !app.transferRecord ||
    app.transferRecord.verificationStatus === 'Verified';
  const needsStream = /grade\s*(11|12)\b/i.test(app.targetGrade || '');
  const hasStream =
    !needsStream || (Boolean(app.streamPreference?.trim()) && app.streamPreference !== 'GENERAL');
  const hasTransferOrigin =
    app.pathway !== 'Transfer' || Boolean(app.previousSchoolName?.trim() || app.transferRecord);
  const isComplete = Boolean(
    app.studentFullName?.trim() &&
      app.targetGrade?.trim() &&
      app.email?.trim() &&
      hasStream &&
      hasTransferOrigin,
  );

  let blockerReason: string | null = null;
  if (alreadyTransferred) {
    blockerReason = 'Already approved and transferred from Admissions.';
  } else if (!canDecideStatus) {
    blockerReason = `Applications in "${getReadableAdmissionStatus(app.status)}" cannot be sent to Finance directly.`;
  } else if (!isComplete) {
    blockerReason = 'Application is missing required student, email, grade/stream, or previous school details.';
  } else if (app.documents.length === 0) {
    blockerReason = 'No supporting documents have been uploaded.';
  } else if (!allDocsVerified) {
    blockerReason = 'Some documents did not pass the automatic check. Review them, then accept them or request a correction.';
  } else if (!transferCleared) {
    blockerReason = 'The transfer clearance from the previous school is not verified yet.';
  }

  return {
    canDecideStatus,
    alreadyTransferred,
    allDocsVerified,
    transferCleared,
    isComplete,
    readyToSend: canDecideStatus && isComplete && allDocsVerified && transferCleared,
    blockerReason,
  };
}

export function getReadableAdmissionStatus(status: string): string {
  switch (status) {
    case 'Submitted':
      return 'Waiting for Admission Review';
    case 'UnderReview':
      return 'Under Document Verification';
    case 'NeedsCorrection':
      return 'Correction Requested';
    case 'ApprovedByAdmissions':
      return 'Approved by Admission · Awaiting Finance';
    case 'FinancePending':
      return 'Approved by Admission · Finance Processing';
    case 'FinanceRejected':
      return 'Payment Rejected by Finance';
    case 'PaymentVerified':
      return 'Payment Verified · Sent to Registrar';
    case 'Enrolled':
      return 'Registration Completed';
    case 'WaitingList':
      return 'Waitlisted';
    case 'Rejected':
      return 'Rejected';
    default:
      return status;
  }
}

export function getAdmissionStatusBadgeClass(status: string): string {
  if (status === 'Enrolled') return 'bg-emerald-100 text-emerald-900 border border-emerald-300';
  if (status === 'PaymentVerified') return 'bg-sky-50 text-sky-800 border border-sky-200';
  if (status === 'ApprovedByAdmissions') return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
  if (status === 'UnderReview') return 'bg-indigo-50 text-indigo-800 border border-indigo-200';
  if (status === 'NeedsCorrection') return 'bg-amber-50 text-amber-800 border border-amber-200';
  if (status === 'WaitingList') return 'bg-blue-50 text-blue-800 border border-blue-200';
  if (status === 'Rejected' || status === 'FinanceRejected') {
    return 'bg-rose-50 text-rose-800 border border-rose-200';
  }
  return 'bg-slate-100 text-slate-800 border border-slate-200';
}
