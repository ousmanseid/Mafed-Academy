'use client';

import React, { useState } from 'react';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { ClipboardCheck, Plus, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportTicketsPage() {
  const { tickets, loading, error, createTicket, updateTicketStatus } = useItSupportStore();
  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [category, setCategory] = useState('Hardware');
  const [summary, setSummary] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (summary.trim().length < 5) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await createTicket({ category, summary: summary.trim() });
      setFeedback('Support incident logged in PostgreSQL.');
      setIsCreating(false);
      setSummary('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatus = async (id: string, status: string) => {
    setFormError(null);
    try {
      await updateTicketStatus(id, status);
      setFeedback(`Ticket moved to ${status}.`);
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update ticket.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Incident Response · ACT-14
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            IT Helpdesk Tickets &amp; Incident Queue
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Triage login lockouts, activation issues, classroom hardware faults, and Super Admin escalations.
          </p>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isCreating ? 'Cancel' : 'Log Support Ticket'}
        </Button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      {isCreating && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="LoginIssue">LoginIssue</option>
                <option value="ActivationLink">ActivationLink</option>
                <option value="Hardware">Hardware</option>
                <option value="Network">Network</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Incident Summary</label>
              <Input
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe technical issue, affected room, or requester details..."
                required
              />
            </div>
            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Creating...' : 'Create Ticket'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && tickets.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading IT support tickets...</span>
        </Card>
      ) : tickets.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No IT helpdesk tickets logged yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {tickets.map((t) => (
            <Card key={t.id} className="p-5 bg-white border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <ClipboardCheck className="w-4 h-4 text-[#0C3B2E]" />
                  <span className="font-mono text-xs font-bold text-[#0C3B2E]">{t.ticketCode}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {t.category}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                    {t.status}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900 mt-1">{t.summary}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Requester: {t.requesterName} {t.assigneeName ? `· Assigned: ${t.assigneeName}` : ''}
                </p>
              </div>

              {t.status !== 'Closed' && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  {t.status === 'Open' && (
                    <Button size="sm" variant="outline" onClick={() => void handleStatus(t.id, 'InProgress')} className="text-xs font-bold cursor-pointer">
                      Start Triage
                    </Button>
                  )}
                  {['Open', 'InProgress'].includes(t.status) && (
                    <Button size="sm" variant="outline" onClick={() => void handleStatus(t.id, 'EscalatedToSuperAdmin')} className="text-amber-800 border-amber-200 text-xs font-bold cursor-pointer">
                      Escalate → Super Admin
                    </Button>
                  )}
                  {t.status !== 'Resolved' && (
                    <Button size="sm" onClick={() => void handleStatus(t.id, 'Resolved')} className="bg-emerald-600 text-white text-xs font-bold cursor-pointer">
                      Resolve
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => void handleStatus(t.id, 'Closed')} className="text-xs font-bold cursor-pointer">
                    Close
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
