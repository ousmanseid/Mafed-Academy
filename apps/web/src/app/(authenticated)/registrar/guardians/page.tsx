'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  UserCheck,
  ShieldCheck,
  FileText,
  CheckCircle,
  XCircle,
  Clock,
  Search,
  PlusCircle,
  Mail,
  Edit3,
  Link2,
  Unlink,
  RefreshCw,
  Upload,
  AlertTriangle,
  Star,
  Eye,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode, isValidEthiopianPhone, ETHIOPIAN_PHONE_FORMAT_MESSAGE } from '@mafed/shared';
import { PhoneInput } from '@/components/ui/phone-input';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';
import { DocumentViewer, type ViewableDocumentItem } from '@/components/documents/document-viewer';
import {
  GuardianDirectoryRow,
  GuardianLinkRow,
  RegistrarStudentRow,
  extractApiError,
} from '@/components/registrar/types';

// Lists are bounded server-side (exact totals are returned); search covers all records.
const GUARDIAN_LIST_PAGE = 100;
const GUARDIANS_SNAPSHOT_URL = `/api/v1/registrar/guardians?limit=${GUARDIAN_LIST_PAGE}`;

export default function RegistrarGuardiansPage() {
  const [activeTab, setActiveTab] = useState<'VERIFICATION' | 'DIRECTORY' | 'LINK_BUILDER'>('VERIFICATION');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [listLimit, setListLimit] = useState(GUARDIAN_LIST_PAGE);
  const [totals, setTotals] = useState<Record<string, number>>(
    () => getCachedSnapshot<any>(GUARDIANS_SNAPSHOT_URL)?.totals || {},
  );
  const [stats, setStats] = useState(() => {
    return (
      getCachedSnapshot<any>(GUARDIANS_SNAPSHOT_URL)?.stats || {
        totalGuardians: 0,
        pendingCount: 0,
        verifiedCount: 0,
        rejectedCount: 0,
        revokedCount: 0,
      }
    );
  });
  const [pendingLinks, setPendingLinks] = useState<GuardianLinkRow[]>(
    () => getCachedSnapshot<any>(GUARDIANS_SNAPSHOT_URL)?.pendingLinks || [],
  );
  const [historyLinks, setHistoryLinks] = useState<GuardianLinkRow[]>(
    () => getCachedSnapshot<any>(GUARDIANS_SNAPSHOT_URL)?.historyLinks || [],
  );
  const [allLinks, setAllLinks] = useState<GuardianLinkRow[]>(
    () => getCachedSnapshot<any>(GUARDIANS_SNAPSHOT_URL)?.allLinks || [],
  );
  const [guardians, setGuardians] = useState<GuardianDirectoryRow[]>(
    () => getCachedSnapshot<any>(GUARDIANS_SNAPSHOT_URL)?.guardians || [],
  );
  const [students, setStudents] = useState<RegistrarStudentRow[]>(
    () => getCachedSnapshot<any>('/api/v1/registrar/students')?.students || [],
  );

  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<any>(GUARDIANS_SNAPSHOT_URL)?.success,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Inspection Modal state
  const [selectedLink, setSelectedLink] = useState<GuardianLinkRow | null>(null);
  const [decisionRemarks, setDecisionRemarks] = useState('');
  const [grantAcademic, setGrantAcademic] = useState(true);
  const [grantFinancial, setGrantFinancial] = useState(true);
  const [grantNotifications, setGrantNotifications] = useState(true);
  const [grantPrimary, setGrantPrimary] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<ViewableDocumentItem | null>(null);

  // Create / Edit Guardian modal
  const [createGuardianOpen, setCreateGuardianOpen] = useState(false);
  const [editingGuardian, setEditingGuardian] = useState<GuardianDirectoryRow | null>(null);
  const [gName, setGName] = useState('');
  const [gEmail, setGEmail] = useState('');
  const [gPhone, setGPhone] = useState('');
  const [gNationalId, setGNationalId] = useState('');
  const [gAddress, setGAddress] = useState('');
  const [gOccupation, setGOccupation] = useState('');
  const [gChannel, setGChannel] = useState<'EMAIL' | 'SMS' | 'PORTAL'>('EMAIL');
  const [gRelationship, setGRelationship] = useState('LegalGuardian');
  const [gNotes, setGNotes] = useState('');
  const [gInitialStudentId, setGInitialStudentId] = useState('');

  // Link Builder form state
  const [linkGuardianId, setLinkGuardianId] = useState('');
  const [linkStudentSearch, setLinkStudentSearch] = useState('');
  const [linkStudentId, setLinkStudentId] = useState('');
  const [linkRelationship, setLinkRelationship] = useState('Father');
  const [linkEffectiveDate, setLinkEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [linkIsPrimary, setLinkIsPrimary] = useState(false);
  const [linkVerifyNow, setLinkVerifyNow] = useState(false);
  const [linkRemarks, setLinkRemarks] = useState('');
  const [linkDocFileId, setLinkDocFileId] = useState('');
  const [linkDocFileName, setLinkDocFileName] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const loadData = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set('q', debouncedSearch);
      params.set('limit', String(listLimit));
      const guardiansUrl = `/api/v1/registrar/guardians?${params.toString()}`;
      if (force) {
        invalidateClientCache('/api/v1/registrar/guardians');
      }
      const gOut = await cachedJsonFetch<any>(guardiansUrl, { ttlMs: 15_000, force });
      const gJson = gOut.data;
      if (gOut.ok && gJson?.success) {
        setStats(gJson.stats || { totalGuardians: 0, pendingCount: 0, verifiedCount: 0, rejectedCount: 0, revokedCount: 0 });
        setPendingLinks(gJson.pendingLinks || []);
        setHistoryLinks(gJson.historyLinks || []);
        setAllLinks(gJson.allLinks || []);
        setGuardians(gJson.guardians || []);
        setTotals(gJson.totals || {});
      }
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, listLimit]);

  // The full student list is only needed by the Link Builder and the create-guardian form; the
  // Verification and Directory tabs (the default) no longer download it on every visit.
  const needsStudents = activeTab === 'LINK_BUILDER' || createGuardianOpen;
  useEffect(() => {
    if (!needsStudents || students.length > 0) return;
    cachedJsonFetch<any>('/api/v1/registrar/students', { ttlMs: 30_000 })
      .then((sOut) => {
        if (sOut.ok && sOut.data?.success) {
          setStudents(sOut.data.students || []);
        }
      })
      .catch(() => {});
  }, [needsStudents, students.length]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSync(['registrar', 'parents', 'students'], () => void loadData(true, true));

  const openInspectionModal = (link: GuardianLinkRow) => {
    setSelectedLink(link);
    setDecisionRemarks(link.remarks || '');
    setGrantAcademic(true);
    setGrantFinancial(true);
    setGrantNotifications(true);
    setGrantPrimary(link.isPrimary);
  };

  const handleDecision = async (
    linkId: string,
    decision: 'Verified' | 'Rejected' | 'MoreDocumentsRequested',
  ) => {
    if ((decision === 'Rejected' || decision === 'MoreDocumentsRequested') && decisionRemarks.trim().length < 5) {
      setNotice('Error: Please provide officer remarks/justification (minimum 5 characters).');
      return;
    }
    setBusyKey(linkId);
    try {
      const res = await fetch(`/api/v1/registrar/guardians/links/${encodeURIComponent(linkId)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          decision,
          academicAccess: decision === 'Verified' ? grantAcademic : false,
          financialAccess: decision === 'Verified' ? grantFinancial : false,
          notificationAccess: decision === 'Verified' ? grantNotifications : false,
          isPrimary: decision === 'Verified' ? grantPrimary : undefined,
          remarks: decisionRemarks.trim() || undefined,
          rejectionReason: decision !== 'Verified' ? decisionRemarks.trim() : undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setNotice(`Error: ${extractApiError(json, 'Could not record guardian verification decision.')}`);
        return;
      }
      setNotice(
        decision === 'Verified'
          ? 'Guardian relationship verified in PostgreSQL. IC-04 Portal access unlocked according to permissions.'
          : decision === 'MoreDocumentsRequested'
          ? 'Requested additional supporting legal documents from guardian.'
          : 'Guardian relationship request rejected with recorded audit reason.',
      );
      setSelectedLink(null);
      invalidateClientCache('/api/v1/registrar/');
      await loadData(true, true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateOrEditGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidEthiopianPhone(gPhone)) {
      setNotice(`Error: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
      return;
    }
    setBusyKey('save-guardian');
    try {
      const isEdit = Boolean(editingGuardian);
      const url = isEdit
        ? `/api/v1/registrar/guardians/${encodeURIComponent(editingGuardian!.id)}`
        : '/api/v1/registrar/guardians';
      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: gName.trim(),
          email: gEmail.trim().toLowerCase(),
          phone: gPhone.trim(),
          nationalId: gNationalId.trim() || undefined,
          address: gAddress.trim() || undefined,
          occupation: gOccupation.trim() || undefined,
          preferredChannel: gChannel,
          relationshipType: gRelationship,
          defaultRelationship: gRelationship,
          notes: gNotes.trim() || undefined,
          ...(isEdit || !gInitialStudentId ? {} : { studentId: gInitialStudentId }),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setNotice(`Error: ${extractApiError(json, 'Failed to save guardian record.')}`);
        return;
      }
      if (isEdit) {
        setNotice(`Updated guardian profile for ${gName}.`);
      } else {
        setNotice(
          json.emailSent
            ? `Created guardian ${gName} and dispatched account activation email to ${gEmail}.`
            : `Created guardian ${gName}, but activation email was NOT delivered (${json.emailStatus}: ${json.emailError || 'check SMTP configuration'}).`,
        );
      }
      setCreateGuardianOpen(false);
      setEditingGuardian(null);
      invalidateClientCache('/api/v1/registrar/');
      await loadData(true, true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleResendActivation = async (g: GuardianDirectoryRow) => {
    setBusyKey(`email-${g.id}`);
    try {
      const res = await fetch(
        `/api/v1/registrar/guardians/${encodeURIComponent(g.id)}/resend-activation`,
        { method: 'POST', credentials: 'include' },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setNotice(`Error: ${extractApiError(json, 'Failed to resend activation email.')}`);
        return;
      }
      setNotice(
        json.emailSent
          ? `Activation email sent to ${json.toEmail} (username: ${json.username}).`
          : `Activation email NOT delivered to ${json.toEmail} (${json.emailStatus}: ${json.emailError || 'SMTP failure'}).`,
      );
      invalidateClientCache('/api/v1/registrar/');
      await loadData(true, true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleUploadLegalDoc = async (file: File) => {
    setUploadingDoc(true);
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
        setLinkDocFileId(json.id);
        setLinkDocFileName(json.fileName || file.name);
      } else {
        setNotice(`Error: ${extractApiError(json, 'Failed to upload legal document')}`);
      }
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleLinkGuardianToStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkGuardianId || !linkStudentId) {
      setNotice('Error: Select both a guardian and a student.');
      return;
    }
    setBusyKey('create-link');
    try {
      const res = await fetch('/api/v1/registrar/guardians/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          guardianId: linkGuardianId,
          studentId: linkStudentId,
          relationshipType: linkRelationship,
          effectiveDate: linkEffectiveDate,
          isPrimary: linkIsPrimary,
          verifyImmediately: linkVerifyNow,
          remarks: linkRemarks.trim() || undefined,
          legalDocumentFileId: linkDocFileId || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setNotice(`Error: ${extractApiError(json, 'Could not link guardian to student.')}`);
        return;
      }
      setNotice(
        `Linked guardian (${json.guardian?.fullName || ''}) to student cleanly. Status: ${json.link?.verificationStatus || 'Pending'}.`,
      );
      setLinkDocFileId('');
      setLinkDocFileName('');
      setLinkRemarks('');
      invalidateClientCache('/api/v1/registrar/');
      await loadData(true, true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePrimary = async (link: GuardianLinkRow) => {
    setBusyKey(`primary-${link.id}`);
    try {
      const res = await fetch(
        `/api/v1/registrar/guardians/links/${encodeURIComponent(link.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ isPrimary: !link.isPrimary }),
        },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setNotice(`Updated primary guardian designation for ${link.studentName}.`);
        await loadData(true);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeactivateLink = async (link: GuardianLinkRow) => {
    const reason = window.prompt(
      `Enter reason for deactivating/unlinking ${link.guardianName} from ${link.studentName}:`,
      'Guardianship link deactivated by Registrar',
    );
    if (!reason || reason.trim().length < 5) return;
    setBusyKey(`deactivate-${link.id}`);
    try {
      const res = await fetch(
        `/api/v1/registrar/guardians/links/${encodeURIComponent(link.id)}/deactivate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ reason: reason.trim() }),
        },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setNotice(`Guardian link revoked cleanly (${link.guardianName} ↔ ${link.studentCode}).`);
        await loadData(true);
      } else {
        setNotice(`Error: ${extractApiError(json, 'Failed to deactivate link.')}`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const openNewGuardianModal = () => {
    setEditingGuardian(null);
    setGName('');
    setGEmail('');
    setGPhone('');
    setGNationalId('');
    setGAddress('');
    setGOccupation('');
    setGChannel('EMAIL');
    setGRelationship('LegalGuardian');
    setGNotes('');
    setGInitialStudentId('');
    setCreateGuardianOpen(true);
  };

  const openEditGuardianModal = (g: GuardianDirectoryRow) => {
    setEditingGuardian(g);
    setGName(g.fullName);
    setGEmail(g.email);
    setGPhone(g.phone);
    setGNationalId(g.nationalId || '');
    setGAddress(g.address || '');
    setGOccupation(g.occupation || '');
    setGChannel((g.preferredChannel as any) || 'EMAIL');
    setGRelationship(g.defaultRelationship || 'LegalGuardian');
    setGNotes(g.notes || '');
    setCreateGuardianOpen(true);
  };

  const filteredStudentsForLink = students.filter((s) => {
    const q = linkStudentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.latestEnrollment?.gradeName || '').toLowerCase().includes(q) ||
      (s.latestEnrollment?.sectionName || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <UserCheck className="w-4 h-4" />
            <span>Guardian Registry, Linking &amp; Verification · IC-03, IC-04</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Guardian &amp; Ward Linking Verification
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Create guardian accounts, dispatch activation emails, link multiple students/guardians, and inspect legal verification documents
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData(false)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button onClick={openNewGuardianModal} className="bg-[#0B1843] text-white text-xs font-bold">
            <PlusCircle className="w-4 h-4 mr-1.5" /> Create Guardian
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Independent Guardian provisioning, activation emails, multi-student linking, primary contact designation, and IC-04 custody clearance."
      />

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notice.startsWith('Error:') || notice.includes('NOT delivered')
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span className="font-semibold">{notice}</span>
          <button onClick={() => setNotice(null)} className="font-bold hover:underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Live Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-amber-700 uppercase">Pending Verifications</span>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{stats.pendingCount}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-emerald-700 uppercase">Verified Links</span>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.verifiedCount}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-slate-600 uppercase">Registered Guardians</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.totalGuardians}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-rose-700 uppercase">Rejected / Revoked</span>
          <div className="text-2xl font-extrabold text-rose-700 mt-1">
            {stats.rejectedCount + stats.revokedCount}
          </div>
        </Card>
      </div>

      {Math.max(totals.guardians ?? 0, totals.allLinks ?? 0, totals.historyLinks ?? 0, totals.pendingLinks ?? 0) > listLimit && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
          <span>
            Showing the first {listLimit} records of each list ({totals.guardians ?? 0} guardians,{' '}
            {totals.allLinks ?? 0} relationships). Search to find any record.
          </span>
          <button
            type="button"
            onClick={() => setListLimit((n) => Math.min(n + 200, 1000))}
            disabled={listLimit >= 1000 || isLoading}
            className="font-bold text-blue-700 underline disabled:opacity-50"
          >
            Show more
          </button>
        </div>
      )}

      {/* Search & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'VERIFICATION', label: `Custody Verification (${totals.pendingLinks ?? pendingLinks.length} Pending)` },
            { key: 'DIRECTORY', label: `Guardian Directory (${totals.guardians ?? guardians.length})` },
            { key: 'LINK_BUILDER', label: `Link Guardian & Student (${totals.allLinks ?? allLinks.length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                activeTab === tab.key
                  ? 'bg-[#0B1843] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80 text-xs">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Guardian name, email, phone, National ID, or Student ID..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white"
          />
        </div>
      </div>

      {/* TAB 1: VERIFICATION QUEUE & AUDIT HISTORY */}
      {activeTab === 'VERIFICATION' && (
        <div className="space-y-6">
          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Pending Legal Custody Inquiries ({pendingLinks.length})</span>
            </h3>

            {pendingLinks.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">
                No pending guardian verification requests in PostgreSQL.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingLinks.map((req) => (
                  <div
                    key={req.id}
                    className="p-5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3 text-xs"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm">{req.guardianName}</h4>
                        <div className="text-[11px] text-slate-600">
                          {req.guardianEmail} · {req.guardianPhone}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          National ID: <span className="font-mono">{req.guardianNationalId || 'Not supplied'}</span> ·{' '}
                          <strong>{req.relationshipType}</strong>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                        {req.verificationStatus}
                      </span>
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Student Ward:</span>
                        <strong className="text-slate-800">{req.studentName}</strong>
                      </div>
                      <div className="flex justify-between font-mono">
                        <span className="text-slate-500">Permanent ID:</span>
                        <strong className="text-[#0B1843]">{req.studentCode}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Cohort:</span>
                        <span>{req.grade} {req.section ? `(${req.section})` : ''}</span>
                      </div>
                      <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                        <span className="text-slate-500">Supporting Document:</span>
                        {req.legalDocument ? (
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(req.legalDocument!)}
                            className="text-[#0B1843] font-bold hover:underline inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" /> {req.legalDocument.fileName}
                          </button>
                        ) : (
                          <span className="text-slate-400 italic">No file attached</span>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        onClick={() => openInspectionModal(req)}
                        className="bg-[#0B1843] text-white text-xs px-4 font-bold"
                      >
                        Inspect &amp; Decide
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Audited Custodianship Verification History ({historyLinks.length < (totals.historyLinks ?? 0) ? `${historyLinks.length} of ${totals.historyLinks}` : historyLinks.length})</span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-3">Guardian</th>
                    <th className="py-2.5 px-3">Student &amp; ID</th>
                    <th className="py-2.5 px-3">Relationship</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Officer / Date</th>
                    <th className="py-2.5 px-3">Document &amp; Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyLinks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No verification decisions logged yet.
                      </td>
                    </tr>
                  ) : (
                    historyLinks.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{h.guardianName}</div>
                          <div className="text-[10px] text-slate-500">{h.guardianEmail}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">{h.studentName}</div>
                          <div className="font-mono font-bold text-[#0B1843]">{h.studentCode}</div>
                        </td>
                        <td className="py-3 px-3">
                          {h.relationshipType} {h.isPrimary ? '· Primary' : ''}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              h.verificationStatus === 'Verified'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : h.verificationStatus === 'MoreDocumentsRequested'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {h.verificationStatus}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          <div>{h.verifiedByName || 'Registrar'}</div>
                          <div className="text-[10px] text-slate-400">
                            {h.verifiedAt ? new Date(h.verifiedAt).toLocaleString() : '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {h.legalDocument && (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(h.legalDocument!)}
                              className="text-[#0B1843] font-semibold hover:underline block mb-0.5"
                            >
                              View {h.legalDocument.fileName}
                            </button>
                          )}
                          <span className="text-slate-500">
                            {h.rejectionReason || h.remarks || '—'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: GUARDIAN DIRECTORY & ACTIVATION EMAILS */}
      {activeTab === 'DIRECTORY' && (
        <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4 text-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Guardian Account Registry</h3>
              <p className="text-slate-500">Independent guardian accounts synced with PostgreSQL &amp; Nodemailer SMTP</p>
            </div>
            <Button size="sm" onClick={openNewGuardianModal} className="bg-[#0B1843] text-white font-bold">
              <PlusCircle className="w-3.5 h-3.5 mr-1" /> Add Guardian
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Guardian &amp; Username</th>
                  <th className="py-2.5 px-3">Contact &amp; National ID</th>
                  <th className="py-2.5 px-3">Account &amp; Email Status</th>
                  <th className="py-2.5 px-3">Linked Students</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {guardians.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      No guardians registered yet.
                    </td>
                  </tr>
                ) : (
                  guardians.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{g.fullName}</div>
                        <div className="font-mono text-[11px] text-slate-500">@{g.username}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{g.email}</div>
                        <div className="text-slate-500">{g.phone} {g.nationalId ? `· ID: ${g.nationalId}` : ''}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold inline-block ${
                            g.accountStatus === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {g.accountStatus}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Email:{' '}
                          {g.lastEmailDispatch
                            ? g.lastEmailDispatch.emailSent
                              ? 'Delivered'
                              : `Failed (${g.lastEmailDispatch.emailStatus})`
                            : 'Pending Dispatch'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {g.links.length === 0 ? (
                          <span className="text-slate-400 italic">No students linked</span>
                        ) : (
                          <div className="space-y-1">
                            {g.links.map((l) => (
                              <div key={l.linkId} className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-[#0B1843]">{l.studentCode}</span>
                                <span className="text-slate-700">{l.studentName}</span>
                                <span className="px-1.5 py-0.2 rounded bg-slate-100 text-[10px]">
                                  {l.verificationStatus}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditGuardianModal(g)}
                            className="text-[11px]"
                          >
                            <Edit3 className="w-3 h-3 mr-1" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyKey === `email-${g.id}`}
                            onClick={() => void handleResendActivation(g)}
                            className="text-[11px]"
                          >
                            <Mail className="w-3 h-3 mr-1" />
                            {busyKey === `email-${g.id}` ? 'Sending...' : 'Send Activation'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setLinkGuardianId(g.id);
                              setActiveTab('LINK_BUILDER');
                            }}
                            className="text-[11px] text-[#0B1843]"
                          >
                            <Link2 className="w-3 h-3 mr-1" /> Link Student
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: LINK GUARDIAN & STUDENT + ACTIVE LINKS */}
      {activeTab === 'LINK_BUILDER' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <Card className="lg:col-span-5 p-6 bg-white border-stitch-border space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b pb-3">
              <Link2 className="w-4 h-4 text-[#0B1843]" />
              <span>Attach Guardian to Student</span>
            </h3>

            <form onSubmit={handleLinkGuardianToStudent} className="space-y-3">
              <div>
                <label className="font-bold block mb-1">1. Select Guardian</label>
                <select
                  required
                  value={linkGuardianId}
                  onChange={(e) => setLinkGuardianId(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">-- Choose Existing Guardian --</option>
                  {guardians.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.fullName} ({g.email} · {g.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold block mb-1">2. Filter &amp; Select Student</label>
                <input
                  type="text"
                  value={linkStudentSearch}
                  onChange={(e) => setLinkStudentSearch(e.target.value)}
                  placeholder="Filter students by name, code, grade, section..."
                  className="w-full p-2 rounded-lg border border-slate-300 mb-1.5"
                />
                <select
                  required
                  value={linkStudentId}
                  onChange={(e) => setLinkStudentId(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">-- Choose Student --</option>
                  {filteredStudentsForLink.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.studentCode} — {s.fullName} ({s.latestEnrollment?.gradeName || 'Enrolled'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Relationship</label>
                  <select
                    value={linkRelationship}
                    onChange={(e) => setLinkRelationship(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Father">Father</option>
                    <option value="Mother">Mother</option>
                    <option value="LegalGuardian">Legal Guardian</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Effective Date</label>
                  <input
                    type="date"
                    value={linkEffectiveDate}
                    onChange={(e) => setLinkEffectiveDate(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Legal Proof Document (Optional PDF/Image)</label>
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingDoc ? 'Uploading...' : 'Upload Document'}</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadLegalDoc(f);
                      }}
                    />
                  </label>
                  {linkDocFileName && (
                    <span className="text-emerald-700 font-semibold truncate">{linkDocFileName}</span>
                  )}
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Notes / Remarks</label>
                <input
                  type="text"
                  value={linkRemarks}
                  onChange={(e) => setLinkRemarks(e.target.value)}
                  placeholder="Optional officer remarks..."
                  className="w-full p-2 rounded-lg border border-slate-300"
                />
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkIsPrimary}
                    onChange={(e) => setLinkIsPrimary(e.target.checked)}
                  />
                  <span className="font-semibold">Designate as Primary Guardian for this student</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkVerifyNow}
                    onChange={(e) => setLinkVerifyNow(e.target.checked)}
                  />
                  <span className="font-semibold">Verify relationship immediately (uncheck to leave Pending for verification review)</span>
                </label>
              </div>

              <Button
                type="submit"
                disabled={busyKey === 'create-link'}
                className="w-full bg-[#0B1843] text-white font-bold py-2.5"
              >
                {busyKey === 'create-link' ? 'Saving Link...' : 'Link Guardian to Student'}
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 p-6 bg-white border-stitch-border space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b pb-3">
              All Guardian-Student Relationships ({allLinks.length < (totals.allLinks ?? 0) ? `${allLinks.length} of ${totals.allLinks}` : allLinks.length})
            </h3>
            <div className="space-y-2.5 max-h-[600px] overflow-y-auto">
              {allLinks.map((l) => (
                <div
                  key={l.id}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    l.isActive ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-75'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900">{l.guardianName}</span>
                      <span className="text-slate-400">↔</span>
                      <span className="font-bold text-[#0B1843] font-mono">{l.studentCode}</span>
                      <span className="font-semibold text-slate-800">{l.studentName}</span>
                      {l.isPrimary && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold inline-flex items-center gap-0.5">
                          <Star className="w-2.5 h-2.5" /> Primary
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {l.relationshipType} · {l.grade} · Status: <strong>{l.verificationStatus}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {l.legalDocument && (
                      <Button size="sm" variant="outline" onClick={() => setPreviewDoc(l.legalDocument!)}>
                        <FileText className="w-3 h-3 mr-1" /> Doc
                      </Button>
                    )}
                    {l.isActive && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyKey === `primary-${l.id}`}
                          onClick={() => void handleTogglePrimary(l)}
                        >
                          {l.isPrimary ? 'Unset Primary' : 'Make Primary'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openInspectionModal(l)}
                        >
                          Verify / Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyKey === `deactivate-${l.id}`}
                          onClick={() => void handleDeactivateLink(l)}
                          className="text-rose-700 border-rose-200"
                        >
                          <Unlink className="w-3 h-3 mr-1" /> Unlink
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Inspection & Decision Modal */}
      {selectedLink && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#0B1843]" />
                <span>Guardian Relationship &amp; Legal Document Inspection</span>
              </h3>
              <button onClick={() => setSelectedLink(null)} className="text-slate-400 hover:text-slate-700 font-bold">
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="space-y-1">
                <div><strong>Guardian:</strong> {selectedLink.guardianName}</div>
                <div><strong>Email:</strong> {selectedLink.guardianEmail}</div>
                <div><strong>Phone:</strong> {selectedLink.guardianPhone}</div>
                <div><strong>National ID:</strong> {selectedLink.guardianNationalId || 'Not supplied'}</div>
              </div>
              <div className="space-y-1">
                <div><strong>Student:</strong> {selectedLink.studentName}</div>
                <div><strong>Student ID:</strong> <span className="font-mono font-bold text-[#0B1843]">{selectedLink.studentCode}</span></div>
                <div><strong>Relationship:</strong> {selectedLink.relationshipType}</div>
                <div><strong>Current Status:</strong> {selectedLink.verificationStatus}</div>
              </div>
            </div>

            {selectedLink.legalDocument && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
                <span>
                  Attached Document: <strong className="font-mono">{selectedLink.legalDocument.fileName}</strong>
                </span>
                <Button size="sm" onClick={() => setPreviewDoc(selectedLink.legalDocument!)} className="bg-[#0B1843] text-white">
                  <Eye className="w-3.5 h-3.5 mr-1" /> Open Full Quality Viewer
                </Button>
              </div>
            )}

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-2">
              <strong className="text-blue-950 block">IC-04 Access Permissions Granted on Approval:</strong>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={grantAcademic} onChange={(e) => setGrantAcademic(e.target.checked)} />
                  <span>Academic Results &amp; Attendance</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={grantFinancial} onChange={(e) => setGrantFinancial(e.target.checked)} />
                  <span>Financial Ledgers &amp; Invoices</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={grantNotifications} onChange={(e) => setGrantNotifications(e.target.checked)} />
                  <span>School Circulars &amp; Notifications</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={grantPrimary} onChange={(e) => setGrantPrimary(e.target.checked)} />
                  <span>Primary Guardian</span>
                </label>
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Officer Remarks / Rejection or Document Request Reason
              </label>
              <textarea
                rows={3}
                value={decisionRemarks}
                onChange={(e) => setDecisionRemarks(e.target.value)}
                placeholder="Enter verification remarks (required when rejecting or requesting additional documents)..."
                className="w-full p-2.5 border border-slate-300 rounded-xl"
              />
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" onClick={() => setSelectedLink(null)}>Cancel</Button>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busyKey === selectedLink.id}
                  onClick={() => void handleDecision(selectedLink.id, 'Rejected')}
                  className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
                >
                  <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                </Button>
                <Button
                  variant="outline"
                  disabled={busyKey === selectedLink.id}
                  onClick={() => void handleDecision(selectedLink.id, 'MoreDocumentsRequested')}
                  className="border-amber-400 text-amber-900 font-bold"
                >
                  <AlertTriangle className="w-3.5 h-3.5 mr-1" /> Request Additional Docs
                </Button>
                <Button
                  disabled={busyKey === selectedLink.id}
                  onClick={() => void handleDecision(selectedLink.id, 'Verified')}
                  className="bg-[#0B1843] text-white font-bold"
                >
                  <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve &amp; Unlock Access
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Guardian Modal */}
      {createGuardianOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateOrEditGuardian}
            className="bg-white rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900 font-serif">
                {editingGuardian ? `Edit Guardian: ${editingGuardian.fullName}` : 'Create Independent Guardian Account'}
              </h3>
              <button type="button" onClick={() => setCreateGuardianOpen(false)} className="font-bold text-slate-400">
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Full Name *</label>
                <input type="text" required value={gName} onChange={(e) => setGName(e.target.value)} className="w-full p-2 rounded-lg border" />
              </div>
              <div>
                <label className="font-bold block mb-1">Email Address *</label>
                <input type="email" required value={gEmail} onChange={(e) => setGEmail(e.target.value)} className="w-full p-2 rounded-lg border" />
              </div>
              <div>
                <label className="font-bold block mb-1">Phone Number *</label>
                <PhoneInput size="sm" required value={gPhone} onChange={setGPhone} />
              </div>
              <div>
                <label className="font-bold block mb-1">Default Relationship</label>
                <select value={gRelationship} onChange={(e) => setGRelationship(e.target.value)} className="w-full p-2 rounded-lg border bg-white">
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="LegalGuardian">Legal Guardian</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">National ID</label>
                <input type="text" value={gNationalId} onChange={(e) => setGNationalId(e.target.value)} className="w-full p-2 rounded-lg border" />
              </div>
              <div>
                <label className="font-bold block mb-1">Preferred Channel</label>
                <select value={gChannel} onChange={(e) => setGChannel(e.target.value as any)} className="w-full p-2 rounded-lg border bg-white">
                  <option value="EMAIL">EMAIL</option>
                  <option value="SMS">SMS</option>
                  <option value="PORTAL">PORTAL</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-bold block mb-1">Address</label>
              <input type="text" value={gAddress} onChange={(e) => setGAddress(e.target.value)} className="w-full p-2 rounded-lg border" />
            </div>

            {!editingGuardian && (
              <div>
                <label className="font-bold block mb-1">Link Student Immediately (Optional)</label>
                <select value={gInitialStudentId} onChange={(e) => setGInitialStudentId(e.target.value)} className="w-full p-2 rounded-lg border bg-white">
                  <option value="">-- Create Guardian Standalone Only --</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.studentCode} — {s.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t">
              <Button type="button" variant="outline" onClick={() => setCreateGuardianOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busyKey === 'save-guardian'} className="bg-[#0B1843] text-white font-bold">
                {busyKey === 'save-guardian'
                  ? 'Saving...'
                  : editingGuardian
                  ? 'Save Changes'
                  : 'Create & Send Activation Email'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Resolution Legal Document Viewer */}
      {previewDoc && (
        <DocumentViewer
          document={previewDoc}
          title={`Guardian Verification Document — ${previewDoc.fileName}`}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
