'use client';

import { useT } from '@/lib/i18n';
import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import {
  MessageSquare,
  PlusCircle,
  Clock,
  CheckCircle,
  AlertCircle,
  Building,
  Send,
} from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useStudentStore } from '@/lib/use-student-store';
import { ServiceRequestItem } from '@/lib/student-data';
import { AcademicDocumentRequests } from './academic-document-requests';

export default function StudentRequestsPage() {
  const tr = useT();
  const { requests, createServiceRequest, addRequestComment } = useStudentStore();

  const [selectedTicket, setSelectedTicket] = useState<ServiceRequestItem | null>(
    requests[0] || null
  );

  // New ticket modal state
  const [newTicketModalOpen, setNewTicketModalOpen] = useState(false);
  const [category, setCategory] = useState<ServiceRequestItem['category']>('Academic Inquiry');
  const [priority, setPriority] = useState<ServiceRequestItem['priority']>('MEDIUM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [ticketCreatedNo, setTicketCreatedNo] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Reply state
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim() || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const ticketNo = await createServiceRequest(category, priority, subject, description);
      setTicketCreatedNo(ticketNo);
      setSubject('');
      setDescription('');
    } catch (err) {
      setCreateError(err instanceof Error ? tr(err.message) : tr('Your request could not be submitted.'));
    } finally {
      setCreating(false);
    }
  };

  const closeNewTicketModal = () => {
    if (creating) return;
    setNewTicketModalOpen(false);
    setTicketCreatedNo(null);
    setCreateError(null);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSelected || !replyText.trim() || replying) return;
    setReplying(true);
    setReplyError(null);
    try {
      await addRequestComment(currentSelected.id, replyText.trim());
      setReplyText('');
    } catch (err) {
      setReplyError(err instanceof Error ? tr(err.message) : tr('Your reply could not be sent.'));
    } finally {
      setReplying(false);
    }
  };

  // Re-sync selected ticket
  const currentSelected = requests.find((r) => r.id === selectedTicket?.id) || requests[0] || null;

  const filters = useFilters({ search: '', status: '', category: '' });
  const visible = requests.filter(
    (r) =>
      matchesSearch(filters.applied.search, r.ticketNumber, r.subject, r.description) &&
      (!filters.applied.status || r.status === filters.applied.status) &&
      (!filters.applied.category || r.category === filters.applied.category),
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('Requests & complaints')}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setNewTicketModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <PlusCircle className="w-4 h-4 mr-1.5" />
            {tr('New request')}
          </Button>
        </div>
      </div>


      <AcademicDocumentRequests />

      {/* Main Layout: Left Ticket List, Right Conversation Thread */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Tickets List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {tr('My Active Tickets ({0})', [requests.length])}
            </h2>
          </div>

          {requests.length > 0 && (
            <FilterBar
              filters={filters}
              resultCount={visible.length}
              fields={[
                { id: 'search', type: 'search', label: tr('Search'), placeholder: tr('Number, subject or text') },
                { id: 'status', type: 'select', label: tr('Status'), allLabel: tr('All statuses'), options: optionsFrom(requests, (r) => r.status, readable) },
                { id: 'category', type: 'select', label: tr('Category'), allLabel: tr('All categories'), options: optionsFrom(requests, (r) => r.category) },
              ]}
            />
          )}

          {visible.map((ticket) => {
            const isSelected = currentSelected?.id === ticket.id;
            return (
              <Card
                key={ticket.id}
                onClick={() => setSelectedTicket(ticket)}
                className={`p-4 cursor-pointer transition-all border ${
                  isSelected
                    ? 'bg-stitch-surface border-stitch-primary/60 ring-2 ring-stitch-primary/20 shadow-xs'
                    : 'bg-white border-stitch-border hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    {ticket.ticketNumber}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      ticket.status === 'Resolved'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : ticket.status === 'In Progress'
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {ticket.status === 'Resolved' && <CheckCircle className="w-3 h-3" />}
                    {ticket.status === 'In Progress' && <Clock className="w-3 h-3" />}
                    {ticket.status === 'Submitted' && <AlertCircle className="w-3 h-3" />}
                    {tr(readable(ticket.status))}
                  </span>
                </div>

                <h3 className="text-xs font-bold text-slate-900 mt-2 line-clamp-1">{ticket.subject}</h3>
                <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{tr(ticket.description)}</p>

                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                  <span className="font-medium text-stitch-primary">{tr(readable(ticket.category))}</span>
                  <span className="font-mono">{tr(new Date(ticket.submittedAt).toLocaleDateString())}</span>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Right 2 Columns: Selected Ticket Thread */}
        <div className="lg:col-span-2">
          {currentSelected ? (
            <Card className="p-6 bg-white border-stitch-border space-y-6">
              {/* Ticket Details Header */}
              <div className="pb-4 border-b border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-stitch-primary bg-stitch-surface border border-stitch-border px-2.5 py-1 rounded-lg">
                      {currentSelected.ticketNumber}
                    </span>
                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                        currentSelected.priority === 'URGENT'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : currentSelected.priority === 'HIGH'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {tr('{0} Priority', [tr(readable(currentSelected.priority))])}
                    </span>
                  </div>

                  <span className="text-xs text-slate-500 font-mono">
                    {tr('Opened {0}', [tr(new Date(currentSelected.submittedAt).toLocaleDateString())])}
                  </span>
                </div>

                <h2 className="text-lg font-bold text-slate-900 mt-2">{currentSelected.subject}</h2>

                <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-slate-500">
                  <span className="flex items-center gap-1">
                    <Building className="w-3.5 h-3.5 text-slate-500" />
                    <span>{tr('Office:')}{' '}<strong className="text-slate-800">{currentSelected.assignedOffice}</strong></span>
                  </span>
                  <span>·</span>
                  <span>{tr('Category:')}{' '}<strong className="text-slate-800">{tr(readable(currentSelected.category))}</strong></span>
                </div>
              </div>

              {/* Message Audit Trail */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  {tr('Conversation History ({0} Messages)', [currentSelected.comments.length])}
                </h3>

                <div className="space-y-3">
                  {currentSelected.comments.map((msg) => {
                    const isStudent = msg.authorRole === 'Student';
                    return (
                      <div
                        key={msg.id}
                        className={`p-4 rounded-2xl border text-xs leading-relaxed ${
                          isStudent
                            ? 'bg-stitch-surface/60 border-stitch-border ml-6'
                            : 'bg-slate-50 border-slate-200 mr-6'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">{msg.authorName}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isStudent
                                  ? 'bg-stitch-primary text-white'
                                  : 'bg-stitch-gold text-slate-900'
                              }`}
                            >
                              {msg.authorRole}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500">
                            {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-slate-700 whitespace-pre-line">{msg.body}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Reply Form */}
              {currentSelected.status === 'Closed' ? (
                <p className="pt-4 border-t border-slate-100 text-xs text-slate-500">
                  {tr('This request is closed and no longer accepts replies.')}
                </p>
              ) : (
              <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-100 space-y-3">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  {tr('Post Follow-up Comment / Additional Evidence')}
                </label>
                <textarea
                  aria-label={tr('Post Follow-up Comment / Additional Evidence')}
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={tr('Type your message to the assigned office...')}
                  required
                  className="w-full text-xs p-3 rounded-xl border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                />
                {replyError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{tr(replyError)}</span>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    disabled={replying}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    <Send className="w-4 h-4 mr-1.5" />
                    {replying ? tr('Sending...') : tr('Send Reply')}
                  </Button>
                </div>
              </form>
              )}
            </Card>
          ) : (
            <Card className="p-12 text-center bg-white border-stitch-border">
              <MessageSquare className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">{tr('No Ticket Selected')}</h3>
              <p className="text-xs text-slate-500 mt-1">{tr('Select an inquiry from the left or create a new ticket.')}</p>
            </Card>
          )}
        </div>
      </div>

      {/* Create Ticket Modal */}
      {newTicketModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('New request')}>
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">{tr('New request')}</h3>
              </div>
              <button
                onClick={closeNewTicketModal}
                className="text-slate-500 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {ticketCreatedNo ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">{tr('Request submitted')}</h4>
                <p className="text-xs text-slate-500">
                  {tr('Ticket number:')}{' '}<strong className="font-mono text-slate-800">{ticketCreatedNo}</strong>{tr('. Replies from the school appear in this ticket\'s conversation.')}
                </p>
                <Button onClick={closeNewTicketModal} className="bg-stitch-primary text-white text-xs font-bold mt-2">
                  {tr('Close')}
                </Button>
              </div>
            ) : (
              <form onSubmit={handleCreateTicket} className="space-y-4 mt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      {tr('Category')}
                    </label>
                    <select
                      aria-label={tr('Category')}
                      value={category}
                      onChange={(e) => setCategory(e.target.value as any)}
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                    >
                      <option value="Academic Inquiry">{tr('Academic Inquiry')}</option>
                      <option value="Attendance Correction">{tr('Attendance Correction')}</option>
                      <option value="Document Request">{tr('Document Request')}</option>
                      <option value="Fee Clarification">{tr('Fee Clarification')}</option>
                      <option value="General Support">{tr('General Inquiry')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      {tr('Priority Level')}
                    </label>
                    <select
                      aria-label={tr('Priority Level')}
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as any)}
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                    >
                      <option value="LOW">{tr('Low')}</option>
                      <option value="MEDIUM">{tr('Medium')}</option>
                      <option value="HIGH">{tr('High')}</option>
                      <option value="URGENT">{tr('Urgent')}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Subject / Title')}
                  </label>
                  <input
                    aria-label={tr('Subject / Title')}
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    required
                    placeholder={tr('e.g. Request for Official Transcript for University Application')}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {tr('Detailed Explanation & Requirements')}
                  </label>
                  <textarea
                    aria-label={tr('Detailed Explanation & Requirements')}
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    required
                    placeholder={tr('Provide full background, purpose, deadlines, and any specific offices involved...')}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                {createError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{tr(createError)}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeNewTicketModal}
                    disabled={creating}
                    className="text-xs"
                  >
                    {tr('Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    disabled={creating}
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    {creating ? tr('Submitting...') : tr('Submit Ticket')}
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
