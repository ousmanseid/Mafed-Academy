'use client';

import React, { useState } from 'react';
import { Users, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';

export default function SectionCapacityRosterPage() {
  const { sections, facilities, loadError, isLoaded } = useAdminStore();
  const [selectedGrade, setSelectedGrade] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const roomById = new Map(facilities.map((f) => [f.id, f.roomCode]));
  const grades = Array.from(
    new Map(sections.map((s) => [s.gradeName, s.gradeNumber ?? 0])).entries(),
  )
    .filter(([name]) => !!name)
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);

  const query = searchTerm.toLowerCase();
  const filteredSections = sections.filter((s) => {
    const room = (s.classroomId && roomById.get(s.classroomId)) || '';
    const matchesGrade = selectedGrade === 'ALL' || s.gradeName === selectedGrade;
    const matchesSearch =
      s.name.toLowerCase().includes(query) || s.gradeName.toLowerCase().includes(query) || room.toLowerCase().includes(query);
    return matchesGrade && matchesSearch;
  });

  const totalStudents = filteredSections.reduce((acc, s) => acc + s.occupied, 0);
  const totalCapacity = filteredSections.reduce((acc, s) => acc + s.capacity, 0);
  const totalSections = filteredSections.length;
  const avgClassSize = totalSections ? (totalStudents / totalSections).toFixed(1) : '—';
  const roomsAssigned = filteredSections.filter((s) => !!s.classroomId).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Users className="w-4 h-4" />
          <span>MOD-03 · Class Sections & Room Assignments</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Section Capacity & Rosters</h1>
        <p className="text-xs text-slate-500 mt-1">Active sections with their capacity, active enrollments and assigned room</p>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Sections</span>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 font-heading">{totalSections}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Enrolled / Capacity</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-primary font-heading">
            {totalStudents} / {totalCapacity}
          </div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Average Class Size</span>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 font-heading">{avgClassSize}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Rooms Assigned</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-gold-700 font-heading">
            {roomsAssigned} / {totalSections}
          </div>
        </Card>
      </div>

      {/* Search and Filters */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by section, grade or room..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <select
          value={selectedGrade}
          onChange={(e) => setSelectedGrade(e.target.value)}
          className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
        >
          <option value="ALL">All grades</option>
          {grades.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </Card>

      {/* Sections Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Section</th>
                <th className="p-3.5">Grade</th>
                <th className="p-3.5">Stream</th>
                <th className="p-3.5">Academic Year</th>
                <th className="p-3.5 text-center">Enrolled / Capacity</th>
                <th className="p-3.5">Room</th>
                <th className="p-3.5 text-right">Load</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSections.map((s) => {
                const ratio = s.capacity > 0 ? s.occupied / s.capacity : 0;
                const room = s.classroomId ? roomById.get(s.classroomId) : undefined;
                return (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-bold font-mono text-slate-900">{s.name || '—'}</td>
                    <td className="p-3.5 text-slate-700">{s.gradeName || '—'}</td>
                    <td className="p-3.5 text-slate-700">{s.streamName || '—'}</td>
                    <td className="p-3.5 text-slate-700">{s.academicYear || '—'}</td>
                    <td className="p-3.5 text-center font-mono font-bold">
                      <span className="text-stitch-primary">{s.occupied}</span> /{' '}
                      <span className="text-slate-400">{s.capacity}</span>
                    </td>
                    <td className="p-3.5 font-mono text-slate-700">{room || (s.classroomId ? 'Assigned' : '—')}</td>
                    <td className="p-3.5 text-right">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          ratio >= 1
                            ? 'bg-red-100 text-red-800'
                            : ratio >= 0.9
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {s.capacity > 0 ? `${Math.round(ratio * 100)}%` : '—'}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {isLoaded && filteredSections.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-slate-500">
                    No active sections match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
