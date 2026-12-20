'use client';

import { getActorDisplayName } from '@mafed/shared';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Cpu,
  FileUp,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ThumbsUp,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  approveKelemeDocument,
  createKelemeDraftDocument,
  getKelemeConfig,
  getKelemeDocumentChunks,
  getKelemeFeedbackReview,
  getKelemeMonitoring,
  ingestBaselineKelemeKb,
  listManagedKelemeDocuments,
  probeKelemeConfig,
  reindexKelemeDocument,
  retireKelemeDocument,
  runKelemeRetrievalTest,
  updateKelemeConfig,
  updateKelemeDocument,
  uploadKelemePdfDocument,
  type KelemeChunkRecord,
  type KelemeDocumentRecord,
  type KelemeEffectiveConfig,
  type KelemeFeedbackReviewResponse,
  type KelemeMonitoringResponse,
  type KelemeProviderProbeResult,
} from '@/lib/keleme-client';

export function KelemeGovernanceConsole({ mode }: { mode: 'director' | 'superadmin' }) {
  const [documents, setDocuments] = useState<KelemeDocumentRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Draft' | 'Approved' | 'Retired'>('ALL');
  const [docsLoading, setDocsLoading] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);
  const [docFeedback, setDocFeedback] = useState<string | null>(null);

  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [sourceOffice, setSourceOffice] = useState<'Director' | 'Academics' | 'Finance' | 'Registrar'>('Director');
  const [audienceScope, setAudienceScope] = useState<'Public' | 'Staff' | 'Parent' | 'Student' | 'All'>('All');
  const [contentText, setContentText] = useState('');
  const [submittingDoc, setSubmittingDoc] = useState(false);

  // PDF upload & baseline knowledge sync state
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfOffice, setPdfOffice] = useState<'Director' | 'Academics' | 'Finance' | 'Registrar'>('Director');
  const [pdfAutoApprove, setPdfAutoApprove] = useState(true);
  const [pdfPartition, setPdfPartition] = useState(true);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [syncingBaseline, setSyncingBaseline] = useState(false);

  const [selectedDocChunks, setSelectedDocChunks] = useState<{
    documentId: string;
    title: string;
    approvalStatus: string;
    chunks: KelemeChunkRecord[];
  } | null>(null);

  // Retrieval testing
  const [testQuery, setTestQuery] = useState('');
  const [testScope, setTestScope] = useState<'All' | 'Public' | 'Staff' | 'Parent' | 'Student'>('All');
  const [testLoading, setTestLoading] = useState(false);
  const [testResults, setTestResults] = useState<
    Array<{ documentId: string; documentTitle: string; sourceOffice: string; chunkIndex: number; contentText: string; relevanceScore: number }>
  | null>(null);

  // Provider configuration & health
  const [aiConfig, setAiConfig] = useState<KelemeEffectiveConfig | null>(null);
  const [aiHealth, setAiHealth] = useState<KelemeProviderProbeResult | null>(null);
  const [probingAi, setProbingAi] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [cfgProvider, setCfgProvider] = useState<'local_ollama' | 'google_gemini' | 'openai_compatible'>('local_ollama');
  const [cfgModel, setCfgModel] = useState('');
  const [cfgEndpoint, setCfgEndpoint] = useState('');
  const [cfgEnabled, setCfgEnabled] = useState(true);
  const [cfgRetentionDays, setCfgRetentionDays] = useState('90');

  // Monitoring & Feedback
  const [monitoring, setMonitoring] = useState<KelemeMonitoringResponse | null>(null);
  const [feedbackReview, setFeedbackReview] = useState<KelemeFeedbackReviewResponse | null>(null);

  const refreshAll = useCallback(async () => {
    setDocsLoading(true);
    setDocError(null);
    try {
      const [docRes, cfgRes, monRes, fbRes] = await Promise.allSettled([
        listManagedKelemeDocuments(),
        getKelemeConfig(),
        getKelemeMonitoring(40),
        getKelemeFeedbackReview(40),
      ]);
      if (docRes.status === 'fulfilled') setDocuments(docRes.value);
      if (cfgRes.status === 'fulfilled') {
        setAiConfig(cfgRes.value.config);
        setAiHealth(cfgRes.value.health);
        setCfgProvider(cfgRes.value.config.provider);
        setCfgModel(cfgRes.value.config.model);
        setCfgEndpoint(cfgRes.value.config.localEndpoint);
        setCfgEnabled(cfgRes.value.config.enabled);
        setCfgRetentionDays(String(cfgRes.value.config.retentionDays));
      }
      if (monRes.status === 'fulfilled') setMonitoring(monRes.value);
      if (fbRes.status === 'fulfilled') setFeedbackReview(fbRes.value);
    } catch (err: any) {
      setDocError(err?.message || 'Unable to load Keleme management console.');
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !contentText.trim()) return;
    setSubmittingDoc(true);
    setDocError(null);
    setDocFeedback(null);
    try {
      if (editingDocId) {
        await updateKelemeDocument(editingDocId, {
          title: title.trim(),
          sourceOffice,
          audienceScope,
          contentText: contentText.trim(),
        });
        setDocFeedback('Knowledge document updated (version incremented and chunks synced if Approved).');
      } else {
        await createKelemeDraftDocument({
          title: title.trim(),
          sourceOffice,
          audienceScope,
          contentText: contentText.trim(),
        });
        setDocFeedback('Draft institutional policy created. Approve it to index passive RAG chunks.');
      }
      setEditingDocId(null);
      setTitle('');
      setContentText('');
      await refreshAll();
    } catch (err: any) {
      setDocError(err?.message || 'Failed to save knowledge document.');
    } finally {
      setSubmittingDoc(false);
    }
  };

  const handleApproveDoc = async (id: string) => {
    setDocError(null);
    setDocFeedback(null);
    try {
      await approveKelemeDocument(id);
      setDocFeedback('Document approved and indexed for grounded Keleme RAG retrieval (SC-26).');
      await refreshAll();
    } catch (err: any) {
      setDocError(err?.message || 'Failed to approve document.');
    }
  };

  const handleRetireDoc = async (id: string) => {
    setDocError(null);
    setDocFeedback(null);
    try {
      await retireKelemeDocument(id);
      setDocFeedback('Document retired and removed from active RAG index (SC-26).');
      if (selectedDocChunks?.documentId === id) setSelectedDocChunks(null);
      await refreshAll();
    } catch (err: any) {
      setDocError(err?.message || 'Failed to retire document.');
    }
  };

  const handleInspectChunks = async (doc: KelemeDocumentRecord) => {
    setDocError(null);
    try {
      const res = await getKelemeDocumentChunks(doc.id);
      setSelectedDocChunks({
        documentId: res.documentId,
        title: res.title,
        approvalStatus: res.approvalStatus,
        chunks: res.chunks,
      });
    } catch (err: any) {
      setDocError(err?.message || 'Failed to load chunks.');
    }
  };

  const handleReindex = async (id: string) => {
    setDocError(null);
    setDocFeedback(null);
    try {
      const res = await reindexKelemeDocument(id);
      setDocFeedback(`Re-indexed ${res.chunkCount} sanitized passive chunk(s).`);
      if (selectedDocChunks?.documentId === id) {
        const refreshed = await getKelemeDocumentChunks(id);
        setSelectedDocChunks({
          documentId: refreshed.documentId,
          title: refreshed.title,
          approvalStatus: refreshed.approvalStatus,
          chunks: refreshed.chunks,
        });
      }
      await refreshAll();
    } catch (err: any) {
      setDocError(err?.message || 'Re-index failed.');
    }
  };

  const handleRetrievalTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testQuery.trim()) return;
    setTestLoading(true);
    setDocError(null);
    try {
      const res = await runKelemeRetrievalTest({ query: testQuery.trim(), audienceScope: testScope });
      setTestResults(res.chunks);
    } catch (err: any) {
      setDocError(err?.message || 'Retrieval test failed.');
    } finally {
      setTestLoading(false);
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) return;
    setUploadingPdf(true);
    setDocError(null);
    setDocFeedback(null);
    try {
      const arrayBuf = await pdfFile.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]!);
      }
      const fileBase64 = btoa(binary);
      const res = await uploadKelemePdfDocument({
        fileBase64,
        fileName: pdfFile.name,
        sourceOffice: pdfOffice,
        autoApprove: pdfAutoApprove,
        partitionBySection: pdfPartition,
      });
      setDocFeedback(
        `Extracted ${res.pageCount} page(s) into ${res.documents.length} knowledge document(s) (${res.totalChunksIndexed} chunks indexed).`,
      );
      setPdfFile(null);
      await refreshAll();
    } catch (err: any) {
      setDocError(err?.message || 'PDF ingestion failed.');
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSyncBaselineKb = async () => {
    setSyncingBaseline(true);
    setDocError(null);
    setDocFeedback(null);
    try {
      const res = await ingestBaselineKelemeKb();
      setDocFeedback(
        `Synced MAFED Knowledge Base (${res.mode}): created/updated ${res.documentsCreated} doc(s), skipped ${res.documentsSkipped} unchanged, indexed ${res.totalChunksIndexed} chunk(s).`,
      );
      await refreshAll();
    } catch (err: any) {
      setDocError(err?.message || 'Baseline Knowledge Base sync failed.');
    } finally {
      setSyncingBaseline(false);
    }
  };

  const handleProbeProvider = async () => {
    setProbingAi(true);
    try {
      const health = await probeKelemeConfig();
      setAiHealth(health);
    } catch (err: any) {
      setDocError(err?.message || 'Provider probe failed.');
    } finally {
      setProbingAi(false);
    }
  };

  const handleSaveProviderConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setDocError(null);
    setDocFeedback(null);
    try {
      const updated = await updateKelemeConfig({
        enabled: cfgEnabled,
        provider: cfgProvider,
        model: cfgModel.trim(),
        localEndpoint: cfgEndpoint.trim(),
        retentionDays: Number(cfgRetentionDays) || 90,
      });
      setAiConfig(updated.config);
      setAiHealth(updated.health);
      setDocFeedback('Keleme AI provider configuration saved and probed.');
    } catch (err: any) {
      setDocError(err?.message || 'Failed to update AI provider configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const filteredDocs = documents.filter((d) => statusFilter === 'ALL' || d.approvalStatus === statusFilter);

  return (
    <div className="space-y-6">
      {/* 1. AI Provider Configuration & Live Health */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#0B1843]" />
              <span>AI Provider Configuration &amp; Live Connectivity</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live provider status, required environment variables (`KELEME_AI_API_KEY`), and retention policy.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={() => void handleProbeProvider()} disabled={probingAi} className="text-xs h-8 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${probingAi ? 'animate-spin' : ''}`} />
            Test Provider Connection
          </Button>
        </div>

        {aiHealth && (
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-1 ${
              aiHealth.healthy
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5">
                {aiHealth.healthy ? <CheckCircle2 className="w-4 h-4 text-emerald-700" /> : <AlertTriangle className="w-4 h-4 text-amber-700" />}
                Provider Status: {aiHealth.status} ({aiHealth.provider} / {aiHealth.model})
              </span>
              <span className="font-mono text-[11px]">{aiHealth.latencyMs}ms</span>
            </div>
            <p>{aiHealth.detail}</p>
            {aiHealth.missingEnvVars.length > 0 && (
              <p className="font-mono text-[11px]">Required Env Vars: {aiHealth.missingEnvVars.join(', ')}</p>
            )}
          </div>
        )}

        {aiConfig?.warnings && aiConfig.warnings.length > 0 && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
            {aiConfig.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}

        {mode === 'superadmin' && (
          <form onSubmit={handleSaveProviderConfig} className="grid grid-cols-1 md:grid-cols-5 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Provider</label>
              <select
                value={cfgProvider}
                onChange={(e) => setCfgProvider(e.target.value as any)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="google_gemini">google_gemini</option>
                <option value="local_ollama">local_ollama</option>
                <option value="openai_compatible">openai_compatible</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Model Name</label>
              <Input value={cfgModel} onChange={(e) => setCfgModel(e.target.value)} className="bg-white text-xs h-9" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Local Endpoint (Ollama)</label>
              <Input value={cfgEndpoint} onChange={(e) => setCfgEndpoint(e.target.value)} className="bg-white text-xs h-9" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Retention (Days)</label>
              <Input type="number" min={1} max={3650} value={cfgRetentionDays} onChange={(e) => setCfgRetentionDays(e.target.value)} className="bg-white text-xs h-9" />
            </div>
            <div className="flex flex-col justify-between">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={cfgEnabled} onChange={(e) => setCfgEnabled(e.target.checked)} />
                <span>Keleme Enabled</span>
              </label>
              <Button type="submit" disabled={savingConfig} className="bg-[#0B1843] text-white text-xs font-bold h-9 cursor-pointer">
                {savingConfig ? 'Saving...' : 'Save Provider Config'}
              </Button>
            </div>
            <p className="md:col-span-5 text-[11px] text-slate-500">
              API Key env (`KELEME_AI_API_KEY`): <strong>{aiConfig?.apiKeyConfigured ? 'Configured in environment' : 'Not configured in environment'}</strong> (keys remain environment-only and are never written to the database).
            </p>
          </form>
        )}
      </Card>

      {/* 2. Knowledge Document & Chunk Management */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0B1843]" />
              <span>Approved RAG Knowledge Repository (SC-26 / SC-27)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Only approved institutional policy documents are sanitized into passive RAG chunks for Keleme AI answers.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              aria-label="Filter Document Status"
              className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="ALL">All Statuses ({documents.length})</option>
              <option value="Approved">Approved</option>
              <option value="Draft">Draft</option>
              <option value="Retired">Retired</option>
            </select>
            <Button type="button" variant="outline" onClick={() => void refreshAll()} className="text-xs h-8 cursor-pointer">
              Refresh Repository
            </Button>
          </div>
        </div>

        {docError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{docError}</div>
        )}
        {docFeedback && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{docFeedback}</div>
        )}

        {/* PDF Upload & Canonical Knowledge Base Sync */}
        <form onSubmit={handleUploadPdf} className="grid grid-cols-1 md:grid-cols-6 gap-3 bg-[#F2F4FA]/70 p-4 rounded-2xl border border-[#D4DCF0] items-center">
          <div className="md:col-span-2">
            <label className="text-[11px] font-bold text-[#0B1843] block mb-1">Upload Institutional Policy PDF</label>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-700 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white hover:file:bg-slate-50"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Source Office</label>
            <select
              value={pdfOffice}
              onChange={(e) => setPdfOffice(e.target.value as any)}
              className="w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
            >
              <option value="Director">Director</option>
              <option value="Academics">Academics</option>
              <option value="Registrar">Registrar</option>
              <option value="Finance">Finance</option>
            </select>
          </div>
          <div className="space-y-1 text-[11px] text-slate-700">
            <label className="flex items-center gap-1.5 font-medium">
              <input type="checkbox" checked={pdfPartition} onChange={(e) => setPdfPartition(e.target.checked)} />
              <span>Split by Sections</span>
            </label>
            <label className="flex items-center gap-1.5 font-medium">
              <input type="checkbox" checked={pdfAutoApprove} onChange={(e) => setPdfAutoApprove(e.target.checked)} />
              <span>Auto-Approve &amp; Index</span>
            </label>
          </div>
          <Button
            type="submit"
            disabled={uploadingPdf || !pdfFile}
            className="bg-[#0B1843] text-white text-xs font-bold h-9 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>{uploadingPdf ? 'Extracting PDF...' : 'Ingest PDF'}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={syncingBaseline}
            onClick={() => void handleSyncBaselineKb()}
            className="text-xs font-bold h-9 cursor-pointer border-[#0B1843]/30 text-[#0B1843]"
          >
            {syncingBaseline ? 'Syncing KB...' : 'Sync Official MAFED KB'}
          </Button>
        </form>

        <form onSubmit={handleSaveDoc} className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Policy document title (e.g. Admissions 2026)"
            className="md:col-span-2 bg-white text-xs"
            required
          />
          <select
            value={sourceOffice}
            onChange={(e) => setSourceOffice(e.target.value as any)}
            className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
            aria-label="Source Office"
          >
            <option value="Director">Office: Director</option>
            <option value="Academics">Office: Academics</option>
            <option value="Registrar">Office: Registrar</option>
            <option value="Finance">Office: Finance</option>
          </select>
          <select
            value={audienceScope}
            onChange={(e) => setAudienceScope(e.target.value as any)}
            className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
            aria-label="Audience Scope"
          >
            <option value="All">Scope: All Verified &amp; Public</option>
            <option value="Public">Scope: Public</option>
            <option value="Staff">Scope: Staff Only</option>
            <option value="Parent">Scope: Parents</option>
            <option value="Student">Scope: Students</option>
          </select>
          <textarea
            value={contentText}
            onChange={(e) => setContentText(e.target.value)}
            placeholder="Paste official verified institutional policy text here..."
            rows={3}
            className="md:col-span-3 rounded-md border border-slate-200 bg-white p-2.5 text-xs"
            required
          />
          <div className="flex flex-col gap-1.5">
            <Button
              type="submit"
              disabled={submittingDoc || !title.trim() || !contentText.trim()}
              className="bg-[#0B1843] text-white text-xs font-bold py-2.5 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{submittingDoc ? 'Saving...' : editingDocId ? 'Save Updated Policy' : 'Save Draft Policy'}</span>
            </Button>
            {editingDocId && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingDocId(null);
                  setTitle('');
                  setContentText('');
                }}
                className="text-xs h-8 cursor-pointer"
              >
                Cancel Edit
              </Button>
            )}
          </div>
        </form>

        {docsLoading ? (
          <p className="text-xs text-slate-500 py-4">Loading institutional knowledge documents...</p>
        ) : filteredDocs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No knowledge documents persisted yet. Save and approve an official policy document above to ground Keleme answers.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {filteredDocs.map((doc) => (
              <div key={doc.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900">{doc.title}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">{doc.sourceOffice}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-800">Scope: {doc.audienceScope}</span>
                    {doc.collectionName && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                        {doc.collectionName}
                      </span>
                    )}
                    {doc.conflictFlag && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        Unresolved/Conflict Flag
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-50 text-slate-600">
                      v{doc.versionNo} · {doc.chunkCount ?? 0} chunks
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        doc.approvalStatus === 'Approved'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : doc.approvalStatus === 'Superseded'
                            ? 'bg-purple-50 text-purple-800 border border-purple-200'
                            : doc.approvalStatus === 'Retired'
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {doc.approvalStatus}
                    </span>
                  </div>
                  {doc.rawContent && <p className="text-[11px] text-slate-500 line-clamp-2">{doc.rawContent}</p>}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingDocId(doc.id);
                      setTitle(doc.title);
                      setSourceOffice(doc.sourceOffice);
                      setAudienceScope(doc.audienceScope);
                      setContentText(doc.rawContent || '');
                    }}
                    className="text-[11px] h-7 cursor-pointer flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleInspectChunks(doc)}
                    className="text-[11px] h-7 cursor-pointer flex items-center gap-1"
                  >
                    <Layers className="w-3 h-3" /> Chunks
                  </Button>
                  {doc.approvalStatus === 'Approved' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleReindex(doc.id)}
                      className="text-[11px] h-7 cursor-pointer flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> Re-index
                    </Button>
                  )}
                  {doc.approvalStatus === 'Draft' && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleApproveDoc(doc.id)}
                      className="bg-emerald-700 hover:bg-[#07102E] text-white text-[11px] h-7 cursor-pointer flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Approve &amp; Index
                    </Button>
                  )}
                  {doc.approvalStatus !== 'Retired' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRetireDoc(doc.id)}
                      className="text-[11px] h-7 cursor-pointer flex items-center gap-1 text-slate-700"
                    >
                      <Archive className="w-3 h-3" /> Retire
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {selectedDocChunks && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900">
                Indexed Chunks: {selectedDocChunks.title} ({selectedDocChunks.chunks.length})
              </h3>
              <button type="button" onClick={() => setSelectedDocChunks(null)} className="text-xs text-slate-500 hover:underline">
                Close
              </button>
            </div>
            {selectedDocChunks.chunks.length === 0 ? (
              <p className="text-xs text-slate-500">No active chunks stored for this document.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {selectedDocChunks.chunks.map((chk) => (
                  <div key={chk.id} className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
                    <div className="flex justify-between text-[10px] font-mono text-slate-500 mb-1">
                      <span>Chunk #{chk.chunkIndex} · Scope: {chk.audienceScope}</span>
                      <span>{chk.charLength} chars</span>
                    </div>
                    <p className="text-slate-700 whitespace-pre-wrap">{chk.contentText}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 3. Retrieval Testing */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Search className="w-4 h-4 text-[#0B1843]" />
          <span>RAG Retrieval Sandbox Tester</span>
        </h2>
        <form onSubmit={handleRetrievalTest} className="flex flex-col sm:flex-row gap-2">
          <Input
            value={testQuery}
            onChange={(e) => setTestQuery(e.target.value)}
            placeholder="Enter a test question to inspect matched approved chunks & scores..."
            className="flex-1 text-xs"
          />
          <select
            value={testScope}
            onChange={(e) => setTestScope(e.target.value as any)}
            className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
          >
            <option value="All">Simulate: All Scopes</option>
            <option value="Public">Simulate: Public Visitor</option>
            <option value="Staff">Simulate: Staff</option>
            <option value="Parent">Simulate: Parent</option>
            <option value="Student">Simulate: Student</option>
          </select>
          <Button type="submit" disabled={testLoading || !testQuery.trim()} className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
            {testLoading ? 'Searching...' : 'Test Retrieval'}
          </Button>
        </form>
        {testResults !== null && (
          <div className="space-y-2">
            {testResults.length === 0 ? (
              <p className="text-xs text-amber-700">No approved chunks met the similarity threshold for this scope (would trigger ERR-13 escalation).</p>
            ) : (
              testResults.map((chunk) => (
                <div key={`${chunk.documentId}-${chunk.chunkIndex}`} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{chunk.documentTitle} ({chunk.sourceOffice}) #{chunk.chunkIndex}</span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                      Score: {(chunk.relevanceScore * 100).toFixed(1)}%
                    </span>
                  </div>
                  <p className="text-slate-700">{chunk.contentText}</p>
                </div>
              ))
            )}
          </div>
        )}
      </Card>

      {/* 4. AI Interaction, Error Monitoring & Feedback Review (Zero Private Prompt Exposure) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0B1843]" />
              <span>AI Interaction &amp; Error Monitoring</span>
            </h2>
            <span className="text-[10px] text-slate-500 font-mono">Sanitized telemetry only</span>
          </div>
          {monitoring && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              <div className="p-2 rounded bg-slate-50"><div className="text-sm font-bold">{monitoring.summary.totalQueries}</div><div className="text-[10px] text-slate-500">Total</div></div>
              <div className="p-2 rounded bg-emerald-50"><div className="text-sm font-bold text-emerald-800">{monitoring.summary.answered}</div><div className="text-[10px] text-emerald-700">Answered</div></div>
              <div className="p-2 rounded bg-amber-50"><div className="text-sm font-bold text-amber-800">{monitoring.summary.escalated}</div><div className="text-[10px] text-amber-700">ERR-13</div></div>
              <div className="p-2 rounded bg-red-50"><div className="text-sm font-bold text-red-800">{monitoring.summary.refused}</div><div className="text-[10px] text-red-700">Refused</div></div>
              <div className="p-2 rounded bg-rose-50"><div className="text-sm font-bold text-rose-800">{monitoring.summary.providerErrors}</div><div className="text-[10px] text-rose-700">Errors</div></div>
              <div className="p-2 rounded bg-slate-50"><div className="text-sm font-bold">{monitoring.summary.avgLatencyMs}ms</div><div className="text-[10px] text-slate-500">Avg Lat</div></div>
            </div>
          )}
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {!monitoring || monitoring.logs.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No interaction telemetry recorded yet.</p>
            ) : (
              monitoring.logs.map((log) => (
                <div key={log.id} className="p-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="font-bold text-slate-800">{getActorDisplayName(log.actorCode, 'User')} · {log.queryClassification}</span>
                    <span className={log.errorCode ? 'text-red-700 font-bold' : 'text-emerald-700 font-bold'}>{log.outcome}</span>
                  </div>
                  <p className="text-[11px] text-slate-600">{log.errorDetail || log.redactedSummary}</p>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ThumbsUp className="w-4 h-4 text-[#0B1843]" />
              <span>Response Feedback Review</span>
            </h2>
            {feedbackReview && (
              <span className="text-xs font-mono text-slate-600">
                +{feedbackReview.summary.helpful} / -{feedbackReview.summary.notHelpful}
              </span>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {!feedbackReview || feedbackReview.items.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No user feedback ratings submitted yet.</p>
            ) : (
              feedbackReview.items.map((item) => (
                <div key={item.messageId} className="p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-slate-600">{getActorDisplayName(item.actorCode, 'User')} · {item.providerMode || 'ai'}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.rating === 'helpful' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
                      }`}
                    >
                      {item.rating}
                    </span>
                  </div>
                  {item.comment && <p className="text-[11px] text-slate-700">{item.comment}</p>}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
