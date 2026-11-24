'use client';

import React, { useState } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import {
  Megaphone,
  Plus,
  Send,
  AlertTriangle,
  Users,
  Calendar,
  CheckCircle2,
  FileText,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function DirectorCircularsPage() {
  const { circulars, publishDirectorCircular, profile } = useDirectorStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // New circular form state
  const [newTitle, setNewTitle] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newAudience, setNewAudience] = useState<
    'All School Community' | 'Faculty & Staff' | 'Parents & Guardians' | 'Secondary Scholars'
  >('All School Community');
  const [newIsUrgent, setNewIsUrgent] = useState(false);

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;

    const published = publishDirectorCircular(
      newTitle,
      newSummary || newTitle,
      newContent,
      newAudience,
      newIsUrgent
    );

    setSuccessNotice(`Circular ${published.circularNumber}: this action is not connected to a live service. No circular was published.`);
    setIsDrafting(false);
    setNewTitle('');
    setNewSummary('');
    setNewContent('');
    setNewIsUrgent(false);

    setTimeout(() => setSuccessNotice(null), 4000);
  };

  const filteredCirculars = circulars.filter(
    (c) =>
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.circularNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.summary.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Institutional Communications · COM-01
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Official Decrees & Executive Circulars
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Publish authoritative directives, academic policies, and executive notices across MAFED school community.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setIsDrafting((prev) => !prev)}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#D99B26]" />
            <span>{isDrafting ? 'Cancel Draft' : 'Promulgate New Circular'}</span>
          </Button>
        </div>
      </div>

      {successNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Drafting Panel */}
      {isDrafting && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-md space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-serif font-black text-slate-900">
              Draft Executive Directive (COM-01)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Directives promulgated here carry legal weight within MAFED institutional governance.
            </p>
          </div>

          <form onSubmit={handlePublish} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Circular Title / Subject
              </label>
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Mandatory Midterm Examination Decorum and Proctor Standards"
                required
                className="rounded-xl text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Target Audience Scope
                </label>
                <select
                  value={newAudience}
                  onChange={(e) =>
                    setNewAudience(
                      e.target.value as
                        | 'All School Community'
                        | 'Faculty & Staff'
                        | 'Parents & Guardians'
                        | 'Secondary Scholars'
                    )
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-hidden"
                >
                  <option value="All School Community">All School Community (Omnichannel)</option>
                  <option value="Faculty & Staff">Faculty & Instructional Staff</option>
                  <option value="Parents & Guardians">Parents & Guardians</option>
                  <option value="Secondary Scholars">Secondary Scholars (Grades 9-12)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Summary / Executive Abstract
                </label>
                <Input
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="One-line summary for mobile notification push..."
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Full Directive Text / Official Instructions
              </label>
              <textarea
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                rows={5}
                required
                placeholder="Specify authoritative institutional guidelines, effective dates, and compliance mandates..."
                className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 focus:outline-hidden"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="urgentCheck"
                checked={newIsUrgent}
                onChange={(e) => setNewIsUrgent(e.target.checked)}
                className="rounded border-slate-300 text-[#0C3B2E] focus:ring-[#0C3B2E]"
              />
              <label htmlFor="urgentCheck" className="text-xs font-bold text-slate-700">
                Designate as High-Priority / Immediate Action Notice
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <Button
                type="button"
                onClick={() => setIsDrafting(false)}
                variant="outline"
                className="rounded-xl text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-5 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <Send className="w-3.5 h-3.5 text-[#D99B26]" />
                <span>Promulgate Circular under Director Seal</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search circulars by reference number, title, or keyword..."
          className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
        />
      </div>

      {/* Promulgated Circulars List */}
      <div className="space-y-4">
        {filteredCirculars.map((circ) => (
          <Card
            key={circ.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4 hover:border-slate-300 transition-colors"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                    {circ.circularNumber}
                  </span>
                  {circ.isUrgent && (
                    <span className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      URGENT ACTION
                    </span>
                  )}
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    Audience: {circ.targetAudience}
                  </span>
                </div>
                <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                  {circ.title}
                </h3>
              </div>

              <div className="text-right text-[11px] text-slate-500 shrink-0">
                <span className="block font-semibold text-slate-700">Promulgated: {circ.publishedDate}</span>
                <span className="block text-slate-400">Signatory: {circ.signedBy}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100 leading-relaxed font-sans whitespace-pre-line">
              {circ.content}
            </p>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Signed with Executive Institutional Seal
              </span>
              <span className="font-semibold text-[#0C3B2E]">Permanent MoE Compliance Record</span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
