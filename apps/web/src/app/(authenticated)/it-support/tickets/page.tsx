'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { ClipboardCheck, Plus, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, inDateRange, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportTicketsPage() {
  const { tickets, loading, error, createTicket, updateTicketStatus } = useItSupportStore();
  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [category, setCategory] = useState('Hardware');
  const [summary, setSummary] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (summary.trim().length < 5) return;
    setSubmitting(true);
    try {
      await createTicket({ category, summary: summary.trim() });
      toast.success('Support incident logged.');
      setIsCreating(false);
      setSummary('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatus = async (id: string, status: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await updateTicketStatus(id, status);
      toast.success(`Ticket moved to ${status}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', category: '', assignee: '', from: '', to: '' });
  const visible = tickets.filter(
    (r) =>
      matchesSearch(filters.applied.search, r.ticketCode, r.summary, r.requesterName) &&
      inDateRange(r.createdAt, filters.applied.from, filters.applied.to) &&
      (!filters.applied.status || r.status === filters.applied.status) &&
      (!filters.applied.category || r.category === filters.applied.category) &&
      (!filters.applied.assignee || r.assigneeName === filters.applied.assignee),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Incident Response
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
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isCreating ? 'Cancel' : 'Log Support Ticket'}
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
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
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Creating...' : 'Create Ticket'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {tickets.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Ticket number, summary or requester' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(tickets, (r) => r.status, readable) },
            { id: 'category', type: 'select', label: 'Category', allLabel: 'All categories', options: optionsFrom(tickets, (r) => r.category, readable) },
            { id: 'assignee', type: 'select', label: 'Assigned to', allLabel: 'Anyone', options: optionsFrom(tickets, (r) => r.assigneeName) },
            { id: 'from', type: 'date', label: 'Logged from' },
            { id: 'to', type: 'date', label: 'Logged to' },
          ]}
        />
      )}

      {loading && tickets.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading IT support tickets...</span>
        </Card>
      ) : tickets.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No IT helpdesk tickets logged yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((t) => (
            <Card key={t.id} className="p-5 bg-white border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <ClipboardCheck className="w-4 h-4 text-[#0B1843]" />
                  <span className="font-mono text-xs font-bold text-[#0B1843]">{t.ticketCode}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {readable(t.category)}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                    {readable(t.status)}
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
                    <Button size="sm" variant="outline" disabled={submitting} onClick={() => void handleStatus(t.id, 'InProgress')} className="text-xs font-bold cursor-pointer">
                      Start Triage
                    </Button>
                  )}
                  {['Open', 'InProgress'].includes(t.status) && (
                    <Button size="sm" variant="outline" disabled={submitting} onClick={() => void handleStatus(t.id, 'EscalatedToSuperAdmin')} className="text-amber-800 border-amber-200 text-xs font-bold cursor-pointer">
                      Escalate → Super Admin
                    </Button>
                  )}
                  {t.status !== 'Resolved' && (
                    <Button size="sm" disabled={submitting} onClick={() => void handleStatus(t.id, 'Resolved')} className="bg-emerald-600 text-white text-xs font-bold cursor-pointer">
                      Resolve
                    </Button>
                  )}
                  <Button size="sm" variant="outline" disabled={submitting} onClick={() => void handleStatus(t.id, 'Closed')} className="text-xs font-bold cursor-pointer">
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
