'use client';

import React, { useState, useEffect } from 'react';
import { readable } from '@/lib/display-text';
import { useHrStore } from '@/lib/use-hr-store';
import {
  ShieldCheck,
  Award,
  CheckCircle2,
  Clock,
  Plus,
  Download,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrCredentialsPage() {
  const {
    credentials,
    employees,
    loading,
    error,
    createCredential,
    verifyCredential,
  } = useHrStore();

  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [qualificationName, setQualificationName] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [graduationYear, setGraduationYear] = useState(new Date().getFullYear());
  const [moeEquivalenceCertified, setMoeEquivalenceCertified] = useState(true);
  const [certificateFile, setCertificateFile] = useState<File | null>(null);

  useEffect(() => {
    if (!employeeId && employees.length > 0) {
      setEmployeeId(employees[0]!.id);
    }
  }, [employees, employeeId]);

  const handleAddCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !qualificationName.trim() || !institutionName.trim()) return;

    setSubmitting(true);
    try {
      await createCredential({
        employeeId,
        qualificationName: qualificationName.trim(),
        institutionName: institutionName.trim(),
        graduationYear: Number(graduationYear),
        moeEquivalenceCertified,
        certificateFile,
      });
      toast.success('Academic credential recorded.');
      setIsAdding(false);
      setQualificationName('');
      setInstitutionName('');
      setCertificateFile(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save employee credential.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (credId: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await verifyCredential(credId, true);
      toast.success('Pedagogical credential verified.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to verify credential.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', institution: '' });
  const { search, status, institution } = filters.applied;
  const visible = credentials.filter(
    (c) =>
      matchesSearch(search, c.employeeName, c.employeeCode, c.qualificationName, c.graduationYear) &&
      (!status || c.status === status) &&
      (!institution || c.institutionName === institution),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Academic Compliance &amp; Licensing
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Faculty Pedagogical &amp; MoE Credentials
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Audit teaching licenses, Ministry of Education degree equivalences, and uploaded academic certificates.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4 text-[#B07D4F]" />
          <span>{isAdding ? 'Cancel' : 'Register Credential'}</span>
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Add Credential Form */}
      {isAdding && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#0B1843]" />
            <span>Register Faculty Qualification &amp; Certificate</span>
          </h2>
          <form onSubmit={handleAddCredential} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Staff Member</label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Qualification / Degree</label>
              <Input
                placeholder="e.g., M.Sc. in Applied Mathematics"
                value={qualificationName}
                onChange={(e) => setQualificationName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Awarding Institution</label>
              <Input
                placeholder="e.g., Addis Ababa University"
                value={institutionName}
                onChange={(e) => setInstitutionName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Graduation Year</label>
              <Input
                type="number"
                min={1960}
                max={2035}
                value={graduationYear}
                onChange={(e) => setGraduationYear(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Certificate Document (PDF/JPG/PNG)</label>
              <Input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={(e) => setCertificateFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input
                id="moe-cert"
                type="checkbox"
                checked={moeEquivalenceCertified}
                onChange={(e) => setMoeEquivalenceCertified(e.target.checked)}
                className="rounded border-slate-300"
              />
              <label htmlFor="moe-cert" className="text-xs font-medium text-slate-700">
                MoE Equivalence Certified
              </label>
            </div>
            <div className="md:col-span-2 lg:col-span-3 flex justify-end">
              <Button
                type="submit"
                disabled={submitting || !employeeId}
                className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold px-6 rounded-xl cursor-pointer"
              >
                {submitting ? 'Uploading & Saving...' : 'Save Credential'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {credentials.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Name, code or qualification' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(credentials, (c) => c.status, readable) },
            { id: 'institution', type: 'select', label: 'Institution', allLabel: 'All institutions', options: optionsFrom(credentials, (c) => c.institutionName) },
          ]}
        />
      )}

      {/* Credentials Table */}
      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && credentials.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading faculty credentials...</span>
          </div>
        ) : credentials.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No academic credentials have been registered yet.
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Faculty Member</th>
                <th className="py-3.5 px-4">Qualification</th>
                <th className="py-3.5 px-4">Institution &amp; Year</th>
                <th className="py-3.5 px-4">MoE License Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visible.map((cred) => (
                <tr key={cred.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-4 px-5 font-bold text-slate-900">
                    <div>{cred.employeeName}</div>
                    <div className="text-[11px] font-mono text-slate-400">{cred.employeeCode}</div>
                  </td>
                  <td className="py-4 px-4 font-bold text-[#0B1843]">
                    <div className="flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-[#B07D4F]" />
                      <span>{cred.qualificationName}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 text-slate-600">
                    {cred.institutionName} ({cred.graduationYear})
                  </td>
                  <td className="py-4 px-4">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                        cred.status === 'Verified'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {cred.status === 'Verified' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {readable(cred.status)}
                    </span>
                  </td>
                  <td className="py-4 px-5 text-right">
                    <div className="inline-flex items-center gap-2">
                      {cred.downloadUrl && (
                        <a
                          href={cred.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Certificate</span>
                        </a>
                      )}
                      {cred.status === 'Pending Verification' ? (
                        <Button
                          onClick={() => handleVerify(cred.id)}
                          disabled={submitting}
                          size="sm"
                          className="bg-[#0B1843] hover:bg-[#0B1843]/90 text-white text-xs font-bold cursor-pointer"
                        >
                          Verify Certificate
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-medium inline-flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Compliant
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
