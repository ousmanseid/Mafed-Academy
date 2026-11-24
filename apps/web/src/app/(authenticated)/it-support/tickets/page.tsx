'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  LifeBuoy,
  PlusCircle,
  Search,
  Filter,
  CheckCircle,
  Clock,
  AlertTriangle,
  Send,
  ArrowLeft,
  MessageSquare,
  ShieldAlert,
  Building,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { TicketCategory, TicketPriority, HelpdeskTicket } from '@/lib/itsupport-data';

export default function HelpdeskTicketsPage() {
  const { tickets, resolveTicket, createTicket, feedbackMessage, setFeedbackMessage } = useItSupportStore();

  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);

  // New Ticket Form State
  const [formData, setFormData] = useState({
    subject: '',
    requesterName: '',
    requesterRole: 'Teacher',
    requesterEmail: '',
    description: '',
    category: 'HARDWARE' as TicketCategory,
    priority: 'MEDIUM' as TicketPriority,
    location: '',
  });

  const filteredTickets = tickets.filter((t) => {
    if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
    if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        t.subject.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.requesterName.toLowerCase().includes(q) ||
        t.location.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.subject || !formData.requesterName || !formData.location) return;

    // ZERO-MOCK: fabricated technician identity removed; no profile available.
    createTicket({
      ...formData,
      assignedTechnician: '',
    });

    setShowNewModal(false);
    setFormData({
      subject: '',
      requesterName: '',
      requesterRole: 'Teacher',
      requesterEmail: '',
      description: '',
      category: 'HARDWARE',
      priority: 'MEDIUM',
      location: '',
    });
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/it-support" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>IT Support Workspace</span>
            </Link>
            <span>/</span>
            <span>MOD-15 Incident Triage</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Helpdesk & Incident Lifecycle Queue
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            End-to-end service ticket triage, classroom dispatch, hardware troubleshooting, and resolution logs
          </p>
        </div>

        <button
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start md:self-center"
        >
          <PlusCircle className="w-4 h-4" />
          <span>New Incident Ticket</span>
        </button>
      </div>

      {feedbackMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedbackMessage}</span>
          <button onClick={() => setFeedbackMessage(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <Card className="p-4 bg-white border-stitch-border">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by ticket #, requester, or location..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            <option value="HARDWARE">Hardware & Devices</option>
            <option value="PASSWORD_RESET">Credential & MFA</option>
            <option value="SOFTWARE">Software & Systems</option>
            <option value="AUDIO_VISUAL">Audio-Visual & Smart Boards</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Priorities</option>
            <option value="HIGH">High Priority</option>
            <option value="MEDIUM">Medium Priority</option>
            <option value="LOW">Low Priority</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">Open (Awaiting Action)</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved & Closed</option>
          </select>
        </div>
      </Card>

      {/* Tickets List */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Active Triage Queue ({filteredTickets.length} Items)
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            SLA Target: Critical &lt; 30m · High &lt; 2h · Routine &lt; 24h
          </span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {filteredTickets.map((t) => (
            <div key={t.id} className="py-4 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                    {t.id}
                  </span>
                  <h4 className="font-bold text-slate-900 text-sm">{t.subject}</h4>
                  <span
                    className={
                      t.priority === 'HIGH' || t.priority === 'CRITICAL'
                        ? 'px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold'
                        : t.priority === 'MEDIUM'
                        ? 'px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold'
                        : 'px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold'
                    }
                  >
                    {t.priority}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-mono">
                    {t.category}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {t.status !== 'RESOLVED' ? (
                    <button
                      onClick={() => resolveTicket(t.id, 'Resolved on-site by the assigned technician.')}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Resolve Ticket</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                      <CheckCircle className="w-3.5 h-3.5" />
                      Resolved
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{t.description}</p>

              <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-[11px] text-slate-500 pt-1">
                <span>Requester: <strong className="text-slate-700">{t.requesterName}</strong> ({t.requesterRole})</span>
                <span>•</span>
                <span>Location: <strong className="text-slate-700">{t.location}</strong></span>
                <span>•</span>
                <span>Assigned: <strong className="text-slate-700">{t.assignedTechnician}</strong></span>
                <span>•</span>
                <span className="font-mono text-slate-400">Logged {t.createdAt}</span>
                {t.resolvedAt && (
                  <>
                    <span>•</span>
                    <span className="text-emerald-700 font-medium">Closed at {t.resolvedAt}</span>
                  </>
                )}
              </div>

              {t.resolutionNotes && (
                <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-800">Resolution Notes: </span>
                    <span>{t.resolutionNotes}</span>
                  </div>
                </div>
              )}
            </div>
          ))}

          {filteredTickets.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-500">
              No support tickets found matching the selected filters.
            </div>
          )}
        </div>
      </Card>

      {/* New Ticket Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-stitch-gold-700" />
                <span>Log New Helpdesk Incident</span>
              </h3>
              <button
                onClick={() => setShowNewModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Incident Summary / Subject</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Science Lab 2 Workstation Network Disconnected"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Requester Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Staff or Faculty Name"
                    value={formData.requesterName}
                    onChange={(e) => setFormData({ ...formData, requesterName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Campus Location</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Block B, Lab 1, Seat 12"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as TicketCategory })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
                  >
                    <option value="HARDWARE">Hardware & Devices</option>
                    <option value="PASSWORD_RESET">Credential & MFA</option>
                    <option value="SOFTWARE">Software & Systems</option>
                    <option value="AUDIO_VISUAL">Audio-Visual & Smart Boards</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Priority</label>
                  <select
                    value={formData.priority}
                    onChange={(e) => setFormData({ ...formData, priority: e.target.value as TicketPriority })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High (Impacting Class)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Detailed Symptoms / Description</label>
                <textarea
                  rows={3}
                  placeholder="Detail symptoms, error messages, and initial observations..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-600 font-bold flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Dispatch Ticket</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
