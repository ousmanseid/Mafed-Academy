'use client';

import React, { useState } from 'react';
import {
  Users,
  Layers,
  Building,
  CheckCircle,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';

interface GradeSectionMasterRow {
  sectionCode: string;
  gradeLevel: string;
  stream: string;
  homeroomTeacher: string;
  enrolledStudents: number;
  maxCapacity: number;
  assignedRoom: string;
  status: 'OPTIMAL' | 'NEAR_CAPACITY';
}

// ZERO-MOCK: fabricated section roster removed; live data hydration pending.
const MASTER_SECTIONS: GradeSectionMasterRow[] = [];

export default function SectionCapacityRosterPage() {
  const [selectedGrade, setSelectedGrade] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredSections = MASTER_SECTIONS.filter((s) => {
    const matchesGrade = selectedGrade === 'ALL' || s.gradeLevel === selectedGrade;
    const matchesSearch =
      s.sectionCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.homeroomTeacher.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.assignedRoom.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesGrade && matchesSearch;
  });

  const totalStudents = filteredSections.reduce((acc, curr) => acc + curr.enrolledStudents, 0);
  // ZERO-MOCK: all metrics derived from the live roster (empty until hydrated).
  const totalSections = filteredSections.length;
  const avgClassSize = totalSections
    ? (totalStudents / totalSections).toFixed(1)
    : '0.0';
  const roomsAssigned = filteredSections.filter((s) => !!s.assignedRoom).length;
  const roomUtilization = totalSections
    ? Math.round((roomsAssigned / totalSections) * 100)
    : 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Users className="w-4 h-4" />
          <span>MOD-03 · Master Class Section Roster & Room Architecture</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Section Capacity Controls & Homeroom Allocations
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Enrollment quotas, classroom capacity caps, and homeroom faculty coordination across active sections
        </p>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Sections</span>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 font-heading">{totalSections} Sections</div>
          <div className="text-[11px] text-slate-500 mt-0.5">From the live section registry</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Filtered Enrollment</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-primary font-heading">{totalStudents} Students</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Across active filtered view</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Average Class Size</span>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 font-heading">{avgClassSize} Students</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Computed from enrolled students</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Room Utilization</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-gold-700 font-heading">{roomUtilization}%</div>
          <div className="text-[11px] text-slate-500 mt-0.5">{roomsAssigned} of {totalSections} rooms assigned</div>
        </Card>
      </div>

      {/* Search and Filters */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by section, teacher, or room..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
          >
            <option value="ALL">All Grade Levels</option>
            <option value="Grade 12">Grade 12 Cohort</option>
            <option value="Grade 11">Grade 11 Cohort</option>
            <option value="Grade 10">Grade 10 Cohort</option>
            <option value="Grade 9">Grade 9 Cohort</option>
          </select>
        </div>
      </Card>

      {/* Sections Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Section</th>
                <th className="p-3.5">Grade Level</th>
                <th className="p-3.5">Stream Curriculum</th>
                <th className="p-3.5">Homeroom Advisor</th>
                <th className="p-3.5 text-center">Roster / Cap</th>
                <th className="p-3.5">Room Location</th>
                <th className="p-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSections.map((s) => (
                <tr key={s.sectionCode} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-bold font-mono text-slate-900">{s.sectionCode}</td>
                  <td className="p-3.5 text-slate-700">{s.gradeLevel}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800">
                      {s.stream}
                    </span>
                  </td>
                  <td className="p-3.5 font-bold text-slate-800">{s.homeroomTeacher}</td>
                  <td className="p-3.5 text-center font-mono font-bold">
                    <span className="text-stitch-primary">{s.enrolledStudents}</span> / <span className="text-slate-400">{s.maxCapacity}</span>
                  </td>
                  <td className="p-3.5 font-mono text-slate-700">{s.assignedRoom}</td>
                  <td className="p-3.5 text-right">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        s.status === 'OPTIMAL'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
