'use client';

import React, { useState } from 'react';
import {
  Users,
  Search,
  Filter,
  GraduationCap,
  Award,
  CheckCircle2,
  Calendar,
  Building2,
  Mail,
  Phone,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface FacultyMember {
  id: string;
  staffId: string;
  fullName: string;
  department: string;
  role: string;
  degree: string;
  tenureYears: number;
  campus: 'Bole Campus (HQ)' | 'Saris Campus';
  email: string;
  phone: string;
  status: 'Active' | 'On Sabbatical' | 'Pending Review';
}

const INITIAL_FACULTY: FacultyMember[] = [
  {
    id: 'fac-01',
    staffId: 'STF-DEP-0021',
    fullName: 'Samuel Mengistu Wolde',
    department: 'Natural Sciences Directorate',
    role: 'Department Head & Senior Physics Lecturer',
    degree: 'M.Sc. in Applied Physics (AAU)',
    tenureYears: 7,
    campus: 'Bole Campus (HQ)',
    email: 'dept.science@mafed.edu.et',
    phone: '+251 91 123 4567',
    status: 'Active',
  },
  {
    id: 'fac-02',
    staffId: 'STF-GRD-0034',
    fullName: 'Bethlehem Assefa Tefera',
    department: 'Secondary Directorate',
    role: 'Head of Grade & Senior English Faculty',
    degree: 'M.A. in English Literature & Pedagogy',
    tenureYears: 5,
    campus: 'Bole Campus (HQ)',
    email: 'grade.head@mafed.edu.et',
    phone: '+251 91 234 5678',
    status: 'Active',
  },
  {
    id: 'fac-03',
    staffId: 'STF-DEP-0045',
    fullName: 'Mulugeta Bekele',
    department: 'Mathematics & Computer Studies',
    role: 'Department Head & Advanced Calculus Lead',
    degree: 'M.Sc. in Mathematical Modeling',
    tenureYears: 6,
    campus: 'Bole Campus (HQ)',
    email: 'mulugeta.bekele@mafed.edu.et',
    phone: '+251 91 345 6789',
    status: 'Active',
  },
  {
    id: 'fac-04',
    staffId: 'STF-DEP-0056',
    fullName: 'Aster Desta',
    department: 'Languages & Social Humanities',
    role: 'Department Head & Amharic Literature Lead',
    degree: 'M.A. in Linguistics & Ethiopian Studies',
    tenureYears: 8,
    campus: 'Bole Campus (HQ)',
    email: 'aster.desta@mafed.edu.et',
    phone: '+251 91 456 7890',
    status: 'Active',
  },
  {
    id: 'fac-05',
    staffId: 'STF-FAC-0014',
    fullName: 'Kidanemariam Tesfaye',
    department: 'Natural Sciences Directorate',
    role: 'Senior Chemistry Lecturer',
    degree: 'M.Sc. in Organic Chemistry',
    tenureYears: 9,
    campus: 'Bole Campus (HQ)',
    email: 'kidanemariam.tesfaye@mafed.edu.et',
    phone: '+251 91 567 8901',
    status: 'On Sabbatical',
  },
  {
    id: 'fac-06',
    staffId: 'STF-FAC-0062',
    fullName: 'Tigist Hailu',
    department: 'Primary & Foundation Learning',
    role: 'Primary Academic Lead',
    degree: 'B.Ed. in Elementary Education',
    tenureYears: 4,
    campus: 'Saris Campus',
    email: 'tigist.hailu@mafed.edu.et',
    phone: '+251 91 678 9012',
    status: 'Active',
  },
];

export default function DirectorFacultyPage() {
  const [faculty, setFaculty] = useState<FacultyMember[]>(INITIAL_FACULTY);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');

  const filteredFaculty = faculty.filter((member) => {
    const matchesSearch =
      member.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      member.staffId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      member.role.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = selectedDept === 'ALL' || member.department === selectedDept;
    return matchesSearch && matchesDept;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Faculty Governance & Staff Directory · MOD-04 / FR-007
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Instructional Faculty & Leadership Roster
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative faculty governance registry detailing academic credentials, tenure, and department allocations.
          </p>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Instructional Faculty
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">78 Appointed</p>
          <span className="text-[11px] text-emerald-700 font-bold mt-1 inline-block">
            100% MoE Certified
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Average Institutional Tenure
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">6.2 Years</p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            High Faculty Retention Rate (94%)
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Advanced Degrees (M.Sc. / Ph.D.)
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">82% of Faculty</p>
          <span className="text-[11px] text-blue-700 font-bold mt-1 inline-block">
            Cambridge IGCSE Qualified
          </span>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search faculty by name, Staff ID, or role..."
            className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
          />
        </div>

        <select
          value={selectedDept}
          onChange={(e) => setSelectedDept(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-hidden"
        >
          <option value="ALL">All Departments</option>
          <option value="Natural Sciences Directorate">Natural Sciences</option>
          <option value="Mathematics & Computer Studies">Mathematics & Computing</option>
          <option value="Languages & Social Humanities">Languages & Humanities</option>
          <option value="Secondary Directorate">Secondary Directorate</option>
          <option value="Primary & Foundation Learning">Primary & Foundation</option>
        </select>
      </div>

      {/* Faculty Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredFaculty.map((member) => (
          <Card
            key={member.id}
            className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col justify-between space-y-4 hover:shadow-md transition-shadow"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{member.fullName}</h3>
                  <span className="text-[11px] font-semibold text-[#0C3B2E] block mt-0.5">
                    {member.role}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    member.status === 'Active'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {member.status}
                </span>
              </div>

              <div className="text-xs text-slate-600 space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-[11px] text-slate-700">{member.degree}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-[11px] text-slate-700">{member.department}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-[11px] text-slate-700">{member.tenureYears} Years Tenure · {member.campus}</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-mono text-slate-400">{member.staffId}</span>
              <a
                href={`mailto:${member.email}`}
                className="text-[#0C3B2E] font-bold hover:underline flex items-center gap-1"
              >
                <Mail className="w-3 h-3" />
                Contact
              </a>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
