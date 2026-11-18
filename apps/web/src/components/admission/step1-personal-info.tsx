'use client';

import React, { useState } from 'react';
import { User, Phone, Mail, FileText, MapPin, ArrowRight } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Input, Select } from '../ui/input';
import { Button } from '../ui/button';

export interface Step1Data {
  guardianFullName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianNationalId: string;
  studentFullName: string;
  studentFullNameAmharic?: string;
  gender: string;
  dateOfBirth: string;
  birthCertificateNumber: string;
  residentialAddress: string;
}

export interface Step1PersonalInfoProps {
  initialData?: Partial<Step1Data>;
  onNext: (data: Step1Data) => void;
}

export const Step1PersonalInfo: React.FC<Step1PersonalInfoProps> = ({
  initialData,
  onNext,
}) => {
  const [formData, setFormData] = useState<Step1Data>({
    guardianFullName: initialData?.guardianFullName || '',
    guardianRelationship: initialData?.guardianRelationship || 'FATHER',
    guardianPhone: initialData?.guardianPhone || '',
    guardianEmail: initialData?.guardianEmail || '',
    guardianNationalId: initialData?.guardianNationalId || '',
    studentFullName: initialData?.studentFullName || '',
    studentFullNameAmharic: initialData?.studentFullNameAmharic || '',
    gender: initialData?.gender || 'MALE',
    dateOfBirth: initialData?.dateOfBirth || '',
    birthCertificateNumber: initialData?.birthCertificateNumber || '',
    residentialAddress: initialData?.residentialAddress || '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.guardianFullName.trim()) {
      errs.guardianFullName = 'Guardian full legal name is required.';
    }
    if (!formData.guardianPhone.trim()) {
      errs.guardianPhone = 'Guardian phone number is required.';
    } else if (!/^(?:\+251|0)9\d{8}$/.test(formData.guardianPhone.replace(/\s+/g, ''))) {
      errs.guardianPhone = 'Must be a valid Ethiopian phone number (e.g. +251 911 234567 or 0911234567).';
    }
    if (!formData.guardianEmail.trim()) {
      errs.guardianEmail = 'Guardian email is required for status updates.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.guardianEmail)) {
      errs.guardianEmail = 'Must be a valid email address.';
    }
    if (!formData.guardianNationalId.trim()) {
      errs.guardianNationalId = 'National ID / Kebele ID is required (ACT-06, BR-002).';
    }
    if (!formData.studentFullName.trim()) {
      errs.studentFullName = 'Student candidate full name is required.';
    }
    if (!formData.dateOfBirth) {
      errs.dateOfBirth = 'Date of birth is required.';
    }
    if (!formData.birthCertificateNumber.trim()) {
      errs.birthCertificateNumber = 'Birth certificate or national ID number is required.';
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
    <form onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle>Step 1: Guardian & Candidate Identification</CardTitle>
          <CardDescription>
            Provide verifiable parent/guardian contact details and candidate legal records (WF-01).
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-8">
          {/* Section A: Parent / Guardian Details */}
          <div className="space-y-4">
            <div className="border-b border-stitch-border pb-2">
              <h4 className="text-sm font-bold text-stitch-primary uppercase tracking-wider font-heading">
                A. Primary Guardian Information (ACT-06)
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Guardian Full Legal Name"
                placeholder="Abebe Kebede Tesfaye"
                required
                value={formData.guardianFullName}
                onChange={(e) => setFormData({ ...formData, guardianFullName: e.target.value })}
                errorMessage={errors.guardianFullName}
                leftIcon={<User className="w-4 h-4" />}
              />

              <Select
                label="Relationship to Candidate"
                required
                value={formData.guardianRelationship}
                onChange={(e) => setFormData({ ...formData, guardianRelationship: e.target.value })}
                options={[
                  { value: 'FATHER', label: 'Father' },
                  { value: 'MOTHER', label: 'Mother' },
                  { value: 'LEGAL_GUARDIAN', label: 'Court-Appointed Legal Guardian' },
                  { value: 'OTHER', label: 'Other Family Relative' },
                ]}
              />

              <Input
                label="Phone Number (SMS / Telegram)"
                placeholder="+251 911 234567"
                required
                value={formData.guardianPhone}
                onChange={(e) => setFormData({ ...formData, guardianPhone: e.target.value })}
                errorMessage={errors.guardianPhone}
                leftIcon={<Phone className="w-4 h-4" />}
                helperText="Used for Telebirr / CBE payment verification alerts (INT-04)."
              />

              <Input
                label="Email Address"
                placeholder="guardian@example.com"
                type="email"
                required
                value={formData.guardianEmail}
                onChange={(e) => setFormData({ ...formData, guardianEmail: e.target.value })}
                errorMessage={errors.guardianEmail}
                leftIcon={<Mail className="w-4 h-4" />}
                helperText="Official notices and receipt verification tokens are sent here."
              />

              <div className="sm:col-span-2">
                <Input
                  label="National ID / Kebele ID Number"
                  placeholder="ETH-AA-BOL-123456"
                  required
                  value={formData.guardianNationalId}
                  onChange={(e) => setFormData({ ...formData, guardianNationalId: e.target.value })}
                  errorMessage={errors.guardianNationalId}
                  leftIcon={<FileText className="w-4 h-4" />}
                  helperText="Enforces authentic parent linking and emergency dual-authorization (BR-002)."
                />
              </div>
            </div>
          </div>

          {/* Section B: Student Candidate Details */}
          <div className="space-y-4">
            <div className="border-b border-stitch-border pb-2">
              <h4 className="text-sm font-bold text-stitch-primary uppercase tracking-wider font-heading">
                B. Student Candidate Information (ACT-13)
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Student Full Name (English)"
                placeholder="Almaz Abebe Kebede"
                required
                value={formData.studentFullName}
                onChange={(e) => setFormData({ ...formData, studentFullName: e.target.value })}
                errorMessage={errors.studentFullName}
                leftIcon={<User className="w-4 h-4" />}
              />

              <Input
                label="Student Full Name in Amharic (ስም)"
                placeholder="አልማዝ አበበ ከበደ"
                value={formData.studentFullNameAmharic}
                onChange={(e) => setFormData({ ...formData, studentFullNameAmharic: e.target.value })}
                leftIcon={<User className="w-4 h-4" />}
                helperText="Required for official bilingual Ethiopian grade cards (UP-7)."
              />

              <Select
                label="Gender"
                required
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                options={[
                  { value: 'FEMALE', label: 'Female' },
                  { value: 'MALE', label: 'Male' },
                ]}
              />

              <Input
                label="Date of Birth"
                type="date"
                required
                value={formData.dateOfBirth}
                onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                errorMessage={errors.dateOfBirth}
                helperText="Applicant must meet grade age range guidelines."
              />

              <Input
                label="Birth Certificate / National ID #"
                placeholder="BC-2010-987654"
                required
                value={formData.birthCertificateNumber}
                onChange={(e) => setFormData({ ...formData, birthCertificateNumber: e.target.value })}
                errorMessage={errors.birthCertificateNumber}
                leftIcon={<FileText className="w-4 h-4" />}
              />

              <Input
                label="Residential Address (Addis Ababa)"
                placeholder="Bole Sub-City, Woreda 03, House 452"
                value={formData.residentialAddress}
                onChange={(e) => setFormData({ ...formData, residentialAddress: e.target.value })}
                leftIcon={<MapPin className="w-4 h-4" />}
              />
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex justify-end">
          <Button
            type="submit"
            variant="gold"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
          >
            Continue to Step 2: Stream Selection
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
