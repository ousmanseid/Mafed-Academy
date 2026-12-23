'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useDirectorStore } from '@/lib/use-director-store';
import { FileSearch, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function DirectorRequestsPage() {
  const { requests, loading, error, handleRequest } = useDirectorStore();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const runAction = async (id: string, action: 'assign' | 'comment' | 'resolve' | 'close') => {
    setSubmitting(true);
    try {
      await handleRequest(id, { action, message: notes[id] });
      toast.success(`Request updated (${action}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to process inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', priority: '', category: '' });
  const { search, status, priority, category } = filters.applied;
  const visible = (requests as any[]).filter(
    (r) =>
      matchesSearch(search, r.ticketNumber, r.comments?.[0]?.bodySanitized) &&
      (!status || r.status === status) &&
      (!priority || r.priority === priority) &&
      (!category || r.category === category),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Institutional Inquiries
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Strategic Inquiries &amp; Escalated Requests
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Review parent, staff, and student institutional complaints and formal escalations.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {requests.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Request number or text' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(requests, (r: any) => r.status, readable) },
            { id: 'priority', type: 'select', label: 'Priority', allLabel: 'All priorities', options: optionsFrom(requests, (r: any) => r.priority, readable) },
            { id: 'category', type: 'select', label: 'Category', allLabel: 'All categories', options: optionsFrom(requests, (r: any) => r.category, readable) },
          ]}
        />
      )}

      {loading && requests.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading institutional request queue...</span>
        </Card>
      ) : requests.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No open institutional inquiries in queue.
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((r: any) => (
            <Card key={r.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <FileSearch className="w-4 h-4 text-[#0B1843]" />
                    <span className="font-mono text-xs font-bold text-[#0B1843]">{r.ticketNumber}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      {readable(r.priority)} · {readable(r.category)}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {readable(r.status)}
                    </span>
                  </div>
                  {r.comments?.[0]?.bodySanitized && (
                    <p className="text-xs text-slate-700 mt-2">{r.comments[0].bodySanitized}</p>
                  )}
                </div>
              </div>

              {!['Resolved', 'Closed', 'Rejected'].includes(r.status) && (
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                  <Input
                    placeholder="Official Director response / resolution summary..."
                    value={notes[r.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    className="h-9 text-xs flex-1"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => void runAction(r.id, 'assign')}
                    className="text-xs font-bold cursor-pointer"
                  >
                    Assign to Office
                  </Button>
                  <Button
                    size="sm"
                    disabled={submitting}
                    onClick={() => void runAction(r.id, 'resolve')}
                    className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer"
                  >
                    Resolve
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
