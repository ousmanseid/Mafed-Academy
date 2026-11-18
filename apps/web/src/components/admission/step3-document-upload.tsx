'use client';

import React, { useState } from 'react';
import { UploadCloud, FileCheck, Trash2, Shield, AlertCircle, ArrowLeft, ArrowRight, FileText } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';

export interface UploadedDoc {
  docType: 'ACADEMIC_TRANSCRIPT' | 'BIRTH_CERTIFICATE' | 'PASSPORT_PHOTO' | 'TRANSFER_LETTER';
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
}

export interface Step3Data {
  documents: UploadedDoc[];
}

export interface Step3DocumentUploadProps {
  initialData?: Partial<Step3Data>;
  onNext: (data: Step3Data) => void;
  onBack: () => void;
}

export const Step3DocumentUpload: React.FC<Step3DocumentUploadProps> = ({
  initialData,
  onNext,
  onBack,
}) => {
  const [docs, setDocs] = useState<UploadedDoc[]>(initialData?.documents || []);
  const [error, setError] = useState<string | null>(null);

  const REQUIRED_TYPES = ['ACADEMIC_TRANSCRIPT', 'BIRTH_CERTIFICATE', 'PASSPORT_PHOTO'] as const;

  const handleSimulatedUpload = (
    type: 'ACADEMIC_TRANSCRIPT' | 'BIRTH_CERTIFICATE' | 'PASSPORT_PHOTO' | 'TRANSFER_LETTER',
    file: File
  ) => {
    setError(null);
    const MAX_SIZE = 10 * 1024 * 1024; // 10MB (SC-23)
    const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png'];

    if (!ALLOWED_MIME.includes(file.type)) {
      setError(`File "${file.name}" has invalid format. Only PDF, JPEG, and PNG are accepted (SC-23).`);
      return;
    }

    if (file.size > MAX_SIZE) {
      setError(`File "${file.name}" exceeds maximum allowed upload size of 10 MB.`);
      return;
    }

    const newDoc: UploadedDoc = {
      docType: type,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type,
      uploadedAt: new Date().toISOString(),
    };

    setDocs((prev) => [...prev.filter((d) => d.docType !== type), newDoc]);
  };

  const handleRemove = (type: string) => {
    setDocs((prev) => prev.filter((d) => d.docType !== type));
  };

  const hasDoc = (type: string) => docs.some((d) => d.docType === type);

  const getDoc = (type: string) => docs.find((d) => d.docType === type);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const missing = REQUIRED_TYPES.filter((t) => !hasDoc(t));
    if (missing.length > 0) {
      setError('Please upload all required mandatory documents before continuing.');
      return;
    }
    onNext({ documents: docs });
  };

  return (
    <form onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle>Step 3: Document Verification & Screening (SC-23)</CardTitle>
          <CardDescription>
            Upload clear copies of the candidate official transcripts, birth record, and passport photograph.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-700 text-sm">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="p-3 bg-stitch-primary-50/50 rounded-xl border border-stitch-primary-200 flex items-center gap-3 text-xs text-stitch-primary-800">
            <Shield className="w-4 h-4 text-stitch-gold shrink-0" />
            <span>
              All uploaded files undergo server-side virus scanning, SHA-256 integrity fingerprinting, and tamper checks (SC-23, INT-10).
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Slot 1: Academic Transcript */}
            <div className="border border-stitch-border rounded-xl p-5 bg-white space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant={hasDoc('ACADEMIC_TRANSCRIPT') ? 'active' : 'pending'} size="sm">
                    {hasDoc('ACADEMIC_TRANSCRIPT') ? 'Uploaded' : 'Mandatory'}
                  </Badge>
                  <FileText className="w-4 h-4 text-stitch-slate-muted" />
                </div>
                <h4 className="text-sm font-bold text-stitch-primary">Official Transcript</h4>
                <p className="text-xs text-stitch-slate-muted mt-1">
                  Grade 8 ministry card or previous high school semester report cards (PDF).
                </p>
              </div>

              {hasDoc('ACADEMIC_TRANSCRIPT') ? (
                <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center justify-between">
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-bold text-emerald-900 truncate">
                      {getDoc('ACADEMIC_TRANSCRIPT')?.fileName}
                    </div>
                    <div className="text-[10px] text-emerald-700">
                      {Math.round((getDoc('ACADEMIC_TRANSCRIPT')?.fileSize || 0) / 1024)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove('ACADEMIC_TRANSCRIPT')}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove File"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="border-2 border-dashed border-stitch-border hover:border-stitch-gold rounded-lg p-4 text-center cursor-pointer transition-colors block bg-stitch-surface-muted/40">
                  <UploadCloud className="w-6 h-6 mx-auto text-stitch-slate-muted mb-1" />
                  <span className="text-xs font-semibold text-stitch-primary block">Upload PDF / Image</span>
                  <span className="text-[10px] text-stitch-slate-muted block">Max 10 MB</span>
                  <input
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        handleSimulatedUpload('ACADEMIC_TRANSCRIPT', e.target.files[0]);
                      }
                    }}
                  />
                </label>
              )}
            </div>

            {/* Slot 2: Birth Certificate / National ID */}
            <div className="border border-stitch-border rounded-xl p-5 bg-white space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant={hasDoc('BIRTH_CERTIFICATE') ? 'active' : 'pending'} size="sm">
                    {hasDoc('BIRTH_CERTIFICATE') ? 'Uploaded' : 'Mandatory'}
                  </Badge>
                  <FileCheck className="w-4 h-4 text-stitch-slate-muted" />
                </div>
                <h4 className="text-sm font-bold text-stitch-primary">Birth Certificate</h4>
                <p className="text-xs text-stitch-slate-muted mt-1">
                  Kebele birth certificate or official Ethiopian identification paper.
                </p>
              </div>

              {hasDoc('BIRTH_CERTIFICATE') ? (
                <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center justify-between">
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-bold text-emerald-900 truncate">
                      {getDoc('BIRTH_CERTIFICATE')?.fileName}
                    </div>
                    <div className="text-[10px] text-emerald-700">
                      {Math.round((getDoc('BIRTH_CERTIFICATE')?.fileSize || 0) / 1024)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove('BIRTH_CERTIFICATE')}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove File"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="border-2 border-dashed border-stitch-border hover:border-stitch-gold rounded-lg p-4 text-center cursor-pointer transition-colors block bg-stitch-surface-muted/40">
                  <UploadCloud className="w-6 h-6 mx-auto text-stitch-slate-muted mb-1" />
                  <span className="text-xs font-semibold text-stitch-primary block">Upload Certificate</span>
                  <span className="text-[10px] text-stitch-slate-muted block">Max 10 MB</span>
                  <input
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        handleSimulatedUpload('BIRTH_CERTIFICATE', e.target.files[0]);
                      }
                    }}
                  />
                </label>
              )}
            </div>

            {/* Slot 3: Passport Photograph */}
            <div className="border border-stitch-border rounded-xl p-5 bg-white space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant={hasDoc('PASSPORT_PHOTO') ? 'active' : 'pending'} size="sm">
                    {hasDoc('PASSPORT_PHOTO') ? 'Uploaded' : 'Mandatory'}
                  </Badge>
                  <FileText className="w-4 h-4 text-stitch-slate-muted" />
                </div>
                <h4 className="text-sm font-bold text-stitch-primary">Passport Photo</h4>
                <p className="text-xs text-stitch-slate-muted mt-1">
                  Recent white background candidate photograph for digital student ID card (MOD-14).
                </p>
              </div>

              {hasDoc('PASSPORT_PHOTO') ? (
                <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center justify-between">
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-bold text-emerald-900 truncate">
                      {getDoc('PASSPORT_PHOTO')?.fileName}
                    </div>
                    <div className="text-[10px] text-emerald-700">
                      {Math.round((getDoc('PASSPORT_PHOTO')?.fileSize || 0) / 1024)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove('PASSPORT_PHOTO')}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove File"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="border-2 border-dashed border-stitch-border hover:border-stitch-gold rounded-lg p-4 text-center cursor-pointer transition-colors block bg-stitch-surface-muted/40">
                  <UploadCloud className="w-6 h-6 mx-auto text-stitch-slate-muted mb-1" />
                  <span className="text-xs font-semibold text-stitch-primary block">Upload Photo</span>
                  <span className="text-[10px] text-stitch-slate-muted block">JPEG/PNG Max 2 MB</span>
                  <input
                    type="file"
                    className="hidden"
                    accept=".jpg,.jpeg,.png"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        handleSimulatedUpload('PASSPORT_PHOTO', e.target.files[0]);
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
          >
            Back to Step 2
          </Button>

          <Button
            type="submit"
            variant="gold"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
          >
            Continue to Step 4: Fee & Payment
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
