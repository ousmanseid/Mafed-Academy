'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, Send, ShieldCheck, BookOpen, CheckCircle2, Archive, AlertTriangle, FileCheck, Plus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  approveKelemeDocument,
  createKelemeDraftDocument,
  listManagedKelemeDocuments,
  queryKelemeAssistant,
  retireKelemeDocument,
  type KelemeChatMessage,
  type KelemeDocumentRecord,
} from '@/lib/keleme-client';

const SUGGESTED_QUERIES = [
  'Summarize statutory rule BR-021 on exclusive Director hiring and appointment authority',
  'Explain separation of duties across Department Head, Head of Grade, and Registrar mark publication',
  'Review institutional absence intervention rules under BR-008',
  'Outline immutable governance restrictions and appeal restoration procedures under TC-058',
];

export default function DirectorKelemePage() {
  const [messages, setMessages] = useState<KelemeChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const [documents, setDocuments] = useState<KelemeDocumentRecord[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);
  const [docFeedback, setDocFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [sourceOffice, setSourceOffice] = useState<'Director' | 'Academics' | 'Finance' | 'Registrar'>('Director');
  const [audienceScope, setAudienceScope] = useState<'Public' | 'Staff' | 'Parent' | 'Student' | 'All'>('All');
  const [contentText, setContentText] = useState('');
  const [submittingDoc, setSubmittingDoc] = useState(false);

  const refreshDocuments = async () => {
    setDocsLoading(true);
    setDocError(null);
    try {
      const list = await listManagedKelemeDocuments();
      setDocuments(list);
    } catch (err: any) {
      setDocError(err?.message || 'Unable to load knowledge repository.');
    } finally {
      setDocsLoading(false);
    }
  };

  useEffect(() => {
    void refreshDocuments();
  }, []);

  const handleSend = async (queryText?: string) => {
    const query = queryText || inputText;
    if (!query.trim()) return;

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: 'user', text: query, timestamp: 'Just now' },
    ]);
    if (!queryText) setInputText('');
    setIsThinking(true);

    try {
      const resp = await queryKelemeAssistant(query);
      setMessages((prev) => [...prev, resp]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, sender: 'keleme', text: 'Unable to reach Keleme AI service.', timestamp: 'Just now' },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !contentText.trim()) return;
    setSubmittingDoc(true);
    setDocError(null);
    setDocFeedback(null);
    try {
      await createKelemeDraftDocument({ title: title.trim(), sourceOffice, audienceScope, contentText: contentText.trim() });
      setTitle('');
      setContentText('');
      setDocFeedback('Draft institutional policy created. Approve it to index passive RAG chunks.');
      await refreshDocuments();
    } catch (err: any) {
      setDocError(err?.message || 'Failed to create draft document.');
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
      await refreshDocuments();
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
      await refreshDocuments();
    } catch (err: any) {
      setDocError(err?.message || 'Failed to retire document.');
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          Keleme Executive Strategy · MOD-14 / ACT-03
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Keleme Executive Governance Assistant
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          School-wide policy intelligence, compliance verification, and approved RAG knowledge base governance.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 p-5 bg-white border-slate-200 shadow-sm min-h-[380px] flex flex-col justify-between">
          <div className="space-y-3 overflow-y-auto max-h-[420px]">
            {messages.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <Sparkles className="w-8 h-8 text-[#D99B26] mx-auto mb-2" />
                <p className="font-bold text-slate-700">Ask Keleme about governance rules, staffing policies, or compliance</p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-2xl text-xs max-w-[85%] ${
                    m.sender === 'user'
                      ? 'ml-auto bg-[#0C3B2E] text-white'
                      : 'bg-slate-100 text-slate-800 border border-slate-200'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.citedSources && m.citedSources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-200 flex flex-wrap gap-1.5">
                      {m.citedSources.map((src) => (
                        <span
                          key={`${src.documentId}-${src.chunkIndex ?? 0}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-mono"
                        >
                          <FileCheck className="w-3 h-3" /> {src.documentTitle} ({src.sourceOffice})
                        </span>
                      ))}
                    </div>
                  )}
                  {m.isEscalated && m.escalationOffice && (
                    <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>ERR-13 Escalated to: {m.escalationOffice}</span>
                    </div>
                  )}
                </div>
              ))
            )}
            {isThinking && <p className="text-xs text-slate-500 italic">Analyzing institutional knowledge...</p>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex gap-2 pt-4 border-t border-slate-100 mt-4"
          >
            <Input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask executive governance question..."
              className="text-xs"
            />
            <Button
              type="submit"
              disabled={isThinking || !inputText.trim()}
              className="bg-[#0C3B2E] text-white text-xs font-bold px-4 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </Card>

        <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3 h-fit">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
            <span>Executive Prompts</span>
          </h2>
          <div className="space-y-2">
            {SUGGESTED_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void handleSend(q)}
                className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-[#0C3B2E] hover:bg-emerald-50/40 text-xs text-slate-700 transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Knowledge Base Governance (SC-26 / SC-27) */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0C3B2E]" />
              <span>Approved RAG Knowledge Repository (SC-26 / SC-27)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Only approved institutional policy documents are sanitized into passive RAG chunks for Keleme AI answers.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void refreshDocuments()}
            className="text-xs h-8 cursor-pointer"
          >
            Refresh Repository
          </Button>
        </div>

        {docError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {docError}
          </div>
        )}
        {docFeedback && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {docFeedback}
          </div>
        )}

        <form onSubmit={handleCreateDraft} className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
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
            <option value="All">Scope: All Verified & Public</option>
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
          <Button
            type="submit"
            disabled={submittingDoc || !title.trim() || !contentText.trim()}
            className="bg-[#0C3B2E] text-white text-xs font-bold h-auto py-2.5 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{submittingDoc ? 'Saving Draft...' : 'Save Draft Policy'}</span>
          </Button>
        </form>

        {docsLoading ? (
          <p className="text-xs text-slate-500 py-4">Loading institutional knowledge documents...</p>
        ) : documents.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No knowledge documents persisted yet. Save and approve an official policy document above to ground Keleme answers.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {documents.map((doc) => (
              <div key={doc.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900">{doc.title}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {doc.sourceOffice}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-800">
                      Scope: {doc.audienceScope}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        doc.approvalStatus === 'Approved'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : doc.approvalStatus === 'Retired'
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {doc.approvalStatus}
                    </span>
                  </div>
                  {doc.rawContent && (
                    <p className="text-[11px] text-slate-500 line-clamp-2">{doc.rawContent}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {doc.approvalStatus === 'Draft' && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleApproveDoc(doc.id)}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] h-7 cursor-pointer flex items-center gap-1"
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
      </Card>
    </div>
  );
}
