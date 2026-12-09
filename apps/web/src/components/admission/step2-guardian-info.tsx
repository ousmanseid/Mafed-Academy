'use client';

import React, { useRef, useState } from 'react';
import {
  Users,
  User,
  Mail,
  MapPin,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  FileText,
  UploadCloud,
  Trash2,
  Loader2,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Input, Select } from '../ui/input';
import { Button } from '../ui/button';
import { PhoneInput } from '../ui/phone-input';
import {
  ETHIOPIAN_PHONE_FORMAT_MESSAGE,
  isValidEmailFormat,
  isValidEthiopianPhone,
} from '@mafed/shared';

/** The guardian's ID picture / scan, uploaded to private document storage. */
export interface GuardianIdDocument {
  documentFileId?: string;
  /** Kept only when the storage upload failed, so the file can still be sent with the application. */
  fileDataUrl?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
}

const ID_MAX_BYTES = 10 * 1024 * 1024;
const ID_ALLOWED = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];

export interface Step2GuardianData {
  guardianFullName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  /** Legacy typed ID number: no longer collected (the ID document upload replaces it). */
  guardianNationalId?: string;
  /** Required: picture or scan of the guardian's ID. */
  guardianIdDocument?: GuardianIdDocument | null;
  residentialAddress: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
}

export interface Step2GuardianInfoProps {
  initialData?: Partial<Step2GuardianData>;
  onNext: (data: Step2GuardianData) => void;
  /** Receives what the guardian has typed so far, so going back never loses it. */
  onBack: (data?: Step2GuardianData) => void;
  /** The student's email from Step 1: the guardian's must differ. */
  studentEmail?: string;
}

export const Step2GuardianInfo: React.FC<Step2GuardianInfoProps> = ({
  initialData,
  onNext,
  onBack,
  studentEmail,
}) => {
  const [formData, setFormData] = useState<Step2GuardianData>({
    guardianFullName: initialData?.guardianFullName || '',
    guardianRelationship: initialData?.guardianRelationship || 'FATHER',
    guardianPhone: initialData?.guardianPhone || '',
    guardianEmail: initialData?.guardianEmail || '',
    guardianIdDocument: initialData?.guardianIdDocument || null,
    residentialAddress: initialData?.residentialAddress || '',
    emergencyContactName: initialData?.emergencyContactName || '',
    emergencyContactPhone: initialData?.emergencyContactPhone || '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploadingId, setUploadingId] = useState(false);
  const idInputRef = useRef<HTMLInputElement | null>(null);

  const handleIdFile = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ID_ALLOWED.includes(file.type) && !['jpg', 'jpeg', 'png', 'pdf'].includes(ext)) {
      setErrors((prev) => ({ ...prev, guardianIdDocument: 'Upload a photo (JPG, PNG) or a PDF scan of the ID.' }));
      return;
    }
    if (file.size > ID_MAX_BYTES) {
      setErrors((prev) => ({ ...prev, guardianIdDocument: 'The ID file must be 10 MB or smaller.' }));
      return;
    }
    setUploadingId(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const fileDataUrl = typeof reader.result === 'string' ? reader.result : '';
      let documentFileId: string | undefined;
      try {
        const res = await fetch('/api/v1/files/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileDataUrl, mimeType: file.type || 'application/pdf', originalName: file.name }),
        });
        if (res.ok) {
          const json = await res.json();
          documentFileId = json.id || json.data?.id;
        }
      } catch {
        // Sent inline with the application instead (stored by the server in the same private storage).
      }
      setFormData((prev) => ({
        ...prev,
        guardianIdDocument: {
          documentFileId,
          fileDataUrl: documentFileId ? undefined : fileDataUrl,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
          uploadedAt: new Date().toISOString(),
        },
      }));
      setErrors((prev) => {
        const { guardianIdDocument: _removed, ...rest } = prev;
        return rest;
      });
      setUploadingId(false);
    };
    reader.onerror = () => {
      setErrors((prev) => ({ ...prev, guardianIdDocument: 'The file could not be read. Please try again.' }));
      setUploadingId(false);
    };
    reader.readAsDataURL(file);
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};

    if (!formData.guardianFullName.trim()) {
      errs.guardianFullName = 'Parent or legal guardian full legal name is required.';
    } else if (formData.guardianFullName.trim().split(/\s+/).length < 2) {
      errs.guardianFullName = 'Please provide full name including father/family name.';
    }

    if (!formData.guardianRelationship) {
      errs.guardianRelationship = 'Please select relationship to the student.';
    }

    if (!formData.guardianPhone) {
      errs.guardianPhone = 'Guardian phone number is required.';
    } else if (!isValidEthiopianPhone(formData.guardianPhone)) {
      errs.guardianPhone = ETHIOPIAN_PHONE_FORMAT_MESSAGE;
    }

    if (!formData.guardianEmail.trim()) {
      errs.guardianEmail = 'Guardian email is required: the guardian receives their own account invitation.';
    } else if (!isValidEmailFormat(formData.guardianEmail)) {
      errs.guardianEmail = 'Enter a valid email address (e.g. name@example.com).';
    } else if (
      studentEmail &&
      formData.guardianEmail.trim().toLowerCase() === studentEmail.trim().toLowerCase()
    ) {
      errs.guardianEmail = "Use the guardian's own email: it must differ from the student's email.";
    }

    if (!formData.guardianIdDocument) {
      errs.guardianIdDocument = 'Upload a picture or scan of the guardian ID (Kebele ID, National ID or passport).';
    }

    if (formData.emergencyContactPhone && !isValidEthiopianPhone(formData.emergencyContactPhone)) {
      errs.emergencyContactPhone = ETHIOPIAN_PHONE_FORMAT_MESSAGE;
    }

    if (!formData.residentialAddress.trim()) {
      errs.residentialAddress = 'Residential address (City, Subcity, Woreda) is required.';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      onNext(formData);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Card className="border border-slate-200/80 shadow-md">
        <CardHeader className="border-b border-slate-100 bg-[#FAF9F6]/60 pb-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B07D4F]">
                Step 2 of 5
              </span>
              <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-[#0B1843] mt-1">
                Parent / Guardian Identification &amp; Contact
              </CardTitle>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B1843]/5 border border-[#0B1843]/15 text-[#0B1843] text-xs font-semibold">
              <Users className="w-4 h-4 text-[#0B1843]" />
              <span>Primary Contact</span>
            </div>
          </div>
          <CardDescription className="text-slate-500 text-xs sm:text-sm mt-1">
            Official communications, application notices, and payment receipts will be sent to the contact details provided here.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Guardian Full Name & Relationship */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Input
              label="Parent / Guardian Full Legal Name"
              placeholder="e.g. Dawit Mengistu Tesfaye"
              required
              value={formData.guardianFullName}
              onChange={(e) => setFormData({ ...formData, guardianFullName: e.target.value })}
              errorMessage={errors.guardianFullName}
              leftIcon={<User className="w-4 h-4 text-slate-400" />}
              helperText="Enter legal name matching national or kebele identification."
            />

            <Select
              label="Relationship to Student"
              required
              value={formData.guardianRelationship}
              onChange={(e) => setFormData({ ...formData, guardianRelationship: e.target.value })}
              options={[
                { value: 'FATHER', label: 'Father' },
                { value: 'MOTHER', label: 'Mother' },
                { value: 'LEGAL_GUARDIAN', label: 'Court-Appointed Legal Guardian' },
                { value: 'OTHER', label: 'Other Family Relative' },
              ]}
              helperText="Primary adult authorized to register the student."
            />
          </div>

          {/* Contact: Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <PhoneInput
              label="Guardian Phone Number"
              required
              value={formData.guardianPhone}
              onChange={(value) => setFormData({ ...formData, guardianPhone: value })}
              errorMessage={errors.guardianPhone}
              helperText="Used for official SMS updates, admission calls, and payment alerts."
            />

            <Input
              label="Official Contact Email Address"
              type="email"
              placeholder="guardian@example.com"
              required
              value={formData.guardianEmail}
              onChange={(e) => setFormData({ ...formData, guardianEmail: e.target.value })}
              errorMessage={errors.guardianEmail}
              leftIcon={<Mail className="w-4 h-4 text-slate-400" />}
              helperText="The guardian's own email: their parent portal invitation is sent here."
            />
          </div>

          {/* Legal Identification & Residential Address */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <div className="w-full space-y-1.5">
              <span className="block text-sm font-semibold text-stitch-slate-dark tracking-wide">
                Guardian ID Document<span className="text-red-500 ml-1">*</span>
              </span>
              <input
                ref={idInputRef}
                type="file"
                className="hidden"
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleIdFile(f);
                  e.target.value = '';
                }}
              />
              {formData.guardianIdDocument ? (
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-emerald-300 bg-emerald-50/60">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {formData.guardianIdDocument.fileName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => idInputRef.current?.click()}
                      className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, guardianIdDocument: null })}
                      className="p-1 text-red-500 hover:text-red-700 cursor-pointer"
                      title="Remove ID document"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingId}
                  onClick={() => idInputRef.current?.click()}
                  className={`w-full flex items-center gap-2 p-3 rounded-lg border-2 border-dashed text-left text-xs font-semibold cursor-pointer transition-colors ${
                    errors.guardianIdDocument
                      ? 'border-red-400 bg-red-50/30 text-red-700'
                      : 'border-slate-300 hover:border-[#0B1843] text-[#0B1843]'
                  }`}
                >
                  {uploadingId ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UploadCloud className="w-4 h-4" />
                  )}
                  {uploadingId ? 'Uploading…' : 'Upload a photo or scan of the guardian ID (JPG, PNG or PDF, up to 10 MB)'}
                </button>
              )}
              {errors.guardianIdDocument ? (
                <p className="text-xs text-red-600 font-medium">{errors.guardianIdDocument}</p>
              ) : (
                <p className="text-xs text-stitch-slate-muted">
                  Kebele ID, National ID (Fayda) or passport. Stored securely and reviewed by the Registrar.
                </p>
              )}
            </div>

            <Input
              label="Residential Address (City, Subcity, Woreda)"
              placeholder="e.g. Bole Subcity, Woreda 03, House #142, Addis Ababa"
              required
              value={formData.residentialAddress}
              onChange={(e) => setFormData({ ...formData, residentialAddress: e.target.value })}
              errorMessage={errors.residentialAddress}
              leftIcon={<MapPin className="w-4 h-4 text-slate-400" />}
              helperText="Current physical residential residence."
            />
          </div>

          {/* Optional Emergency Secondary Contact */}
          <div className="pt-2 border-t border-slate-100">
            <span className="text-xs font-bold text-slate-700 block mb-3 uppercase tracking-wider">
              Secondary Emergency Contact (Optional)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <Input
                label="Emergency Contact Name"
                placeholder="e.g. Almaz Tadesse"
                value={formData.emergencyContactName || ''}
                onChange={(e) => setFormData({ ...formData, emergencyContactName: e.target.value })}
                leftIcon={<User className="w-4 h-4 text-slate-400" />}
                helperText="Alternative relative or adult to contact if primary is unreachable."
              />

              <PhoneInput
                label="Emergency Contact Phone"
                value={formData.emergencyContactPhone || ''}
                onChange={(value) => setFormData({ ...formData, emergencyContactPhone: value })}
                errorMessage={errors.emergencyContactPhone}
                helperText="Alternative emergency contact number."
              />
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between p-6 bg-slate-50/60 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => onBack(formData)}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
            className="px-5 py-2.5 rounded-xl border-slate-300 text-slate-700 hover:bg-white"
          >
            Back to Step 1: Student Info
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
            className="px-7 py-3 bg-[#0B1843] hover:bg-[#07102E] text-white shadow-sm font-semibold rounded-xl"
          >
            Continue to Step 3: Academic History
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
