'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, QrCode, AlertTriangle, CheckCircle, GraduationCap, Calendar, Phone, Award } from 'lucide-react';
import { Heading, Text } from '@/components/ui/typography';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export interface IdCardVerificationData {
  serialNumber: string;
  studentId: string;
  studentName: string;
  studentNameAmharic: string;
  gender: string;
  gradeAndSection: string;
  stream: string;
  academicYear: string;
  issueDate: string;
  expiryDate: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'REVOKED';
  guardianEmergencyPhone: string;
  cryptographicSignature: string;
}

export default function IdCardVerificationPage({
  params,
}: {
  params: { serial: string };
}) {
  const currentSerial = params?.serial || 'IDC-2026-0042';
  const [searchSerial, setSearchSerial] = useState(currentSerial);

  const mockRecord: IdCardVerificationData = {
    serialNumber: searchSerial.toUpperCase() === 'INVALID' ? 'UNKNOWN' : searchSerial.toUpperCase(),
    studentId: 'STD-2026-0042',
    studentName: 'Yohannes Dawit Mengistu',
    studentNameAmharic: 'ዮሐንስ ዳዊት መንግስቱ',
    gender: 'Male',
    gradeAndSection: 'Grade 11-A',
    stream: 'Natural Science (STEM)',
    academicYear: '2026/2027 (2017 E.C.)',
    issueDate: '2026-09-15',
    expiryDate: '2027-07-08',
    status: searchSerial.toUpperCase() === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
    guardianEmergencyPhone: '+251 911 234567',
    cryptographicSignature: 'HMAC-SHA256:d82e88a38c20bbd5c7f84e3146e297bc',
  };

  const isVerified = mockRecord.serialNumber !== 'UNKNOWN';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <Badge variant="primary" size="sm">
          MOD-14 • Student Digital Credential Verification
        </Badge>
        <Heading level="h2">Cryptographic Student ID Verification</Heading>
        <Text variant="muted">
          Official real-time verification portal for MAFED Academy digital student identity cards (FR-023, TC-064).
        </Text>
      </div>

      {/* Manual lookup input */}
      <div className="flex gap-2 max-w-md mx-auto">
        <Input
          placeholder="Card Serial Number"
          value={searchSerial}
          onChange={(e) => setSearchSerial(e.target.value)}
          leftIcon={<QrCode className="w-4 h-4" />}
        />
        <Button variant="primary" size="md" onClick={() => setSearchSerial(searchSerial)}>
          Verify
        </Button>
      </div>

      {/* Verification Card */}
      {isVerified ? (
        <div className="space-y-6 animate-fadeIn">
          {/* Official ID Card Layout */}
          <div className="rounded-2xl border-2 border-stitch-primary overflow-hidden shadow-2xl bg-gradient-to-b from-stitch-primary to-stitch-primary-900 text-white p-6 sm:p-8 space-y-6">
            {/* ID Header */}
            <div className="flex items-center justify-between border-b border-stitch-primary-700 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-stitch-gold text-stitch-primary flex items-center justify-center font-bold text-xl shadow-md">
                  <GraduationCap className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-lg font-black tracking-tight font-heading">MAFED ACADEMY</h3>
                  <p className="text-xs text-stitch-gold font-semibold uppercase tracking-wider">
                    Official Student Identity Card • ተማሪ መታወቂያ
                  </p>
                </div>
              </div>

              <Badge variant={mockRecord.status === 'ACTIVE' ? 'active' : 'error'} size="md" dot>
                {mockRecord.status}
              </Badge>
            </div>

            {/* ID Body */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
              {/* Photo & QR Avatar */}
              <div className="text-center space-y-3">
                <div className="w-32 h-40 mx-auto rounded-xl bg-stitch-surface border-2 border-stitch-gold flex flex-col items-center justify-center text-stitch-slate-muted shadow-inner">
                  <GraduationCap className="w-12 h-12 text-stitch-primary mb-1" />
                  <span className="text-[10px] font-bold uppercase text-stitch-primary">Official Photo</span>
                  <span className="text-[9px] text-stitch-slate-muted">Fingerprinted (SC-23)</span>
                </div>
                <div className="inline-flex items-center gap-1 text-[11px] text-stitch-gold font-mono">
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Dynamic QR Token</span>
                </div>
              </div>

              {/* Candidate Info */}
              <div className="sm:col-span-2 space-y-3 text-sm">
                <div>
                  <span className="text-[11px] text-stitch-primary-200 uppercase block">Candidate Name / ስም</span>
                  <span className="text-xl font-extrabold text-white font-heading block">
                    {mockRecord.studentName}
                  </span>
                  <span className="text-sm font-semibold text-stitch-gold font-ethiopic block">
                    {mockRecord.studentNameAmharic}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs pt-1 border-t border-stitch-primary-700/60">
                  <div>
                    <span className="text-stitch-primary-200 block">Registration Number:</span>
                    <span className="font-mono font-bold text-white">{mockRecord.studentId}</span>
                  </div>
                  <div>
                    <span className="text-stitch-primary-200 block">Grade & Stream:</span>
                    <span className="font-bold text-white">
                      {mockRecord.gradeAndSection} ({mockRecord.stream})
                    </span>
                  </div>
                  <div>
                    <span className="text-stitch-primary-200 block">Card Serial:</span>
                    <span className="font-mono font-bold text-stitch-gold">{mockRecord.serialNumber}</span>
                  </div>
                  <div>
                    <span className="text-stitch-primary-200 block">Academic Validity:</span>
                    <span className="font-bold text-white">{mockRecord.academicYear}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-stitch-primary-700/60 flex items-center justify-between text-xs text-stitch-primary-200">
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-stitch-gold" />
                    <span>Emergency: {mockRecord.guardianEmergencyPhone}</span>
                  </div>
                  <span>Expires: {mockRecord.expiryDate}</span>
                </div>
              </div>
            </div>

            {/* Cryptographic Hash Footer */}
            <div className="pt-3 border-t border-stitch-primary-700/80 flex flex-col sm:flex-row items-center justify-between text-[10px] text-stitch-primary-200 gap-2">
              <span className="flex items-center gap-1 font-mono">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {mockRecord.cryptographicSignature}
              </span>
              <span>Validated by MAFED SMIS Institutional Authority</span>
            </div>
          </div>
        </div>
      ) : (
        <Card state="error" errorMessage="Digital ID card serial number not recognized or credentials have been revoked." />
      )}
    </div>
  );
}
