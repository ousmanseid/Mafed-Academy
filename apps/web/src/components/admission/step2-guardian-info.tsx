'use client';

import React, { useState } from 'react';
import {
  Users,
  User,
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  FileText,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Input, Select } from '../ui/input';
import { Button } from '../ui/button';

export interface Step2GuardianData {
  guardianFullName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianNationalId: string;
  residentialAddress: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
}

export interface Step2GuardianInfoProps {
  initialData?: Partial<Step2GuardianData>;
  onNext: (data: Step2GuardianData) => void;
  onBack: () => void;
}

export const Step2GuardianInfo: React.FC<Step2GuardianInfoProps> = ({
  initialData,
  onNext,
  onBack,
}) => {
  const [formData, setFormData] = useState<Step2GuardianData>({
    guardianFullName: initialData?.guardianFullName || '',
    guardianRelationship: initialData?.guardianRelationship || 'FATHER',
    guardianPhone: initialData?.guardianPhone || '',
    guardianEmail: initialData?.guardianEmail || '',
    guardianNationalId: initialData?.guardianNationalId || '',
    residentialAddress: initialData?.residentialAddress || '',
    emergencyContactName: initialData?.emergencyContactName || '',
    emergencyContactPhone: initialData?.emergencyContactPhone || '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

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

    if (!formData.guardianPhone.trim()) {
      errs.guardianPhone = 'Primary guardian phone number is required.';
    } else {
      const cleaned = formData.guardianPhone.replace(/\s+/g, '');
      if (!/^(?:\+251|0)9\d{8}$/.test(cleaned)) {
        errs.guardianPhone = 'Must be a valid Ethiopian phone number (e.g. +251 911 234567 or 0911234567).';
      }
    }

    if (!formData.guardianEmail.trim()) {
      errs.guardianEmail = 'Guardian email is required to receive status updates and receipt tokens.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.guardianEmail.trim())) {
      errs.guardianEmail = 'Must be a valid email address.';
    }

    if (!formData.guardianNationalId.trim()) {
      errs.guardianNationalId = 'National ID (FIDA) or Kebele ID number is required.';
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
        <CardHeader className="border-b border-slate-100 bg-[#FDFBF7]/60 pb-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#D99B26]">
                Step 2 of 5
              </span>
              <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-[#0C3B2E] mt-1">
                Parent / Guardian Identification &amp; Contact
              </CardTitle>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0C3B2E]/5 border border-[#0C3B2E]/15 text-[#0C3B2E] text-xs font-semibold">
              <Users className="w-4 h-4 text-[#0C3B2E]" />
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
                { value: 'FATHER', label: 'Father / አባት' },
                { value: 'MOTHER', label: 'Mother / እናት' },
                { value: 'LEGAL_GUARDIAN', label: 'Court-Appointed Legal Guardian / ሞግዚት' },
                { value: 'OTHER', label: 'Other Family Relative / ሌላ አሳዳጊ' },
              ]}
              helperText="Primary adult authorized to register the student."
            />
          </div>

          {/* Contact: Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Input
              label="Primary Phone Number (SMS & Telebirr)"
              placeholder="+251 911 234567 or 0911234567"
              required
              value={formData.guardianPhone}
              onChange={(e) => setFormData({ ...formData, guardianPhone: e.target.value })}
              errorMessage={errors.guardianPhone}
              leftIcon={<Phone className="w-4 h-4 text-slate-400" />}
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
              helperText="Application confirmation receipt and tracking code are sent here."
            />
          </div>

          {/* Legal Identification & Residential Address */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <Input
              label="National ID (FIDA) / Kebele ID Number"
              placeholder="e.g. ETH-AA-BOL-123456"
              required
              value={formData.guardianNationalId}
              onChange={(e) => setFormData({ ...formData, guardianNationalId: e.target.value })}
              errorMessage={errors.guardianNationalId}
              leftIcon={<FileText className="w-4 h-4 text-slate-400" />}
              helperText="Required by Ministry of Education compliance standards."
            />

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

              <Input
                label="Emergency Contact Phone"
                placeholder="0911987654"
                value={formData.emergencyContactPhone || ''}
                onChange={(e) => setFormData({ ...formData, emergencyContactPhone: e.target.value })}
                leftIcon={<Phone className="w-4 h-4 text-slate-400" />}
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
            onClick={onBack}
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
            className="px-7 py-3 bg-[#0C3B2E] hover:bg-[#07241C] text-white shadow-sm font-semibold rounded-xl"
          >
            Continue to Step 3: Academic History
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
