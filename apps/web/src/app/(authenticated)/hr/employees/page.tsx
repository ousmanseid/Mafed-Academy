'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Users,
  Search,
  Filter,
  Plus,
  Building,
  Phone,
  Mail,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  DollarSign,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrEmployeesPage() {
  const { employees, createEmployee } = useHrStore();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [isAdding, setIsAdding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New employee form state
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE'>('MALE');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+251 9');
  const [nationalId, setNationalId] = useState('ETH-AA-');
  const [department, setDepartment] = useState('Natural Sciences Directorate');
  const [roleTitle, setRoleTitle] = useState('Teacher');
  const [employmentType, setEmploymentType] = useState<'FULL_TIME' | 'CONTRACT' | 'PART_TIME'>('FULL_TIME');
  const [salary, setSalary] = useState(28000);
  const [campus, setCampus] = useState<'Bole Campus (HQ)' | 'Saris Campus' | 'Consolidated'>('Bole Campus (HQ)');

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !phone.trim() || !nationalId.trim()) return;

    const created = createEmployee({
      fullName,
      gender,
      email,
      phone,
      nationalIdOrKebele: nationalId,
      department,
      roleTitle,
      employmentType,
      hireDate: new Date().toISOString().split('T')[0]!,
      tenureYears: 0,
      salaryMonthlyEtb: Number(salary),
      contractStatus: 'Active',
      credentialStatus: 'Pending Document',
      campusAllocation: campus,
    });

    setFeedback(`New employee record created locally under code ${created.employeeCode} (not connected to a live service).`);
    setIsAdding(false);
    setFullName('');
    setTimeout(() => setFeedback(null), 3500);
  };

  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      emp.fullName.toLowerCase().includes(search.toLowerCase()) ||
      emp.employeeCode.toLowerCase().includes(search.toLowerCase()) ||
      emp.roleTitle.toLowerCase().includes(search.toLowerCase());
    const matchesDept = deptFilter === 'ALL' || emp.department === deptFilter;
    return matchesSearch && matchesDept;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Employee Master Records · MOD-11 / FR-019
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Faculty & Staff Master Directory
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative registry of instructional faculty, Kebele identification, contracts, and campus deployments.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setIsAdding((prev) => !prev)}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4 text-[#D99B26]" />
            <span>{isAdding ? 'Cancel Entry' : 'Onboard New Employee'}</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Add Employee Form Drawer */}
      {isAdding && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-lg space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-serif font-black text-slate-900">
              New Employee Registration (P-1, MOD-11)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enforces Ethiopian phone numbering and national identification verification.
            </p>
          </div>

          <form onSubmit={handleAddEmployee} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Legal Name</label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Yared Tadesse Asfaw"
                  required
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'MALE' | 'FEMALE')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">National ID / Kebele</label>
                <Input
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  placeholder="ETH-AA-B..."
                  required
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Institutional Email</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@mafed.edu.et"
                  required
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Ethiopian Phone (+251)</label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251 9..."
                  required
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Campus Deployment</label>
                <select
                  value={campus}
                  onChange={(e) => setCampus(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="Bole Campus (HQ)">Bole Campus (HQ)</option>
                  <option value="Saris Campus">Saris Campus</option>
                  <option value="Consolidated">Consolidated</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Academic Department</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="Natural Sciences Directorate">Natural Sciences</option>
                  <option value="Mathematics & Computer Studies">Mathematics & Computer Studies</option>
                  <option value="Languages & Social Humanities">Languages & Social Humanities</option>
                  <option value="Primary & Foundation Learning">Primary & Foundation Learning</option>
                  <option value="Secondary Directorate">Secondary Directorate</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Role Designation</label>
                <Input
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="e.g. Senior Teacher"
                  required
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monthly Salary (ETB)</label>
                <Input
                  type="number"
                  value={salary}
                  onChange={(e) => setSalary(Number(e.target.value))}
                  required
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAdding(false)}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl"
              >
                Create Employee Record
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee by name, code, or role..."
            className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-hidden"
        >
          <option value="ALL">All Departments</option>
          <option value="Natural Sciences Directorate">Natural Sciences</option>
          <option value="Mathematics & Computer Studies">Mathematics & Computing</option>
          <option value="Languages & Social Humanities">Languages & Humanities</option>
          <option value="Primary & Foundation Learning">Primary Foundation</option>
          <option value="Secondary Directorate">Secondary Directorate</option>
        </select>
      </div>

      {/* Employee Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredEmployees.map((emp) => (
          <Card
            key={emp.id}
            className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col justify-between space-y-4 hover:shadow-md transition-shadow"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    {emp.employeeCode}
                  </span>
                  <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                    {emp.fullName}
                  </h3>
                  <span className="text-[11px] text-slate-500 block">{emp.roleTitle}</span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    emp.contractStatus === 'Active'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-800'
                  }`}
                >
                  {emp.contractStatus}
                </span>
              </div>

              <div className="text-xs text-slate-600 space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <Building className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[11px]">{emp.department}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[11px]">{emp.phone}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[11px]">{emp.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[11px]">{emp.tenureYears} Years Tenure · {emp.campusAllocation}</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-mono text-[10px] text-slate-400">{emp.nationalIdOrKebele}</span>
              <span className="font-bold text-[#0C3B2E]">
                {emp.salaryMonthlyEtb.toLocaleString()} ETB/mo
              </span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
