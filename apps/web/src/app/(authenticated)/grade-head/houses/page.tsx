'use client';

import React, { useState } from 'react';
import {
  Award,
  Plus,
  Minus,
  Sparkles,
  Trophy,
  Users,
  CheckCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';

export default function HousePointsPrefectsPage() {
  const { houses, awardHousePoints } = useGradeHeadStore();
  const [selectedHouse, setSelectedHouse] = useState<string>('hse-abay');
  const [pointsDelta, setPointsDelta] = useState<number>(20);
  const [awardReason, setAwardReason] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);

  const handleAwardPoints = (delta: number) => {
    if (!awardReason) return;
    awardHousePoints(selectedHouse, delta, awardReason);
    setNotice(`Points recorded locally for the house (not connected to a live service).`);
    setAwardReason('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Award className="w-4 h-4" />
          <span>MOD-13 · Student Leadership, Prefect Council & House System</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          MAFED Academy House Championship & Prefect Leadership
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Pastoral house points governance, inter-house academic competitions, and Grade 11 council prefects
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* House Championship Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {houses.map((house) => (
          <Card
            key={house.houseId}
            className="p-5 bg-white border-stitch-border relative overflow-hidden"
          >
            <div
              className="absolute top-0 left-0 right-0 h-1.5"
              style={{ backgroundColor: house.colorHex }}
            />
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">House {house.houseName}</span>
              <Trophy className="w-4 h-4 text-stitch-gold-700" />
            </div>
            <div className="mt-2">
              <span className="text-3xl font-extrabold text-slate-900 font-heading">
                {house.totalPoints}
              </span>
              <span className="text-xs text-slate-400 ml-1">pts</span>
            </div>
            <p className="text-[11px] text-slate-500 italic mt-1">"{house.motto}"</p>
            <div className="mt-3 pt-3 border-t border-slate-100 text-[11px] space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Prefect Lead:</span>
                <span className="font-bold text-slate-700">{house.prefectLead}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">G11 Points:</span>
                <span className="font-bold text-stitch-primary">{house.grade11Points} pts</span>
              </div>
            </div>
            <div className="mt-2 p-2 rounded bg-slate-50 text-[10px] text-slate-600 border border-slate-100">
              <strong>Latest:</strong> {house.recentMerit}
            </div>
          </Card>
        ))}
      </div>

      {/* Award Merit / Demerit Panel */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
          <Award className="w-4 h-4 text-stitch-gold-700" />
          <span>Award Pastoral House Points or Demerits (MOD-13)</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Select House</label>
            <select
              value={selectedHouse}
              onChange={(e) => setSelectedHouse(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
            >
              {houses.map((h) => (
                <option key={h.houseId} value={h.houseId}>
                  House {h.houseName} (Current: {h.totalPoints} pts)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Point Value</label>
            <input
              type="number"
              min={5}
              max={100}
              step={5}
              value={pointsDelta}
              onChange={(e) => setPointsDelta(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Reason / Citation *</label>
            <input
              type="text"
              value={awardReason}
              onChange={(e) => setAwardReason(e.target.value)}
              placeholder="e.g. Science Fair 1st place, Peer tutoring leadership"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleAwardPoints(-Math.abs(pointsDelta))}
            disabled={!awardReason}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-bold hover:bg-red-100 disabled:opacity-50"
          >
            <Minus className="w-3.5 h-3.5" />
            <span>Deduct Demerit</span>
          </button>
          <button
            type="button"
            onClick={() => handleAwardPoints(Math.abs(pointsDelta))}
            disabled={!awardReason}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Award Merit Points</span>
          </button>
        </div>
      </Card>
    </div>
  );
}
