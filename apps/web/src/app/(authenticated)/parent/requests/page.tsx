'use client';

import React, { useEffect, useState } from 'react';
import { readable } from '@/lib/display-text';
import {
  MessageSquare,
  PlusCircle,
  Clock,
  CheckCircle,
  AlertCircle,
  Building,
  User,
  Send,
} from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';
import { ParentRequestTicket } from '@/lib/parent-data';
import { AcademicDocumentRequests } from '@/app/(authenticated)/student/requests/academic-document-requests';

export default function ParentRequestsPage() {
  const {
    wards,
    requests,
    createParentRequest,
    addParentRequestComment,
  } = useParentStore();

  const [selectedTicket, setSelectedTicket] = useState<ParentRequestTicket | null>(
    requests[0] || null
  );

  // New ticket modal state
  const [newTicketModalOpen, setNewTicketModalOpen] = useState(false);
  const [targetStudentCode, setTargetStudentCode] = useState(wards[0]?.studentCode || '');
  const [category, setCategory] = useState<ParentRequestTicket['category']>('Teacher Conference');
  const [priority, setPriority] = useState<ParentRequestTicket['priority']>('MEDIUM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [ticketCreatedNo, setTicketCreatedNo] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reply state
  const [replyText, setReplyText] = useState('');

  useEffect(() => {
    if (!targetStudentCode && wards[0]?.studentCode) {
      setTargetStudentCode(wards[0].studentCode);
    }
  }, [targetStudentCode, wards]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !description) return;
    setTicketError(null);
    setIsSubmitting(true);
    try {
      const codeToUse = targetStudentCode || wards[0]?.studentCode || '';
      const ticketNo = await createParentRequest(
        codeToUse,
        category,
        priority,
        subject,
        description
      );
      setTicketCreatedNo(ticketNo);
      setTimeout(() => {
        setTicketCreatedNo(null);
        setNewTicketModalOpen(false);
        setSubject('');
        setDescription('');
      }, 2000);
    } catch (err: any) {
      setTicketError(err?.message || 'Unable to submit request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setTicketError(null);
    try {
      await addParentRequestComment(selectedTicket.id, replyText.trim());
      setReplyText('');
    } catch (err: any) {
      setTicketError(err?.message || 'Unable to send your reply.');
    }
  };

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <MessageSquare className="w-4 h-4 text-stitch-gold" />
            <span>Parent Inquiries, Consultations &amp; Complaints</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Parent Service Desk &amp; Consultations
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Book teacher conferences, submit medical absence explanations, and track administrative inquiries
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setNewTicketModalOpen(true)}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <PlusCircle className="w-4 h-4 mr-1.5" />
            New Consultation / Inquiry
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Official Parent Communication Docket: Direct messaging with subject faculty and school administration. Communications are archived in accordance with institutional audit policies."
      />

      <AcademicDocumentRequests />

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Tickets List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              My Active Tickets ({requests.length})
            </h3>
          </div>

          {requests.length > 0 && (
            <FilterBar
              filters={filters}
              resultCount={visible.length}
              fields={[
                { id: 'search', type: 'search', label: 'Search', placeholder: 'Number, subject or text' },
                { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(requests, (r) => r.status, readable) },
                { id: 'category', type: 'select', label: 'Category', allLabel: 'All categories', options: optionsFrom(requests, (r) => r.category) },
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
                    {readable(ticket.status)}
                  </span>
                </div>

                <h4 className="text-xs font-bold text-slate-900 mt-2 line-clamp-1">{ticket.subject}</h4>
                <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{ticket.description}</p>

                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-medium text-stitch-primary">{ticket.studentName}</span>
                  <span className="font-mono">{new Date(ticket.submittedAt).toLocaleDateString()}</span>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Right 2 Columns: Conversation Thread */}
        <div className="lg:col-span-2">
          {currentSelected ? (
            <Card className="p-6 bg-white border-stitch-border space-y-6">
              {/* Header Details */}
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
                      {readable(currentSelected.priority)} Priority
                    </span>
                  </div>

                  <span className="text-xs text-slate-400 font-mono">
                    Opened {new Date(currentSelected.submittedAt).toLocaleDateString()}
                  </span>
                </div>

                <h2 className="text-lg font-bold text-slate-900 mt-2">{currentSelected.subject}</h2>

                <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-slate-500">
                  <span className="flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Ward: <strong className="text-slate-800">{currentSelected.studentName}</strong></span>
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <Building className="w-3.5 h-3.5 text-slate-400" />
                    <span>Assigned: <strong className="text-slate-800">{currentSelected.assignedStaff}</strong></span>
                  </span>
                </div>
              </div>

              {/* Message Audit Trail */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Conversation History ({currentSelected.comments.length} Messages)
                </h3>

                <div className="space-y-3">
                  {currentSelected.comments.map((msg: any) => {
                    const isParent = msg.authorRole === 'Parent';
                    return (
                      <div
                        key={msg.id}
                        className={`p-4 rounded-2xl border text-xs leading-relaxed ${
                          isParent
                            ? 'bg-stitch-surface/60 border-stitch-border ml-6'
                            : 'bg-slate-50 border-slate-200 mr-6'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">{msg.authorName}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isParent
                                  ? 'bg-stitch-primary text-white'
                                  : 'bg-stitch-gold text-slate-900'
                              }`}
                            >
                              {msg.authorRole}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400">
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
              <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-100 space-y-3">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Post Follow-up Message
                </label>
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type your reply to faculty or administration..."
                  required
                  className="w-full text-xs p-3 rounded-xl border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                />
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    <Send className="w-4 h-4 mr-1.5" />
                    Send Reply
                  </Button>
                </div>
              </form>
            </Card>
          ) : (
            <Card className="p-12 text-center bg-white border-stitch-border">
              <MessageSquare className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">No Ticket Selected</h3>
              <p className="text-xs text-slate-500 mt-1">Select an inquiry from the left or open a new consultation ticket.</p>
            </Card>
          )}
        </div>
      </div>

      {/* Create Ticket Modal */}
      {newTicketModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900">Open Parent Inquiry / Conference</h3>
              </div>
              <button
                onClick={() => setNewTicketModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {ticketCreatedNo ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900">Inquiry Ticket Logged!</h4>
                <p className="text-xs text-slate-500">
                  Tracking Code: <strong className="font-mono text-slate-800">{ticketCreatedNo}</strong>. Assigned staff has been notified.
                </p>
              </div>
            ) : (
              <form onSubmit={handleCreateTicket} className="space-y-4 mt-4">
                {ticketError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {ticketError}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Target Child / Ward
                    </label>
                    <select
                      value={targetStudentCode}
                      onChange={(e) => setTargetStudentCode(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                    >
                      {wards.map((w) => (
                        <option key={w.studentCode} value={w.studentCode}>
                          {w.fullName} ({w.grade})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as any)}
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                    >
                      <option value="Teacher Conference">Teacher Conference</option>
                      <option value="Academic Inquiry">Academic Inquiry</option>
                      <option value="Attendance Notice">Attendance Notice</option>
                      <option value="Fee Clarification">Fee Clarification</option>
                      <option value="Administrative General">Administrative General</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Subject / Discussion Topic
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    required
                    placeholder="e.g. Request consultation regarding Chemistry practical marks"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Detailed Notes &amp; Preferred Meeting Times
                  </label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    required
                    placeholder="Provide full background or propose times when you are available for a call or in-person visit..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setNewTicketModalOpen(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
                  >
                    Submit Ticket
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
