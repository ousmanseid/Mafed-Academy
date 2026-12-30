'use client';

import { readable } from '@/lib/display-text';
import { promptDialog } from '@/components/ui/confirm-dialog';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/components/ui/link';
import { useSearchParams } from 'next/navigation';
import {
  QrCode,
  CheckCircle,
  Printer,
  Search,
  RotateCw,
  ExternalLink,
  CreditCard,
  RefreshCw,
  ShieldX,
  Download,
  History,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { getCachedSnapshot, invalidateClientCache, showThenRefresh, expireClientCache } from '@/lib/client-cache';
import { announceDataLoad, onDataRetry } from '@/lib/section-loader';
import { usePagedRows } from '@/lib/use-paged-rows';
import { SchoolStamp } from '@/components/signatures/school-stamp';
import { SCHOOL_STAMP_ALT, SCHOOL_STAMP_OPACITY, schoolStampDataUrl } from '@/lib/school-stamp';
import { IdCardSignature, type SignatureLine } from '@/components/signatures/signature-block';
import { recordsApi } from '@/components/student-records/api';
import { QrCodeSvg } from '@/components/registrar/qr-code-svg';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  extractApiError,
} from '@/components/registrar/types';

interface IdCardRegistryItem {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  firstName: string;
  lastName: string;
  gender: string;
  lifecycleStatus: string;
  enrollmentStatus: string;
  pathway: string;
  academicYearId: string;
  academicYear: string;
  gradeId: string;
  gradeName: string;
  sectionId?: string | null;
  sectionName: string;
  streamName: string;
  campus: string;
  cardStatus: 'Active' | 'Revoked' | 'Expired' | 'Unissued' | string;
  card?: {
    id: string;
    cardSerial: string;
    qrTokenHash: string;
    verifyUrl: string;
    status: string;
    issuedAt: string;
    validUntil?: string | null;
    revokedAt?: string | null;
    revokedReason?: string | null;
  } | null;
  cardHistory?: Array<{
    id: string;
    cardSerial: string;
    status: string;
    issuedAt: string;
    revokedAt?: string | null;
    revokedReason?: string | null;
  }>;
}

export default function RegistrarIdCardsPage() {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<IdCardRegistryItem[]>([]);
  const [stats, setStats] = useState({ totalEligible: 0, activeCards: 0, unissuedCards: 0, revokedCards: 0 });
  const [years, setYears] = useState<AcademicYearDto[]>([]);
  const [grades, setGrades] = useState<GradeDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);

  const initialQuery = searchParams?.get('q') || '';
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [debouncedSearch, setDebouncedSearch] = useState(initialQuery.trim());
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [yearFilter, setYearFilter] = useState('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [cardStatusFilter, setCardStatusFilter] = useState('ALL');
  const { shown: drawnItems, pager } = usePagedRows(items, [debouncedSearch, yearFilter, gradeFilter, sectionFilter, statusFilter, cardStatusFilter].join('|'));

  const [selectedId, setSelectedId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const requestSeq = useRef(0);
  const loadCards = useCallback(async (silent = false, force = false) => {
    const mine = ++requestSeq.current;
    try {
      const qs = new URLSearchParams();
      if (debouncedSearch) qs.set('q', debouncedSearch);
      if (yearFilter !== 'ALL') qs.set('academicYearId', yearFilter);
      if (gradeFilter !== 'ALL') qs.set('gradeId', gradeFilter);
      if (sectionFilter !== 'ALL') qs.set('sectionId', sectionFilter);
      if (statusFilter !== 'ALL') qs.set('registrationStatus', statusFilter);
      if (cardStatusFilter !== 'ALL') qs.set('cardStatus', cardStatusFilter);

      const url = `/api/v1/registrar/id-cards?${qs.toString()}`;
      if (force) expireClientCache('/api/v1/registrar/id-cards');
      if (!silent) setIsLoading(force || !getCachedSnapshot(url));
      const result = await showThenRefresh<any>(url, (json) => {
        if (mine !== requestSeq.current || !json?.success) return; // a later search or filter has priority
        const rows: IdCardRegistryItem[] = json.items || [];
        setItems(rows);
        setStats(json.stats || { totalEligible: rows.length, activeCards: 0, unissuedCards: 0, revokedCards: 0 });
        setYears(json.academicYears || []);
        setGrades(json.grades || []);
        setSections(json.sections || []);
        setSelectedId((prev) =>
          prev && rows.some((r) => r.enrollmentId === prev) ? prev : rows[0]?.enrollmentId || '',
        );
      }, { ttlMs: 15_000, force });
      if (mine === requestSeq.current) announceDataLoad({ source: 'id-cards', failedSections: result.ok ? [] : ['Student ID cards'] });
    } finally {
      if (mine === requestSeq.current) setIsLoading(false);
    }
  }, [debouncedSearch, yearFilter, gradeFilter, sectionFilter, statusFilter, cardStatusFilter]);

  useEffect(() => {
    void loadCards();
    return onDataRetry('id-cards', () => void loadCards(false, true));
  }, [loadCards]);

  useRealtimeSync(['registrar', 'students'], () => void loadCards(true, true));

  const selectedItem = items.find((i) => i.enrollmentId === selectedId) || items[0] || null;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleIssue = async (item: IdCardRegistryItem) => {
    setBusyId(item.enrollmentId);
    setFeedbackNotice(null);
    try {
      const res = await fetch('/api/v1/registrar/id-cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ studentEnrollmentId: item.enrollmentId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setFeedbackNotice(`Error: ${extractApiError(json, 'Could not issue digital ID card.')}`);
        return;
      }
      setFeedbackNotice(
        `Digital ID Card ${json.cardSerial} issued for ${item.fullName} (${item.studentCode}).`,
      );
      setSelectedId(item.enrollmentId);
      invalidateClientCache('/api/v1/registrar/');
      await loadCards(true, true);
    } finally {
      setBusyId(null);
    }
  };

  const handleReissue = async (item: IdCardRegistryItem) => {
    const reason = await promptDialog({
      title: `Issue a new card for ${item.fullName}?`,
      message: 'The present card stops working.',
      label: 'Reason',
      defaultValue: 'Replacement card',
      confirmLabel: 'Issue new card',
    });
    if (reason === null) return;
    setBusyId(item.enrollmentId);
    setFeedbackNotice(null);
    try {
      const res = await fetch('/api/v1/registrar/id-cards/reissue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          studentEnrollmentId: item.enrollmentId,
          reason: reason.trim() || 'Reissued by Registrar Office',
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setFeedbackNotice(`Error: ${extractApiError(json, 'Could not reissue digital ID card.')}`);
        return;
      }
      setFeedbackNotice(
        `Replaced old card and issued new Digital ID ${json.cardSerial} for ${item.fullName}.`,
      );
      setSelectedId(item.enrollmentId);
      invalidateClientCache('/api/v1/registrar/');
      await loadCards(true, true);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (item: IdCardRegistryItem) => {
    if (!item.card?.cardSerial) return;
    const reason = await promptDialog({
      title: `Revoke the card of ${item.fullName}?`,
      message: 'The card stops working at once.',
      label: 'Reason',
      required: true,
      minLength: 3,
      confirmLabel: 'Revoke card',
      tone: 'danger',
    });
    if (!reason || reason.trim().length < 3) return;
    setBusyId(item.enrollmentId);
    try {
      const res = await fetch(
        `/api/v1/registrar/id-cards/${encodeURIComponent(item.card.cardSerial)}/revoke`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ reason: reason.trim() }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setFeedbackNotice(`Error: ${extractApiError(json, 'Could not revoke card.')}`);
        return;
      }
      setFeedbackNotice(`Card ${item.card.cardSerial} has been revoked.`);
      invalidateClientCache('/api/v1/registrar/');
      await loadCards(true, true);
    } finally {
      setBusyId(null);
    }
  };

  const escapeHtml = (value: unknown) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const handleDownloadCardJson = async (item: IdCardRegistryItem) => {
    if (!item.card) return;
    let line: SignatureLine | undefined;
    let stamp: string;
    try {
      [[line], stamp] = await Promise.all([recordsApi<SignatureLine[]>(`/api/v1/signatures/id-card/${item.card.id}`), schoolStampDataUrl()]);
    } catch {
      setFeedbackNotice('Error: The card was not downloaded because its signature or stamp could not be read. Try again.');
      return;
    }
    const signature = line?.image
      ? `<div style="margin-top:14px;background:#fff;color:#0f172a;border-radius:8px;padding:6px 12px;font-size:12px;"><img alt="" src="${escapeHtml(line.image)}" style="display:block;height:44px;"/><strong>${escapeHtml(line.name)}</strong> · School Director</div>`
      : `<div style="margin-top:14px;font-size:12px;">School Director: ${line?.signed ? `approved by ${escapeHtml(line.name)}` : 'not signed yet'}</div>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(item.card.cardSerial)}</title></head>
    <body style="font-family:Arial,sans-serif;padding:32px;background:#f8fafc;">
    <div style="position:relative;max-width:420px;margin:0 auto;border-radius:16px;padding:24px;background:#0B1843;color:#fff;">
    <div style="font-size:12px;color:#B07D4F;letter-spacing:2px;font-weight:bold;">MAFED ACADEMY · OFFICIAL STUDENT ID</div>
    <h2 style="margin:8px 0 4px;">${escapeHtml(item.fullName)}</h2>
    <div style="font-family:monospace;font-size:14px;color:#B07D4F;">${escapeHtml(item.studentCode)}</div>
    <hr style="border-color:rgba(255,255,255,0.2);margin:14px 0;"/>
    <div style="font-size:13px;line-height:1.8;">
      <div>Grade / Section: <strong>${escapeHtml(item.gradeName)} (${escapeHtml(item.sectionName)})</strong></div>
      <div>Academic Year: <strong>${escapeHtml(item.academicYear)}</strong></div>
      <div>Card Serial: <strong>${escapeHtml(item.card.cardSerial)}</strong></div>
      <div>Verify URL: <strong>${escapeHtml(`${origin}${item.card.verifyUrl}`)}</strong></div>
    </div>${signature}<img alt="${escapeHtml(SCHOOL_STAMP_ALT)}" src="${stamp}" style="position:absolute;top:50%;left:50%;width:240px;height:240px;margin:-120px 0 0 -120px;opacity:${SCHOOL_STAMP_OPACITY};filter:brightness(0) invert(1);"/></div></body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.card.cardSerial}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const verifyTargetUrl = selectedItem?.card
    ? `${origin}${selectedItem.card.verifyUrl}`
    : '';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden" data-print-hide>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Student ID cards
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadCards(false, true)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button
            onClick={() => window.print()}
            variant="outline"
            className="text-xs border-stitch-border flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Print Selected Card</span>
          </Button>
        </div>
      </div>

      <div className="print:hidden">
      </div>

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs print:hidden">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 print:hidden">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-slate-500 uppercase">Total Enrollments</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.totalEligible}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-emerald-700 uppercase">Active Cards</span>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.activeCards}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-amber-700 uppercase">Unissued</span>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{stats.unissuedCards}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[11px] font-bold text-rose-700 uppercase">Revoked / Replaced</span>
          <div className="text-2xl font-extrabold text-rose-700 mt-1">{stats.revokedCards}</div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Live Card Preview & Actions */}
        <div className="lg:col-span-4 space-y-4">
          <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-4">
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 print:hidden">
              <CreditCard className="w-4 h-4 text-stitch-gold-700" />
              <span>Card preview</span>
            </h2>

            {selectedItem ? (
              <>
                <div className="bg-gradient-to-br from-stitch-primary to-[#07102E] text-white rounded-2xl p-5 shadow-xl border border-stitch-primary-700/60 space-y-4 relative overflow-hidden">
                  <div className="flex items-center justify-between border-b border-white/20 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-stitch-gold flex items-center justify-center font-serif font-black text-stitch-primary text-sm">
                        M
                      </div>
                      <div>
                        <span className="block font-serif font-black text-xs tracking-wider text-white uppercase">
                          MAFED ACADEMY
                        </span>
                        <span className="block text-[9px] tracking-widest text-[#D9A574] font-mono">
                          OFFICIAL STUDENT ID
                        </span>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono bg-white/20 px-2 py-0.5 rounded text-white font-semibold">
                      {selectedItem.gradeName}
                    </span>
                  </div>

                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-xl bg-slate-800/80 border-2 border-stitch-gold/60 flex items-center justify-center text-white font-bold text-lg shrink-0">
                      {(selectedItem.firstName || selectedItem.fullName)[0] || 'S'}
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="font-bold text-white text-sm leading-tight truncate">
                        {selectedItem.fullName}
                      </h3>
                      <div className="text-[11px] font-mono text-stitch-gold font-bold">
                        {selectedItem.studentCode}
                      </div>
                      <div className="text-[10px] text-slate-300">
                        {selectedItem.sectionName} · {selectedItem.streamName}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[10px] pt-3 border-t border-white/15">
                    <div>
                      <span className="text-slate-400 block">Card Serial:</span>
                      <span className="font-mono font-semibold text-white">
                        {selectedItem.card?.cardSerial || 'Not Issued'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Academic Year:</span>
                      <span className="font-semibold text-white">{selectedItem.academicYear}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Card Status:</span>
                      <span className="font-semibold text-stitch-gold">{readable(selectedItem.cardStatus)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Issue Date:</span>
                      <span className="font-semibold text-white">
                        {selectedItem.card?.issuedAt
                          ? new Date(selectedItem.card.issuedAt).toLocaleDateString()
                          : 'Pending'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-between gap-2 border-t border-white/10">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[8px] text-slate-400 font-mono uppercase">
                        Verification link
                      </div>
                      <div className="text-[9px] text-stitch-gold font-mono truncate">
                        {selectedItem.card
                          ? selectedItem.card.verifyUrl
                          : 'Issue card to generate QR'}
                      </div>
                    </div>
                    {selectedItem.card && verifyTargetUrl ? (
                      <QrCodeSvg value={verifyTargetUrl} size={76} className="relative z-10 shrink-0" />
                    ) : (
                      <div className="w-[76px] h-[76px] bg-white/10 rounded flex items-center justify-center text-[10px] text-slate-300">
                        Unissued
                      </div>
                    )}
                  </div>
                  {selectedItem.card && <IdCardSignature key={selectedItem.card.id} cardId={selectedItem.card.id} />}
                  {selectedItem.card && <SchoolStamp on="card" light />}
                </div>

                {/* Card Controls */}
                <div className="flex flex-wrap gap-2 print:hidden">
                  {!selectedItem.card || selectedItem.cardStatus !== 'Active' ? (
                    <Button
                      size="sm"
                      disabled={busyId === selectedItem.enrollmentId || selectedItem.enrollmentStatus !== 'Active'}
                      onClick={() => void handleIssue(selectedItem)}
                      className="flex-1 bg-[#0B1843] text-white text-xs font-bold"
                    >
                      <QrCode className="w-3.5 h-3.5 mr-1" /> Issue Digital ID
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        disabled={busyId === selectedItem.enrollmentId}
                        onClick={() => void handleReissue(selectedItem)}
                        className="bg-[#0B1843] text-white text-xs font-bold"
                      >
                        <RotateCw className="w-3.5 h-3.5 mr-1" /> Reissue
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === selectedItem.enrollmentId}
                        onClick={() => void handleRevoke(selectedItem)}
                        className="text-rose-700 border-rose-200 text-xs"
                      >
                        <ShieldX className="w-3.5 h-3.5 mr-1" /> Revoke
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDownloadCardJson(selectedItem)}
                        className="text-xs"
                      >
                        <Download className="w-3.5 h-3.5 mr-1" /> Download
                      </Button>
                      <Link
                        href={selectedItem.card.verifyUrl}
                        target="_blank"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Verify Page
                      </Link>
                    </>
                  )}
                </div>

                {selectedItem.cardHistory && selectedItem.cardHistory.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-1.5 text-[11px] print:hidden">
                    <div className="font-bold text-slate-700 flex items-center gap-1">
                      <History className="w-3.5 h-3.5" /> Card history
                    </div>
                    {selectedItem.cardHistory.map((h) => (
                      <div key={h.id} className="flex justify-between items-center text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded">
                        <span className="font-mono font-semibold">{h.cardSerial}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${h.status === 'Active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                            }`}
                        >
                          {readable(h.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-12 text-slate-500 text-xs">
                Select a student enrollment row to preview or issue their Digital ID Card.
              </div>
            )}
          </Card>
        </div>

        {/* Right: Student & Enrollment Registry + Combined Filters */}
        <div className="lg:col-span-8 space-y-4 print:hidden">
          <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search Student ID, Name, Serial..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <select
                aria-label="All Academic Years"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Academic Years</option>
                {years.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>

              <select
                aria-label="All Grades"
                value={gradeFilter}
                onChange={(e) => {
                  setGradeFilter(e.target.value);
                  setSectionFilter('ALL');
                }}
                className="p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Grades</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>

              <select
                aria-label="All Sections"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Sections</option>
                {sections
                  .filter((s) => gradeFilter === 'ALL' || s.gradeId === gradeFilter)
                  .map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
              </select>

              <select
                aria-label="All Enrollment Statuses"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Enrollment Statuses</option>
                <option value="Active">Active</option>
                <option value="Withdrawn">Withdrawn</option>
                <option value="Completed">Completed</option>
              </select>

              <select
                aria-label="All Card Statuses"
                value={cardStatusFilter}
                onChange={(e) => setCardStatusFilter(e.target.value)}
                className="p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Card Statuses</option>
                <option value="Active">Active Card</option>
                <option value="Unissued">Unissued</option>
                <option value="Revoked">Revoked</option>
              </select>
            </div>

            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-3">Student</th>
                    <th className="py-2.5 px-3">Year / Grade / Section</th>
                    <th className="py-2.5 px-3">Card Serial</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        {isLoading ? 'Loading ID cards…' : 'No student enrollments match the selected filters.'}
                      </td>
                    </tr>
                  ) : (
                    drawnItems.map((item) => (
                      <tr
                        key={item.enrollmentId}
                        onClick={() => setSelectedId(item.enrollmentId)}
                        className={`cursor-pointer transition-colors ${selectedItem?.enrollmentId === item.enrollmentId ? 'bg-emerald-50/70' : 'hover:bg-slate-50/70'
                          }`}
                      >
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{item.fullName}</div>
                          <div className="text-[11px] font-mono text-[#0B1843] font-bold">{item.studentCode}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-800">{item.gradeName} ({item.sectionName})</div>
                          <div className="text-[10px] text-slate-500">{item.academicYear} · {readable(item.enrollmentStatus)}</div>
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-700">
                          {item.card?.cardSerial || <span className="text-slate-500 italic">Not Issued</span>}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${item.cardStatus === 'Active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : item.cardStatus === 'Unissued'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                          >
                            {readable(item.cardStatus)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {!item.card || item.cardStatus !== 'Active' ? (
                              <Button
                                size="sm"
                                disabled={busyId === item.enrollmentId || item.enrollmentStatus !== 'Active'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleIssue(item);
                                }}
                                className="bg-[#0B1843] text-white text-[11px] font-bold px-2.5 py-1"
                              >
                                Issue ID
                              </Button>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId === item.enrollmentId}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleReissue(item);
                                  }}
                                  className="text-[11px]"
                                >
                                  Reissue
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedId(item.enrollmentId);
                                  }}
                                  className="text-[11px]"
                                >
                                  Preview
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {pager && <div className="border-t border-slate-200 px-4 py-3">{pager}</div>}
          </Card>
        </div>
      </div>
    </div>
  );
}
