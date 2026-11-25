'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  ShieldCheck,
  PlusCircle,
  CheckCircle,
  Clock,
  XCircle,
  FileText,
  UploadCloud,
  QrCode,
  MapPin,
  Lock,
  ArrowRight,
  UserCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentChildrenPage() {
  const { wards, requestChildLink } = useParentStore();

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [studentCode, setStudentCode] = useState('');
  const [studentFullName, setStudentFullName] = useState('');
  const [relationshipType, setRelationshipType] = useState<'Father' | 'Mother' | 'LegalGuardian'>('Father');
  const [documentFileName, setDocumentFileName] = useState('Birth_Certificate_Kebele_Card.pdf');
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);

  const handleLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentCode || !studentFullName) return;

    const linkId = requestChildLink(studentCode, studentFullName, relationshipType, documentFileName);
    setLinkSuccess(linkId);
    setTimeout(() => {
      setLinkSuccess(null);
      setLinkModalOpen(false);
      setStudentCode('');
      setStudentFullName('');
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Users className="w-4 h-4 text-stitch-gold" />
            <span>Parent-Student Relationship Registry · IC-03, IC-04, UC-15</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Linked Wards &amp; Dependent Registry
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Verified biological and legal guardianship links recognized by the MAFED Academy Registrar
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setLinkModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <PlusCircle className="w-4 h-4 mr-1.5" />
            Link New Dependent Child
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Official Guardianship Verification: Under rules IC-03 and IC-04, each parent-student link is validated against government birth certificates and Kebele ID records before private academic and financial records are unlocked."
      />

      {/* Wards List Cards */}
      <div className="space-y-4">
        {wards.map((ward) => {
          const isVerified = ward.verificationStatus === 'Verified';

          return (
            <Card
              key={ward.studentCode}
              className={`p-6 bg-white border-stitch-border transition-all shadow-2xs space-y-4 ${
                !isVerified ? 'border-amber-300 bg-amber-50/20' : ''
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-start gap-4">
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-lg font-heading shrink-0 shadow-inner ${
                      isVerified
                        ? 'bg-gradient-to-br from-stitch-primary to-stitch-primary-800 text-stitch-gold'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {ward.firstName[0]}
                    {ward.lastName[0]}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-slate-900 font-heading">
                        {ward.fullName}
                      </h3>
                      <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                        {ward.studentCode}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 mt-1">
                      {ward.grade} · {ward.section} · {ward.stream} · {ward.campus}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-500">
                      <span>Relationship: <strong className="text-slate-800">{ward.relationshipType}</strong></span>
                      <span>·</span>
                      <span>Homeroom: <strong className="text-slate-800">{ward.homeroomTeacher}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:items-end gap-1.5 self-start">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full ${
                      isVerified
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {isVerified ? <CheckCircle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                    {ward.verificationStatus === 'Verified' ? 'Verified Guardian Link' : 'Pending Registrar Review'}
                  </span>
                  {ward.verificationDate && (
                    <span className="text-[10px] text-slate-400 font-mono">
                      Verified on {ward.verificationDate}
                    </span>
                  )}
                </div>
              </div>

              {/* Permissions & Record-level Access Matrix */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                  <span className="text-slate-600 font-medium">Academic Reports Access:</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                      ward.academicAccess
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {ward.academicAccess ? 'Authorized (IC-04)' : 'Restricted'}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                  <span className="text-slate-600 font-medium">Financial &amp; Tuition Access:</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                      ward.financialAccess
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {ward.financialAccess ? 'Authorized (IC-04)' : 'Restricted'}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                  <span className="text-slate-600 font-medium">Emergency Notification:</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                      ward.notificationAccess
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {ward.notificationAccess ? 'Active (SMS/Email)' : 'Pending'}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 text-xs">
                <div className="flex items-center gap-2">
                  {isVerified ? (
                    <Link
                      href={`/verify/id-card/MAF-2026-${ward.studentCode.slice(-4)}`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 font-bold text-stitch-primary hover:underline"
                    >
                      <QrCode className="w-4 h-4 text-stitch-gold-700" />
                      <span>View Child Digital ID Card</span>
                    </Link>
                  ) : (
                    <span className="flex items-center gap-1.5 text-amber-800">
                      <Lock className="w-4 h-4 text-amber-700" />
                      <span>Documents under review by the responsible office (Awaiting assignment)</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/parent?child=${ward.studentCode}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stitch-surface border border-stitch-border text-slate-800 font-bold hover:bg-slate-100 transition-colors"
                  >
                    <span>Switch to this Ward</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Link New Dependent Modal */}
      {linkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">Request Ward Guardianship Link</h3>
              </div>
              <button
                onClick={() => setLinkModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {linkSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Link Request Dispatched!</h4>
                <p className="text-xs text-slate-500">
                  Your relationship application has been queued for verification with the Bole Campus Registrar. Once approved, the ward dashboard will automatically activate.
                </p>
              </div>
            ) : (
              <form onSubmit={handleLinkSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Student Permanent Identification Number (IC-01)
                  </label>
                  <input
                    type="text"
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    required
                    placeholder="e.g. STD-2026-0319"
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Found on the student admission letter or receipt</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Student Full Legal Name
                  </label>
                  <input
                    type="text"
                    value={studentFullName}
                    onChange={(e) => setStudentFullName(e.target.value)}
                    required
                    placeholder="e.g. Yonatan Fikru Alemu"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Relationship Type
                  </label>
                  <select
                    value={relationshipType}
                    onChange={(e) => setRelationshipType(e.target.value as any)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  >
                    <option value="Father">Father (Biological/Legal)</option>
                    <option value="Mother">Mother (Biological/Legal)</option>
                    <option value="LegalGuardian">Court-Appointed Legal Guardian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Custody / Birth Certificate Proof
                  </label>
                  <div className="p-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center">
                    <FileText className="w-6 h-6 text-stitch-primary mx-auto mb-1" />
                    <input
                      type="text"
                      value={documentFileName}
                      onChange={(e) => setDocumentFileName(e.target.value)}
                      required
                      placeholder="Birth_Certificate_Kebele_ID.pdf"
                      className="w-full text-xs font-mono text-center p-1 border border-slate-200 rounded bg-white mt-1"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Official Kebele ID, Birth Certificate, or Legal Court Adoption Order</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLinkModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Submit for Registrar Verification
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
