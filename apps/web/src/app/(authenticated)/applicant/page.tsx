'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
  Upload,
  Calendar,
  CreditCard,
  Building,
  User,
  GraduationCap,
  Download,
  Eye,
  ShieldCheck,
  Send,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface ApplicationDoc {
  id: string;
  name: string;
  type: string;
  status: 'VERIFIED' | 'PENDING_REVIEW' | 'REQUIRES_REUPLOAD';
  uploadedAt: string;
  feedback?: string;
}

export default function ApplicantDashboardPage() {
  const [selectedTab, setSelectedTab] = useState<'overview' | 'documents' | 'schedule'>('overview');
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [targetDoc, setTargetDoc] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState(false);

  const [documents, setDocuments] = useState<ApplicationDoc[]>([
    {
      id: 'doc-1',
      name: 'Grade 8 Regional Ministry Certificate (Original)',
      type: 'PDF',
      status: 'VERIFIED',
      uploadedAt: '2026-10-15',
    },
    {
      id: 'doc-2',
      name: 'Previous School Transcript (Grades 7 & 8)',
      type: 'PDF',
      status: 'VERIFIED',
      uploadedAt: '2026-10-15',
    },
    {
      id: 'doc-3',
      name: 'Official Birth Certificate / Kebele ID',
      type: 'IMAGE',
      status: 'VERIFIED',
      uploadedAt: '2026-10-16',
    },
    {
      id: 'doc-4',
      name: 'Immunization & Health Clearance Form',
      type: 'PDF',
      status: 'PENDING_REVIEW',
      uploadedAt: '2026-11-10',
      feedback: 'Awaiting Admissions health triage verification.',
    },
  ]);

  const handleSimulateUpload = (e: React.FormEvent) => {
    e.preventDefault();
    setUploadSuccess(true);
    setTimeout(() => {
      setUploadModalOpen(false);
      setUploadSuccess(false);
    }, 1200);
  };

  return (
    <div className="space-y-6">
      {/* Hero / Docket Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-stitch-gold/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Application Active • 2026/2027 Cycle
              </span>
              <span className="text-xs font-mono font-bold text-slate-500">
                REF: APP-2026-0842
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C]">
              Applicant Dossier: Robel Ermias Desta
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Target Program: <span className="font-semibold text-slate-900">Grade 9 Secondary Scholar</span> • Bole Campus • Status: <span className="text-emerald-700 font-bold">Document Stage Approved / Assessment Slated</span>
            </p>
          </div>

          <div className="flex flex-wrap gap-2 sm:gap-3">
            <Button
              onClick={() => {
                setTargetDoc('Supplemental Certificate');
                setUploadModalOpen(true);
              }}
              className="bg-[#0B3A2C] text-white hover:bg-[#0B3A2C]/90 rounded-xl px-4 py-2.5 text-xs font-bold flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#D48B38]" />
              Upload Supplemental Document
            </Button>
            <Link
              href="/admissions/status"
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Eye className="w-4 h-4 text-slate-500" />
              Public Tracking Link
            </Link>
          </div>
        </div>

        {/* Milestone Steps Timeline */}
        <div className="mt-8 pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-100 flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 font-bold text-xs">
              ✓
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Step 1</p>
              <p className="text-xs font-bold text-slate-900">Application Submitted</p>
              <span className="text-[11px] text-slate-500">Oct 15, 2026 • Verified</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-100 flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 font-bold text-xs">
              ✓
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Step 2</p>
              <p className="text-xs font-bold text-slate-900">Dossier Triage</p>
              <span className="text-[11px] text-slate-500">Ministry Marks Verified</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#0B3A2C]/5 border border-[#0B3A2C]/20 flex items-start gap-3 ring-2 ring-[#0B3A2C]/10">
            <div className="w-7 h-7 rounded-lg bg-[#0B3A2C] text-[#D48B38] flex items-center justify-center shrink-0 font-bold text-xs">
              3
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#D48B38]">Step 3 • CURRENT</p>
              <p className="text-xs font-bold text-slate-900">Entrance Assessment</p>
              <span className="text-[11px] text-slate-600 font-semibold">Slated for Sat, Nov 28</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-3 opacity-70">
            <div className="w-7 h-7 rounded-lg bg-slate-200 text-slate-500 flex items-center justify-center shrink-0 font-bold text-xs">
              4
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Step 4</p>
              <p className="text-xs font-bold text-slate-700">Official Enrollment</p>
              <span className="text-[11px] text-slate-400">Registrar ID Minting</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 text-xs font-bold">
        <button
          onClick={() => setSelectedTab('overview')}
          className={`pb-3 px-4 border-b-2 transition-all cursor-pointer ${
            selectedTab === 'overview'
              ? 'border-[#0B3A2C] text-[#0B3A2C]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Applicant Details & Fee Record
        </button>
        <button
          onClick={() => setSelectedTab('documents')}
          className={`pb-3 px-4 border-b-2 transition-all cursor-pointer ${
            selectedTab === 'documents'
              ? 'border-[#0B3A2C] text-[#0B3A2C]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Submitted Credentials ({documents.length})
        </button>
        <button
          onClick={() => setSelectedTab('schedule')}
          className={`pb-3 px-4 border-b-2 transition-all cursor-pointer ${
            selectedTab === 'schedule'
              ? 'border-[#0B3A2C] text-[#0B3A2C]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Assessment Venue & Schedule
        </button>
      </div>

      {/* Tab 1: Overview */}
      {selectedTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs space-y-6">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <User className="w-4 h-4 text-[#D48B38]" />
              Personal & Guardian Demographic Profile
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-1">Full Legal Name</span>
                <span className="font-bold text-slate-900 text-sm">Robel Ermias Desta</span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-1">Date of Birth / Gender</span>
                <span className="font-bold text-slate-900 text-sm">16 Nov 2008 • Male</span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-1">Residential Subcity</span>
                <span className="font-bold text-slate-900 text-sm">Nifas Silk-Lafto, Addis Ababa</span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-1">Primary Contact Phone</span>
                <span className="font-bold text-slate-900 text-sm">+251 911 990011</span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-1">Primary Contact Email</span>
                <span className="font-bold text-slate-900 text-sm">applicant.robel@mafed.edu.et</span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-1">Registered Guardian</span>
                <span className="font-bold text-slate-900 text-sm">Ermias Desta (Father) • +251 911 223388</span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Assigned Admissions Officer
              </h3>
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0B3A2C]/5 border border-[#0B3A2C]/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#0B3A2C] text-[#D48B38] font-bold flex items-center justify-center text-xs">
                    BW
                  </div>
                  <div>
                    <span className="block font-bold text-slate-900 text-xs">Biruk Worku Tesfaye</span>
                    <span className="text-[11px] text-slate-500">Senior Admissions Officer (ACT-05)</span>
                  </div>
                </div>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                  Dossier Endorsed
                </span>
              </div>
            </div>
          </Card>

          {/* Fee & Payment Card */}
          <Card className="p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs space-y-5">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-600" />
              Application Fee Ledger
            </h2>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block mb-1">
                Fee Status: CLEARED
              </span>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-emerald-950 font-serif">500.00 ETB</span>
                <span className="text-xs font-bold text-emerald-700">Paid in Full</span>
              </div>
              <div className="mt-3 pt-3 border-t border-emerald-200/50 text-[11px] text-emerald-900 space-y-1">
                <p>• Method: Telebirr / CBE Mobile</p>
                <p>• Receipt No: RCT-2026-0419</p>
                <p>• Verified by Finance: ACT-07 Yared Molla</p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-2">
              <span className="font-bold text-slate-800 block">Upcoming Tuition Schedule:</span>
              <p className="text-slate-600">
                Upon official admission acceptance, Term 1 registration and tuition vouchers will be generated automatically.
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* Tab 2: Documents */}
      {selectedTab === 'documents' && (
        <Card className="p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Application Document Checklist</h2>
              <p className="text-xs text-slate-500">Institutional validation per Admissions Policy AD-04</p>
            </div>
            <Button
              onClick={() => {
                setTargetDoc('Additional Document');
                setUploadModalOpen(true);
              }}
              className="bg-[#0B3A2C] text-white hover:bg-[#0B3A2C]/90 text-xs font-bold py-2 px-3.5 rounded-xl cursor-pointer"
            >
              Upload Additional File
            </Button>
          </div>

          <div className="divide-y divide-slate-100">
            {documents.map((doc) => (
              <div key={doc.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4 text-[#D48B38]" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">{doc.name}</p>
                    <p className="text-[11px] text-slate-500">
                      Uploaded on {doc.uploadedAt} • Format: {doc.type}
                    </p>
                    {doc.feedback && (
                      <p className="text-[11px] text-amber-700 font-medium mt-0.5">
                        Note: {doc.feedback}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {doc.status === 'VERIFIED' ? (
                    <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Verified
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      In Review
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => alert(`Simulated document view for: ${doc.name}`)}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
                    title="View file"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Tab 3: Assessment Schedule */}
      {selectedTab === 'schedule' && (
        <Card className="p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B3A2C] text-[#D48B38] flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Entrance Assessment Docket</h2>
              <p className="text-xs text-slate-500">Standardized placement evaluation for Grade 9 candidates</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <span className="text-slate-500 block">Assessment Date & Time</span>
              <p className="font-bold text-slate-900 text-sm">Saturday, Nov 28, 2026</p>
              <p className="text-slate-600">09:00 AM – 11:30 AM (EAT)</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <span className="text-slate-500 block">Campus Hall & Room</span>
              <p className="font-bold text-slate-900 text-sm">Bole Main Campus</p>
              <p className="text-slate-600">Academic Wing B, Room 204</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <span className="text-slate-500 block">Subjects Covered</span>
              <p className="font-bold text-slate-900 text-sm">Math, English & Science</p>
              <p className="text-slate-600">Calculator & writing instruments required</p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-1.5">
            <p className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-600" />
              Candidate Admission Slip Instructions
            </p>
            <p>
              Please arrive 30 minutes before exam commencement. Present this digital applicant pass or your original Grade 8 admission card at the Bole campus reception desk.
            </p>
          </div>
        </Card>
      )}

      {/* Upload Modal Dialog */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 bg-white rounded-3xl border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Upload Applicant Document</h3>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Target requirement: <span className="font-bold text-slate-900">{targetDoc}</span>
            </p>

            <form onSubmit={handleSimulateUpload} className="space-y-4">
              <div className="p-6 border-2 border-dashed border-slate-300 rounded-2xl text-center hover:border-[#0B3A2C] transition-colors cursor-pointer bg-slate-50">
                <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-700">Click or drag file here to upload</p>
                <p className="text-[11px] text-slate-500 mt-1">PDF, JPG, PNG (Max 10 MB)</p>
              </div>

              {uploadSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Document uploaded successfully to admissions docket!
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setUploadModalOpen(false)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="bg-[#0B3A2C] text-white hover:bg-[#0B3A2C]/90 rounded-xl text-xs font-bold"
                >
                  Confirm Upload
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
