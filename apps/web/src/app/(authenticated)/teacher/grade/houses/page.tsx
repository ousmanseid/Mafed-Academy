'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { Award, Plus, ArrowLeft, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TeacherGradeHousesPage() {
  const { houses, loading, error, awardHouseRecord } = useGradeHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [houseName, setHouseName] = useState('Abay House');
  const [category, setCategory] = useState('Conduct');
  const [points, setPoints] = useState(10);
  const [prefectTitle, setPrefectTitle] = useState('');
  const [reason, setReason] = useState('');

  const handleAward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!houseName.trim() || !reason.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await awardHouseRecord({
        houseName: houseName.trim(),
        category,
        points: Number(points),
        prefectTitle: prefectTitle.trim() || undefined,
        reason: reason.trim(),
      });
      setFeedback('House recognition & points persisted to PostgreSQL.');
      setIsAdding(false);
      setReason('');
      setPrefectTitle('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save house record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link href="/teacher/grade" className="text-xs font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 mb-2">
            <ArrowLeft className="w-3.5 h-3.5" /> Grade Cohort Overview
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
            House Points &amp; Prefect Appointments
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Co-curricular recognition, inter-house competition points, and student leadership citations in your grade.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isAdding ? 'Cancel' : 'Award House Points'}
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

      {isAdding && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleAward} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">House</label>
              <Input value={houseName} onChange={(e) => setHouseName(e.target.value)} required />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="Conduct">Conduct</option>
                <option value="Academic">Academic</option>
                <option value="Sports">Sports</option>
                <option value="Service">Service</option>
                <option value="Prefect">Prefect Appointment</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Points</label>
              <Input type="number" value={points} onChange={(e) => setPoints(Number(e.target.value))} required />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Prefect Title (Optional)</label>
              <Input value={prefectTitle} onChange={(e) => setPrefectTitle(e.target.value)} placeholder="e.g., Grade House Captain" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Citation Reason</label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Achievement or leadership service details..." required />
            </div>
            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Recording...' : 'Record Citation'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && houses.records.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading house leaderboard...</span>
        </Card>
      ) : (
        <>
          {houses.leaderboard.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {houses.leaderboard.map((item) => (
                <Card key={item.houseName} className="p-5 bg-white border-slate-200 shadow-sm">
                  <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#D99B26]" />
                    <span>{item.houseName}</span>
                  </p>
                  <p className="text-2xl font-serif font-black text-[#0C3B2E] mt-1">{item.totalPoints} pts</p>
                </Card>
              ))}
            </div>
          )}

          <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-3">
            <h2 className="text-base font-bold text-slate-900">Recent House &amp; Prefect Citations</h2>
            {houses.records.length === 0 ? (
              <p className="text-xs text-slate-500">No house citations recorded yet in this grade.</p>
            ) : (
              <div className="space-y-2">
                {houses.records.map((r) => (
                  <div key={r.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-slate-900">{r.houseName}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="text-[#0C3B2E] font-bold">{r.category}</span>
                      {r.prefectTitle && <span className="ml-2 text-amber-700 font-bold">({r.prefectTitle})</span>}
                      <p className="text-slate-600 mt-0.5">{r.reason}</p>
                    </div>
                    <span className="font-mono font-bold text-[#0C3B2E] shrink-0">+{r.points} pts</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
