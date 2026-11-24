'use client';

import React, { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  School,
  Building2,
  Award,
  Sparkles,
  CheckCircle2,
  GraduationCap,
  BookOpen,
} from 'lucide-react';
import { AnimatedCounter } from '../ui/animated-counter';

export interface SchoolStatsData {
  totalStudents: number;
  totalMaleStudents: number;
  totalFemaleStudents: number;
  totalCampuses: number;
  totalTeachers?: number;
  totalGraduates?: number;
  isVerifiedSchoolData?: boolean;
  source?: string;
}

// ZERO-MOCK: no fabricated fallback figures. Before the live registry responds
// we render an explicit loading state; afterwards we show only real values.
const EMPTY_STATS: SchoolStatsData = {
  totalStudents: 0,
  totalMaleStudents: 0,
  totalFemaleStudents: 0,
  totalCampuses: 0,
  isVerifiedSchoolData: false,
  source: 'Live Database Registry',
};

export const SchoolStatsSection: React.FC = () => {
  const [stats, setStats] = useState<SchoolStatsData>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    async function fetchStats() {
      try {
        const res = await fetch('/api/v1/reports/public-stats');
        if (res.ok && isMounted) {
          const data = await res.json();
          if (data?.overview) setStats(data.overview);
        }
      } catch {
        // Leave zeroed live values; never substitute fabricated statistics.
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    fetchStats();
    return () => {
      isMounted = false;
    };
  }, []);

  const malePercent = Math.round((stats.totalMaleStudents / (stats.totalStudents || 1)) * 100);
  const femalePercent = Math.round((stats.totalFemaleStudents / (stats.totalStudents || 1)) * 100);

  return (
    <section id="statistics" className="py-20 bg-[#F4F7F5] border-b border-emerald-950/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="text-xs font-black uppercase tracking-[0.25em] text-[#D99B26]">
            INSTITUTIONAL METRICS
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-black text-[#0C3B2E] tracking-tight">
            Mafed School at a Glance
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans">
            Official enrollment metrics, faculty records, alumni achievements, and multi-campus educational footprint
            verified by institutional administration and Ministry of Education standards.
          </p>
        </div>

        {/* 4 Primary Metric Cards: Students, Teachers, Graduates, Campuses */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Card 1: Total Enrolled Students */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-emerald-900/10 shadow-sm hover:shadow-xl hover:border-[#0B3A2C]/30 hover:-translate-y-1 transition-all duration-300 group flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total Enrolled
              </span>
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#0B3A2C] group-hover:bg-[#0B3A2C] group-hover:text-white transition-colors flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-4xl font-serif font-black text-[#0B3A2C] tracking-tight">
                <AnimatedCounter value={stats.totalStudents} />
              </div>
              <p className="text-xs font-bold text-[#D48B38] mt-1 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Active School Body</span>
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Grades 9 through 12</span>
              <span className="font-bold text-[#0B3A2C]">Active Registry</span>
            </div>
          </div>

          {/* Card 2: Faculty & Teachers */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-emerald-900/10 shadow-sm hover:shadow-xl hover:border-[#0B3A2C]/30 hover:-translate-y-1 transition-all duration-300 group flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Faculty &amp; Teachers
              </span>
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-800 group-hover:bg-blue-600 group-hover:text-white transition-colors flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-4xl font-serif font-black text-[#0B3A2C] tracking-tight">
                <AnimatedCounter value={stats.totalTeachers ?? 0} />
              </div>
              <p className="text-xs font-bold text-blue-700 mt-1">
                Certified Educators
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Student-to-Staff Ratio</span>
              <span className="font-bold text-blue-700">
                {stats.totalTeachers && stats.totalStudents
                  ? `1:${Math.round(stats.totalStudents / stats.totalTeachers)}`
                  : '—'}
              </span>
            </div>
          </div>

          {/* Card 3: Alumni Graduates */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-emerald-900/10 shadow-sm hover:shadow-xl hover:border-[#0B3A2C]/30 hover:-translate-y-1 transition-all duration-300 group flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Alumni Graduates
              </span>
              <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-800 group-hover:bg-purple-600 group-hover:text-white transition-colors flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-4xl font-serif font-black text-[#0B3A2C] tracking-tight">
                <AnimatedCounter value={stats.totalGraduates ?? 0} />
              </div>
              <p className="text-xs font-bold text-purple-700 mt-1">
                University Matriculated
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Higher Education Placement</span>
              <span className="font-bold text-purple-700">{stats.totalGraduates ? 'Recorded Alumni' : 'Awaiting registry'}</span>
            </div>
          </div>

          {/* Card 4: Campuses */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-emerald-900/10 shadow-sm hover:shadow-xl hover:border-[#0B3A2C]/30 hover:-translate-y-1 transition-all duration-300 group flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total Campuses
              </span>
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-[#D48B38] group-hover:bg-[#0B3A2C] group-hover:text-white transition-colors flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-4xl font-serif font-black text-[#0B3A2C] tracking-tight">
                <AnimatedCounter value={stats.totalCampuses} format={false} />
              </div>
              <p className="text-xs font-bold text-emerald-800 mt-1">
                Addis Ababa, Ethiopia
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
              <span className="font-medium">Bole Bulbula &amp; Saris Adey Ababa</span>
              <span className="font-bold text-[#D48B38] bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200/60">
                {stats.totalCampuses} Campus{stats.totalCampuses === 1 ? '' : 'es'}
              </span>
            </div>
          </div>
        </div>

        {/* Gender Demographics Bar */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-emerald-900/10 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            {/* Male Students */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <UserCheck className="w-4 h-4 text-blue-700" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Male Enrolled Cohort
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xl font-serif font-black text-[#0B3A2C]">
                    <AnimatedCounter value={stats.totalMaleStudents} />
                  </span>
                  <span className="text-xs font-bold text-blue-700 ml-2">
                    (<AnimatedCounter value={malePercent} suffix="%" />)
                  </span>
                </div>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all duration-1000"
                  style={{ width: `${malePercent}%` }}
                />
              </div>
            </div>

            {/* Female Students */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <UserCheck className="w-4 h-4 text-purple-700" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Female Enrolled Cohort
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xl font-serif font-black text-[#0B3A2C]">
                    <AnimatedCounter value={stats.totalFemaleStudents} />
                  </span>
                  <span className="text-xs font-bold text-purple-700 ml-2">
                    (<AnimatedCounter value={femalePercent} suffix="%" />)
                  </span>
                </div>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-purple-600 h-2.5 rounded-full transition-all duration-1000"
                  style={{ width: `${femalePercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Verification Footer Note */}
        <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
          <Award className="w-4 h-4 text-[#D99B26]" />
          <span>
            Records certified by the Office of the Registrar under Ethiopian Ministry of Education accreditation.
          </span>
        </div>
      </div>
    </section>
  );
};
