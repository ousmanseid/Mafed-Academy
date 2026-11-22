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
  HelpCircle,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';

export type AllowedDocType =
  | 'GRADE_8_MINISTRY_RESULT'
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
}

export interface Step4Data {
  documents: UploadedDoc[];
}

export interface Step4DocumentUploadProps {
  initialData?: Partial<Step4Data>;
  targetGrade?: string;
  onNext: (data: Step4Data) => void;
  onBack: () => void;
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB limit
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];

export const Step4DocumentUpload: React.FC<Step4DocumentUploadProps> = ({
  initialData,
  targetGrade = 'GRADE_9',
  onNext,
  onBack,
}) => {
  const [docs, setDocs] = useState<UploadedDoc[]>(initialData?.documents || []);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const transferInputRef = useRef<HTMLInputElement | null>(null);
  const birthInputRef = useRef<HTMLInputElement | null>(null);

  const isTransfer = targetGrade === 'GRADE_10' || targetGrade === 'GRADE_11' || targetGrade === 'GRADE_12';

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const processFile = (file: File, type: AllowedDocType) => {
    setError(null);

    // Format validation
    const fileExtension = '.' + file.name.split('.').pop()?.toLowerCase();
    const isValidType =
      ALLOWED_MIME_TYPES.includes(file.type) || ALLOWED_EXTENSIONS.includes(fileExtension);

    if (!isValidType) {
      setError(
        `File "${file.name}" has an invalid format. Only PDF, JPG, and PNG documents are accepted.`
      );
      return;
    }

    // Size validation
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError(
        `File "${file.name}" (${formatFileSize(file.size)}) exceeds the maximum allowed size of 10 MB.`
      );
      return;
    }

    // Read file data URL for preview and submission
    const reader = new FileReader();
    reader.onload = () => {
      const newDoc: UploadedDoc = {
        docType: type,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        uploadedAt: new Date().toISOString(),
        fileDataUrl: typeof reader.result === 'string' ? reader.result : undefined,
      };

      setDocs((prev) => [...prev.filter((d) => d.docType !== type), newDoc]);
    };
    reader.readAsDataURL(file);
  };

  const handleRemove = (type: AllowedDocType) => {
    setDocs((prev) => prev.filter((d) => d.docType !== type));
    setError(null);
  };

  const getDoc = (type: AllowedDocType) => docs.find((d) => d.docType === type);
  const hasDoc = (type: AllowedDocType) => docs.some((d) => d.docType === type);

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent, type: AllowedDocType) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0], type);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // The Grade 8 Ministry Result is the strictly required academic document
    const hasMinistryResult =
      hasDoc('GRADE_8_MINISTRY_RESULT') || hasDoc('ACADEMIC_TRANSCRIPT');

    if (!hasMinistryResult) {
      setError(
        'The Grade 8 Ministry Examination Result is required before your application can be submitted. Please upload your result document.'
      );
      return;
    }

    onNext({ documents: docs });
  };

  const ministryDoc = getDoc('GRADE_8_MINISTRY_RESULT') || getDoc('ACADEMIC_TRANSCRIPT');
  const transferDoc = getDoc('TRANSFER_LETTER');
  const birthDoc = getDoc('BIRTH_CERTIFICATE');

  return (
    <form onSubmit={handleSubmit}>
      <Card className="border border-slate-200/80 shadow-md">
        <CardHeader className="border-b border-slate-100 bg-[#FDFBF7]/60 pb-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#D99B26]">
                Step 4 of 5
              </span>
              <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-[#0C3B2E] mt-1">
                Required Academic Document Upload
              </CardTitle>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0C3B2E]/5 border border-[#0C3B2E]/15 text-[#0C3B2E] text-xs font-semibold">
              <Shield className="w-4 h-4 text-[#0C3B2E]" />
              <span>Ministry Verification</span>
            </div>
          </div>
          <CardDescription className="text-slate-500 text-xs sm:text-sm mt-1">
            Upload the student's official Grade 8 Ministry examination result. No passport photograph is required.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Error Banner */}
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-700 text-sm animate-in fade-in duration-200">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold block">Document Requirement Notice</span>
                <span className="text-xs sm:text-sm leading-relaxed">{error}</span>
              </div>
            </div>
          )}

          {/* Privacy & Verification Note */}
          <div className="p-3.5 bg-[#0C3B2E]/5 rounded-xl border border-[#0C3B2E]/15 flex items-center gap-3 text-xs text-[#0C3B2E]">
            <CheckCircle2 className="w-4 h-4 text-[#D99B26] shrink-0" />
            <span>
              Uploaded documents are securely stored in our confidential archive and verified directly by the MAFED Admissions Committee.
            </span>
          </div>

          {/* SECTION 1: MANDATORY GRADE 8 MINISTRY EXAMINATION RESULT (PRIMARY FOCUS) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#0C3B2E] uppercase tracking-wider">
                  1. Grade 8 Ministry Examination Result
                </span>
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-black uppercase tracking-wider">
                  Mandatory Required
                </span>
              </div>
              <span className="text-xs text-slate-400">PDF, JPG, PNG • Max 10 MB</span>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Upload the official regional Ministry of Education Grade 8 certificate, ministry card, or verified mark sheet demonstrating middle school completion.
            </p>

            {/* If Already Uploaded */}
            {ministryDoc ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/70 border-2 border-emerald-500/40 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <FileCheck className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-emerald-950 truncate">
                        {ministryDoc.fileName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-200/60 text-emerald-800 text-[10px] font-bold uppercase">
                        {ministryDoc.fileName.split('.').pop()?.toUpperCase() || 'DOCUMENT'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-emerald-700 mt-1">
                      <span>{formatFileSize(ministryDoc.fileSize)}</span>
                      <span>•</span>
                      <span>Attached on {new Date(ministryDoc.uploadedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <span>•</span>
                      <span className="font-semibold text-emerald-800 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ready for Review
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  {/* Replace Button */}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                    className="border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 text-xs"
                  >
                    Replace
                  </Button>

                  {/* Remove Button */}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemove(ministryDoc.docType)}
                    leftIcon={<Trash2 className="w-3.5 h-3.5 text-red-500" />}
                    className="text-red-600 hover:bg-red-50 text-xs"
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ) : (
              /* Drag and Drop Upload Card */
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, 'GRADE_8_MINISTRY_RESULT')}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-[#D99B26] bg-[#D99B26]/10 scale-[1.01]'
                    : 'border-slate-300 hover:border-[#0C3B2E] bg-slate-50/60 hover:bg-white'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      processFile(e.target.files[0], 'GRADE_8_MINISTRY_RESULT');
                    }
                  }}
                />

                <div className="w-14 h-14 rounded-2xl bg-[#0C3B2E]/5 text-[#0C3B2E] flex items-center justify-center mx-auto mb-3 shadow-xs">
                  <UploadCloud className="w-7 h-7 text-[#0C3B2E]" />
                </div>

                <h4 className="text-base font-bold text-[#0C3B2E]">
                  Click to Browse or Drag &amp; Drop Grade 8 Ministry Result
                </h4>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
                  Upload PDF scan or high-resolution photo of official Grade 8 Ministry card. Accepted: PDF, JPG, PNG up to 10 MB.
                </p>

                <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0C3B2E] text-white text-xs font-semibold shadow-xs hover:bg-[#07241C] transition-colors">
                  <UploadCloud className="w-4 h-4" />
                  <span>Choose Grade 8 Result Document</span>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 2: OPTIONAL ACADEMIC DOCUMENTS (FOR TRANSFERS OR SUPPLEMENTAL PROOF) */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                2. Supplementary Records (Optional)
              </span>
              <span className="text-[11px] text-slate-400">Not required for initial submission</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Optional Slot A: Transfer Letter / Prior Transcript */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0C3B2E]">
                      Transfer Certificate / Prior Transcripts
                    </span>
                    <Badge variant={transferDoc ? 'active' : 'neutral'} size="sm">
                      {transferDoc ? 'Attached' : 'Optional'}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Official transfer clearance or semester report cards (recommended for Grades 10–12 transfer applicants).
                  </p>
                </div>

                {transferDoc ? (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 truncate max-w-[180px]">
                      {transferDoc.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemove('TRANSFER_LETTER')}
                      className="text-red-500 hover:text-red-700 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <label className="border border-dashed border-slate-300 hover:border-[#0C3B2E] rounded-lg p-3 text-center cursor-pointer block bg-slate-50/50 hover:bg-white transition-colors">
                    <input
                      ref={transferInputRef}
                      type="file"
                      className="hidden"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          processFile(e.target.files[0], 'TRANSFER_LETTER');
                        }
                      }}
                    />
                    <span className="text-xs font-semibold text-[#0C3B2E] block">Upload Transfer File (Optional)</span>
                    <span className="text-[10px] text-slate-400 block">PDF or JPG Max 10 MB</span>
                  </label>
                )}
              </div>

              {/* Optional Slot B: Birth Certificate / Kebele ID */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0C3B2E]">
                      Birth Certificate / Kebele Document
                    </span>
                    <Badge variant={birthDoc ? 'active' : 'neutral'} size="sm">
                      {birthDoc ? 'Attached' : 'Optional'}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Proof of legal age or Ethiopian citizenship certificate.
                  </p>
                </div>

                {birthDoc ? (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 truncate max-w-[180px]">
                      {birthDoc.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemove('BIRTH_CERTIFICATE')}
                      className="text-red-500 hover:text-red-700 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <label className="border border-dashed border-slate-300 hover:border-[#0C3B2E] rounded-lg p-3 text-center cursor-pointer block bg-slate-50/50 hover:bg-white transition-colors">
                    <input
                      ref={birthInputRef}
                      type="file"
                      className="hidden"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          processFile(e.target.files[0], 'BIRTH_CERTIFICATE');
                        }
                      }}
                    />
                    <span className="text-xs font-semibold text-[#0C3B2E] block">Upload Certificate (Optional)</span>
                    <span className="text-[10px] text-slate-400 block">PDF or JPG Max 10 MB</span>
                  </label>
                )}
              </div>
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between p-6 bg-slate-50/60 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onBack}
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
            className="px-7 py-3 bg-[#0C3B2E] hover:bg-[#07241C] text-white shadow-sm font-semibold rounded-xl"
          >
            Continue to Step 5: Review &amp; Submit
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
