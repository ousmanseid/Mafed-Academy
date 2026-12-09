'use client';

import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  FileCheck,
  Trash2,
  RefreshCw,
  FileText,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Shield,
  Eye,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  FileCode,
  X,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';

export type AllowedDocType =
  | 'GRADE_8_MINISTRY_RESULT'
  | 'GRADE_9_TRANSCRIPT'
  | 'GRADE_10_TRANSCRIPT'
  | 'GRADE_11_TRANSCRIPT'
  | 'ACADEMIC_TRANSCRIPT'
  | 'TRANSFER_LETTER'
  | 'BIRTH_CERTIFICATE';

export interface UploadedDoc {
  docType: AllowedDocType;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
  fileDataUrl?: string;
  documentFileId?: string;
}

export interface Step4Data {
  documents: UploadedDoc[];
}

export interface Step4DocumentUploadProps {
  initialData?: Partial<Step4Data>;
  targetGrade?: string;
  onNext: (data: Step4Data) => void;
  /** Receives the documents uploaded so far, so going back never loses them. */
  onBack: (data?: Step4Data) => void;
}

export interface RequiredDocSlot {
  docType: AllowedDocType;
  title: string;
  description: string;
  isRequired: boolean;
  gradeBadge: string;
}

export function getRequiredDocSlotsForGrade(targetGrade: string = 'GRADE_9'): RequiredDocSlot[] {
  const g = targetGrade.toUpperCase().replace(/[^0-9]/g, '') || '9';
  const slots: RequiredDocSlot[] = [];

  // Grade 8 Ministry Result is required for ALL grades (9, 10, 11, 12)
  slots.push({
    docType: 'GRADE_8_MINISTRY_RESULT',
    title: 'Grade 8 Ministry Examination Result / Certificate',
    description: 'Official regional Ministry of Education Grade 8 certificate or verified mark sheet.',
    isRequired: true,
    gradeBadge: 'Grades 9–12 Mandatory',
  });

  if (g === '10') {
    slots.push({
      docType: 'GRADE_9_TRANSCRIPT',
      title: 'Grade 9 Academic Transcript',
      description: 'Official academic transcript or report card demonstrating Grade 9 completion.',
      isRequired: true,
      gradeBadge: 'Grade 10 Mandatory',
    });
  } else if (g === '11') {
    slots.push({
      docType: 'GRADE_9_TRANSCRIPT',
      title: 'Grade 9 Academic Transcript',
      description: 'Official transcript showing complete Grade 9 subject marks and average.',
      isRequired: true,
      gradeBadge: 'Grade 11 Mandatory',
    });
    slots.push({
      docType: 'GRADE_10_TRANSCRIPT',
      title: 'Grade 10 Academic Transcript',
      description: 'Official transcript showing complete Grade 10 subject marks and promotion.',
      isRequired: true,
      gradeBadge: 'Grade 11 Mandatory',
    });
  } else if (g === '12') {
    slots.push({
      docType: 'GRADE_9_TRANSCRIPT',
      title: 'Grade 9 Academic Transcript',
      description: 'Official transcript showing complete Grade 9 subject marks.',
      isRequired: true,
      gradeBadge: 'Grade 12 Mandatory',
    });
    slots.push({
      docType: 'GRADE_10_TRANSCRIPT',
      title: 'Grade 10 Academic Transcript',
      description: 'Official transcript showing complete Grade 10 subject marks.',
      isRequired: true,
      gradeBadge: 'Grade 12 Mandatory',
    });
    slots.push({
      docType: 'GRADE_11_TRANSCRIPT',
      title: 'Grade 11 Academic Transcript',
      description: 'Official transcript showing Grade 11 STEM / Social Sciences subjects and scores.',
      isRequired: true,
      gradeBadge: 'Grade 12 Mandatory',
    });
  }

  // Supporting optional documents (NO mandatory passport!)
  slots.push({
    docType: 'BIRTH_CERTIFICATE',
    title: 'Birth Certificate / Kebele ID',
    description: 'Ethiopian birth certificate, national ID, or family book registration copy.',
    isRequired: false,
    gradeBadge: 'Optional Supporting Document',
  });

  if (g !== '9') {
    slots.push({
      docType: 'TRANSFER_LETTER',
      title: 'Previous School Transfer Clearance Letter',
      description: 'Official release clearance or conduct certificate from prior accredited school.',
      isRequired: false,
      gradeBadge: 'Optional Supporting Document',
    });
  }

  return slots;
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB limit
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/jpg',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx'];

export const Step4DocumentUpload: React.FC<Step4DocumentUploadProps> = ({
  initialData,
  targetGrade = 'GRADE_9',
  onNext,
  onBack,
}) => {
  const [docs, setDocs] = useState<UploadedDoc[]>(initialData?.documents || []);
  const [error, setError] = useState<string | null>(null);
  const [activeSlotForUpload, setActiveSlotForUpload] = useState<AllowedDocType | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Document Preview Modal State
  const [previewDoc, setPreviewDoc] = useState<UploadedDoc | null>(null);
  const [previewZoom, setPreviewZoom] = useState(1);

  const slots = getRequiredDocSlotsForGrade(targetGrade);
  const requiredSlots = slots.filter((s) => s.isRequired);
  const optionalSlots = slots.filter((s) => !s.isRequired);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const getDoc = (type: AllowedDocType) => docs.find((d) => d.docType === type);

  const processFile = (file: File, type: AllowedDocType) => {
    setError(null);

    const fileExtension = '.' + file.name.split('.').pop()?.toLowerCase();
    const isValidType =
      ALLOWED_MIME_TYPES.includes(file.type) || ALLOWED_EXTENSIONS.includes(fileExtension);

    if (!isValidType) {
      setError(
        `File "${file.name}" has an unsupported format. Supported formats: PDF (.pdf), Microsoft Word (.doc, .docx), and Images (.jpg, .jpeg, .png).`
      );
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError(
        `File "${file.name}" (${formatFileSize(file.size)}) exceeds the maximum allowed size of 10 MB.`
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const fileDataUrl = typeof reader.result === 'string' ? reader.result : undefined;
      let documentFileId: string | undefined;

      if (fileDataUrl) {
        try {
          const uploadRes = await fetch('/api/v1/files/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fileDataUrl,
              mimeType: file.type || 'application/pdf',
              originalName: file.name,
            }),
          });
          if (uploadRes.ok) {
            const uploadedJson = await uploadRes.json();
            documentFileId = uploadedJson.id || uploadedJson.data?.id;
          }
        } catch {
          // Will fallback to sending fileDataUrl directly during application submission
        }
      }

      const newDoc: UploadedDoc = {
        docType: type,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        uploadedAt: new Date().toISOString(),
        fileDataUrl,
        documentFileId,
      };

      setDocs((prev) => [...prev.filter((d) => d.docType !== type), newDoc]);
    };
    reader.readAsDataURL(file);
  };

  const handleRemove = (type: AllowedDocType) => {
    setDocs((prev) => prev.filter((d) => d.docType !== type));
    setError(null);
  };

  const triggerUploadForSlot = (type: AllowedDocType) => {
    setActiveSlotForUpload(type);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validate that ALL required slots for this grade are uploaded
    const missingSlots: string[] = [];
    for (const slot of requiredSlots) {
      const hasUploaded = docs.some(
        (d) =>
          d.docType === slot.docType ||
          (slot.docType === 'GRADE_8_MINISTRY_RESULT' && d.docType === 'ACADEMIC_TRANSCRIPT')
      );
      if (!hasUploaded) {
        missingSlots.push(slot.title);
      }
    }

    if (missingSlots.length > 0) {
      setError(
        `Please upload all mandatory documents before proceeding. Missing: ${missingSlots.join(
          ', '
        )}.`
      );
      return;
    }

    onNext({ documents: docs });
  };

  const renderSlotCard = (slot: RequiredDocSlot) => {
    const uploaded = getDoc(slot.docType);
    const isImage =
      uploaded?.mimeType.startsWith('image/') ||
      /\.(jpg|jpeg|png)$/i.test(uploaded?.fileName || '');
    const isPdf =
      uploaded?.mimeType === 'application/pdf' || /\.pdf$/i.test(uploaded?.fileName || '');
    const isWord =
      uploaded?.mimeType.includes('word') || /\.(doc|docx)$/i.test(uploaded?.fileName || '');

    return (
      <div
        key={slot.docType}
        className={`p-4 sm:p-5 rounded-2xl border transition-all ${uploaded
          ? 'bg-emerald-50/70 border-emerald-400/60 shadow-xs'
          : slot.isRequired
            ? 'bg-amber-50/40 border-amber-300 hover:border-[#0B1843]'
            : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900 font-serif">
                {slot.title}
              </span>
              <span
                className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${slot.isRequired
                  ? 'bg-red-100 text-red-800 border border-red-200'
                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
              >
                {slot.isRequired ? 'Mandatory Required' : 'Optional'}
              </span>
              <span className="text-[10px] font-semibold text-slate-500 font-mono">
                {slot.gradeBadge}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              {slot.description}
            </p>
          </div>

          <div className="shrink-0 self-start">
            <span className="text-[11px] text-slate-400 font-mono">
              PDF, Word (.doc, .docx), Images • ≤10 MB
            </span>
          </div>
        </div>

        {/* Uploaded View */}
        {uploaded ? (
          <div className="mt-4 p-3.5 bg-white rounded-xl border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                {isWord ? <FileCode className="w-5 h-5" /> : <FileCheck className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-slate-900 truncate block">
                  {uploaded.fileName}
                </span>
                <span className="text-[11px] text-emerald-700 font-medium">
                  {formatFileSize(uploaded.fileSize)} · Attached {new Date(uploaded.uploadedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              {/* Preview Button (a file restored from a saved draft is kept on the server; re-select it to preview) */}
              {uploaded.fileDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewDoc(uploaded);
                    setPreviewZoom(1);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                  Preview
                </button>
              )}

              {/* Replace Button */}
              <button
                type="button"
                onClick={() => triggerUploadForSlot(slot.docType)}
                className="px-3 py-1.5 rounded-lg border border-emerald-300 hover:bg-[#F2F4FA] text-emerald-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Replace
              </button>

              {/* Remove Button */}
              <button
                type="button"
                onClick={() => handleRemove(slot.docType)}
                className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                title="Remove attachment"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          /* Empty / Upload Trigger */
          <div
            onClick={() => triggerUploadForSlot(slot.docType)}
            className="mt-3.5 border-2 border-dashed border-slate-300 hover:border-[#0B1843] rounded-xl p-4 text-center cursor-pointer bg-slate-50/60 hover:bg-white transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 text-left">
              <div className="w-9 h-9 rounded-lg bg-[#0B1843]/10 text-[#0B1843] flex items-center justify-center shrink-0">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-bold text-[#0B1843] block">
                  Click to select {slot.title}
                </span>
                <span className="text-[11px] text-slate-500">
                  Select PDF scan, Word document (.doc, .docx), or photo from your device
                </span>
              </div>
            </div>

            <span className="px-3 py-1.5 rounded-lg bg-[#0B1843] text-white text-xs font-semibold self-end sm:self-auto shrink-0 shadow-xs">
              Upload File
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <form onSubmit={handleSubmit}>
      {/* Hidden Global File Input */}
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
        onChange={(e) => {
          if (e.target.files?.[0] && activeSlotForUpload) {
            processFile(e.target.files[0], activeSlotForUpload);
          }
        }}
      />

      <Card className="border border-slate-200/80 shadow-md">
        <CardHeader className="border-b border-slate-100 bg-[#FAF9F6]/60 pb-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B07D4F]">
                Step 4 of 5
              </span>
              <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-[#0B1843] mt-1">
                Required Academic Document Upload
              </CardTitle>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B1843]/5 border border-[#0B1843]/15 text-[#0B1843] text-xs font-semibold">
              <Shield className="w-4 h-4 text-[#0B1843]" />
              <span>Grade Requirement Verification</span>
            </div>
          </div>
          <CardDescription className="text-slate-500 text-xs sm:text-sm mt-1">
            Academic document requirements automatically tailored for{' '}
            <strong className="text-slate-800">
              {targetGrade.replace('GRADE_', 'Grade ')}
            </strong>
            . Supported: PDF, Word (.doc, .docx), and Images (.jpg, .png) up to 10 MB. No passport
            required.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Error Banner */}
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-700 text-sm animate-in fade-in duration-200">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold block">Mandatory Document Notice</span>
                <span className="text-xs sm:text-sm leading-relaxed">{error}</span>
              </div>
            </div>
          )}

          {/* Privacy & Grade Context Banner */}
          <div className="p-3.5 bg-[#0B1843]/5 rounded-xl border border-[#0B1843]/15 flex items-center justify-between text-xs text-[#0B1843]">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#B07D4F] shrink-0" />
              <span>
                Upload requirements adjusted for{' '}
                <strong>{targetGrade.replace('GRADE_', 'Grade ')}</strong> admission docket. All
                transcripts are reviewed by Admissions prior to Finance clearance.
              </span>
            </div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B1843] bg-white px-2.5 py-1 rounded-md border border-[#0B1843]/20">
              {docs.length} of {requiredSlots.length} Mandatory Uploaded
            </span>
          </div>

          {/* SECTION 1: MANDATORY GRADE-DEPENDENT REQUIREMENTS */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0B1843] uppercase tracking-wider">
                1. Mandatory Academic Documents for {targetGrade.replace('GRADE_', 'Grade ')}
              </span>
              <span className="text-xs text-red-600 font-bold">
                All {requiredSlots.length} documents required
              </span>
            </div>

            <div className="space-y-3.5">
              {requiredSlots.map((slot) => renderSlotCard(slot))}
            </div>
          </div>

          {/* SECTION 2: OPTIONAL SUPPORTING DOCUMENTS */}
          {optionalSlots.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  2. Supplementary Records (Optional)
                </span>
                <span className="text-[11px] text-slate-400">
                  Optional supporting documentation
                </span>
              </div>

              <div className="space-y-3.5">
                {optionalSlots.map((slot) => renderSlotCard(slot))}
              </div>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex items-center justify-between p-6 bg-slate-50/60 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => onBack({ documents: docs })}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
            className="px-5 py-2.5 rounded-xl border-slate-300 text-slate-700 hover:bg-white"
          >
            Back to Step 3: Academic History
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
            className="px-7 py-3 bg-[#0B1843] hover:bg-[#07102E] text-white shadow-sm font-semibold rounded-xl cursor-pointer"
          >
            Continue to Step 5: Review &amp; Submit
          </Button>
        </CardFooter>
      </Card>

      {/* DOCUMENT PREVIEW MODAL */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#0B1843]" />
                <div>
                  <h4 className="text-sm font-bold text-slate-900 truncate max-w-md">
                    {previewDoc.fileName}
                  </h4>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {previewDoc.docType} · {formatFileSize(previewDoc.fileSize)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Zoom Controls */}
                <button
                  type="button"
                  onClick={() => setPreviewZoom((z) => Math.max(0.5, z - 0.2))}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono font-semibold text-slate-600 px-1">
                  {Math.round(previewZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewZoom((z) => Math.min(2.5, z + 0.2))}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewZoom(1)}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  title="Reset Zoom"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {/* Download Button */}
                {previewDoc.fileDataUrl && (
                  <a
                    href={previewDoc.fileDataUrl}
                    download={previewDoc.fileName}
                    className="p-1.5 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E] flex items-center gap-1 text-xs font-bold px-2.5"
                    title="Download Original"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                )}

                {/* Close Button */}
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer ml-2"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body / Viewer */}
            <div className="flex-1 p-6 overflow-auto bg-slate-100 flex items-center justify-center min-h-[380px]">
              {previewDoc.mimeType.startsWith('image/') ||
                /\.(jpg|jpeg|png)$/i.test(previewDoc.fileName) ? (
                <div
                  style={{ transform: `scale(${previewZoom})`, transition: 'transform 0.15s ease' }}
                  className="origin-center max-w-full"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewDoc.fileDataUrl}
                    alt={previewDoc.fileName}
                    className="max-h-[500px] object-contain rounded-lg shadow-md border bg-white"
                  />
                </div>
              ) : previewDoc.mimeType === 'application/pdf' ||
                /\.pdf$/i.test(previewDoc.fileName) ? (
                <div
                  style={{
                    transform: `scale(${previewZoom})`,
                    width: '100%',
                    height: '520px',
                    transition: 'transform 0.15s ease',
                  }}
                  className="origin-top"
                >
                  <iframe
                    src={previewDoc.fileDataUrl}
                    title={previewDoc.fileName}
                    className="w-full h-full rounded-lg border bg-white shadow-md"
                  />
                </div>
              ) : (
                /* Word Document (.doc / .docx) preview card */
                <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4 max-w-md shadow-lg">
                  <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto border border-blue-200">
                    <FileCode className="w-8 h-8" />
                  </div>
                  <div>
                    <h5 className="font-bold text-slate-900 text-base">{previewDoc.fileName}</h5>
                    <p className="text-xs text-slate-500 mt-1 font-mono">
                      Microsoft Word Document ({formatFileSize(previewDoc.fileSize)})
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Word documents are safely stored in the MAFED admission repository. You can
                    download the original file to view full formatting in Microsoft Word.
                  </p>
                  {previewDoc.fileDataUrl && (
                    <a
                      href={previewDoc.fileDataUrl}
                      download={previewDoc.fileName}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1843] text-white text-xs font-bold shadow-xs hover:bg-[#07102E]"
                    >
                      <Download className="w-4 h-4" />
                      Download Word Document
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
