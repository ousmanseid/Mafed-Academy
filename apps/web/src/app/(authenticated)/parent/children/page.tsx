'use client';

import { useT } from '@/lib/i18n';
import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import Link from '@/components/ui/link';
import {
  PlusCircle,
  CheckCircle,
  Upload,
  Lock,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useParentStore } from '@/lib/use-parent-store';
import { extractApiError } from '@/components/registrar/types';

export default function ParentChildrenPage() {
  const tr = useT();
  const { wards, requestChildLink, selectChild } = useParentStore();

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [studentCode, setStudentCode] = useState('');
  const [relationshipType, setRelationshipType] = useState('Father');
  const [remarks, setRemarks] = useState('');
  const [docFileId, setDocFileId] = useState('');
  const [docFileName, setDocFileName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    setErrorMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('File read error'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fileDataUrl: dataUrl,
          mimeType: file.type || 'application/pdf',
          originalName: file.name,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.id) {
        setDocFileId(json.id);
        setDocFileName(json.fileName || file.name);
      } else {
        setErrorMsg(extractApiError(json, 'Could not upload legal document.'));
      }
    } finally {
      setUploading(false);
    }
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const linkId = await requestChildLink(
        studentCode,
        relationshipType,
        docFileId || undefined,
        remarks || undefined,
      );
      setLinkSuccess(linkId);
      setTimeout(() => {
        setLinkSuccess(null);
        setLinkModalOpen(false);
        setStudentCode('');
        setRemarks('');
        setDocFileId('');
        setDocFileName('');
      }, 1600);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not submit link request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('My children')}
          </h1>
        </div>

        <Button
          onClick={() => setLinkModalOpen(true)}
          className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
        >
          <PlusCircle className="w-4 h-4 mr-1.5" />
          {tr('Link a child')}
        </Button>
      </div>


      <div className="space-y-4">
        {wards.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500">
            {tr('No linked children yet. Use “Link a child” with the student ID.')}
          </Card>
        ) : (
          wards.map((ward) => {
            const isVerified = ward.verificationStatus === 'Verified';
            return (
              <Card
                key={ward.linkId || ward.studentCode}
                className={`p-6 bg-white border-stitch-border space-y-4 ${
                  !isVerified ? 'border-amber-300 bg-amber-50/20' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900">{ward.fullName}</h2>
                      <span className="font-mono font-bold text-xs text-[#0B1843]">{ward.studentCode}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          isVerified
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {tr(readable(ward.verificationStatus))}
                      </span>
                      {ward.isPrimary && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                          {tr('Primary Guardian')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {tr('Relationship:')}{' '}<strong>{tr(readable(ward.relationshipType))}</strong> · {tr(ward.grade)} ({tr(ward.section)})
                    </p>
                  </div>

                  {isVerified && (
                    <Link
                      href="/parent"
                      onClick={() => selectChild(ward.studentCode)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1843] text-white text-xs font-bold shrink-0"
                    >
                      <span>{tr('Open Student Portal View')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>

                {!isVerified ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <strong>{tr('Access locked:')}</strong>{' '}{tr('Registrar approval is required before viewing academic or financial data.')}
                      {(ward.rejectionReason || ward.remarks) && (
                        <div className="mt-1 font-semibold">
                          {tr('Remarks: {0}', [ward.rejectionReason || ward.remarks])}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-slate-50 border">
                      <span className="text-slate-500 block">{tr('Academic Access')}</span>
                      <strong>{ward.academicAccess ? tr('Authorized') : tr('Restricted')}</strong>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border">
                      <span className="text-slate-500 block">{tr('Financial Access')}</span>
                      <strong>{ward.financialAccess ? tr('Authorized') : tr('Restricted')}</strong>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border">
                      <span className="text-slate-500 block">{tr('Notifications')}</span>
                      <strong>{ward.notificationAccess ? tr('Enabled') : tr('Disabled')}</strong>
                    </div>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>

      {linkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Link a child')}>
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">{tr('Link a child')}</h2>
              <button onClick={() => setLinkModalOpen(false)} className="text-slate-500 font-bold">✕</button>
            </div>

            {errorMsg && (
              <div className="mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {linkSuccess ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h3 className="text-sm font-bold text-slate-900">{tr('Request sent')}</h3>
                <p className="text-slate-500">{tr('Sent to the Registrar for verification.')}</p>
              </div>
            ) : (
              <form onSubmit={handleLinkSubmit} className="space-y-4 mt-4">
                <div>
                  <label className="block font-bold mb-1">{tr('Student ID *')}</label>
                  <input
                    aria-label={tr('Student ID')}
                    type="text"
                    required
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    placeholder={tr('e.g. MAFED/2026/0001')}
                    className="w-full font-mono p-2.5 rounded-lg border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">{tr('Relationship *')}</label>
                  <select
                    aria-label={tr('Relationship')}
                    value={relationshipType}
                    onChange={(e) => setRelationshipType(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Father">{tr('Father')}</option>
                    <option value="Mother">{tr('Mother')}</option>
                    <option value="LegalGuardian">{tr('Legal Guardian')}</option>
                    <option value="Other">{tr('Other')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1">{tr('Supporting document (birth certificate, Kebele ID or court order)')}</label>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 font-semibold">
                    <Upload className="w-4 h-4" />
                    <span>{uploading ? tr('Uploading...') : docFileName || tr('Upload PDF / Image')}</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleFileUpload(f);
                      }}
                    />
                  </label>
                </div>

                <div>
                  <label className="block font-bold mb-1">{tr('Notes')}</label>
                  <input
                    aria-label={tr('Notes')}
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder={tr('Optional explanation...')}
                    className="w-full p-2.5 rounded-lg border border-slate-300"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t">
                  <Button type="button" variant="outline" onClick={() => setLinkModalOpen(false)}>{tr('Cancel')}</Button>
                  <Button type="submit" disabled={submitting} className="bg-stitch-primary text-white font-bold">
                    {submitting ? tr('Submitting...') : tr('Submit for Verification')}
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
