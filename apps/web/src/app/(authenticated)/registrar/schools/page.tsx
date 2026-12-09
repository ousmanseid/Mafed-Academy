'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Building, Plus, Upload, RefreshCw, Search, Flag, CheckCircle2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { extractApiError } from '@/components/registrar/types';

type Level = 'PRIMARY' | 'SECONDARY';

interface SchoolRow {
  id: string;
  name: string;
  level: Level;
  subcity: string | null;
  city: string | null;
  ownership: string | null;
  source: string | null;
  isActive: boolean;
}

interface UnlistedGroup {
  name: string;
  level: Level;
  applications: Array<{ id: string; applicationNumber: string; gradeLevel: string | null }>;
}

const LEVEL_LABEL: Record<Level, string> = {
  PRIMARY: 'Primary / junior school (Grade 9 applicants)',
  SECONDARY: 'High school (Grades 10–12 applicants)',
};

const inputCls = 'w-full p-2 rounded-lg border border-slate-300 bg-white text-xs';

/**
 * Previous-school reference list (Registrar / Super Admin). Applicants pick their previous school from this
 * list; only real, sourced schools belong here. Names typed through "My school is not listed" are reviewed below.
 */
export default function RegistrarSchoolsPage() {
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [unlisted, setUnlisted] = useState<UnlistedGroup[]>([]);
  const [levelFilter, setLevelFilter] = useState<'' | Level>('');
  const [q, setQ] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({ name: '', level: 'PRIMARY' as Level, subcity: '', city: 'Addis Ababa', ownership: '', source: '' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importLevel, setImportLevel] = useState<Level>('PRIMARY');
  const [importSource, setImportSource] = useState('');
  const [resolveChoice, setResolveChoice] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (levelFilter) qs.set('level', levelFilter);
      if (q.trim()) qs.set('q', q.trim());
      if (includeInactive) qs.set('includeInactive', 'true');
      const [listRes, unlistedRes] = await Promise.all([
        fetch(`/api/v1/admissions/school-references/manage?${qs.toString()}`, { credentials: 'include', cache: 'no-store' }),
        fetch('/api/v1/admissions/school-references/unlisted', { credentials: 'include', cache: 'no-store' }),
      ]);
      const listJson = await listRes.json().catch(() => null);
      const unlistedJson = await unlistedRes.json().catch(() => null);
      if (!listRes.ok) throw new Error(extractApiError(listJson, 'Could not load the school list.'));
      setSchools(Array.isArray(listJson?.data) ? listJson.data : []);
      setUnlisted(unlistedRes.ok && Array.isArray(unlistedJson?.data) ? unlistedJson.data : []);
    } catch (err: any) {
      setNotice({ kind: 'error', text: err?.message || 'Could not load the school list.' });
    } finally {
      setLoading(false);
    }
  }, [levelFilter, q, includeInactive]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async (url: string, method: 'POST' | 'PATCH', body: unknown, okText: string) => {
    setNotice(null);
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      setNotice({ kind: 'error', text: extractApiError(json, 'The request failed.') });
      return null;
    }
    setNotice({ kind: 'ok', text: okText });
    await load();
    return json;
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: form.name,
      level: form.level,
      subcity: form.subcity || null,
      city: form.city || null,
      ownership: form.ownership || null,
      source: form.source || null,
    };
    const ok = editingId
      ? await send(`/api/v1/admissions/school-references/${editingId}`, 'PATCH', payload, `Updated ${form.name}.`)
      : await send('/api/v1/admissions/school-references', 'POST', payload, `Added ${form.name}.`);
    if (ok) {
      setEditingId(null);
      setForm({ name: '', level: form.level, subcity: '', city: form.city, ownership: '', source: form.source });
    }
  };

  /** One school per line: "Name, Subcity" (the subcity is optional). */
  const submitImport = async () => {
    const rows = importText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, subcity] = line.split(/[,;\t]/).map((p) => p.trim());
        return { name, subcity: subcity || null, level: importLevel };
      });
    if (rows.length === 0) {
      setNotice({ kind: 'error', text: 'Paste at least one school name.' });
      return;
    }
    const json = await send(
      '/api/v1/admissions/school-references/import',
      'POST',
      { schools: rows, source: importSource || null },
      'Import finished.',
    );
    if (json?.data) {
      const d = json.data;
      setNotice({
        kind: d.invalid?.length ? 'error' : 'ok',
        text: `Imported ${d.created} of ${d.received}; ${d.skippedExisting} already listed${
          d.invalid?.length ? `; ${d.invalid.length} invalid (rows ${d.invalid.map((i: any) => i.row).join(', ')})` : ''
        }.`,
      });
      if (!d.invalid?.length) setImportText('');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6 text-xs">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#B07D4F]">Registrar · Admission reference data</span>
        <h1 className="text-2xl font-serif font-bold text-[#0B1843] flex items-center gap-2">
          <Building className="w-6 h-6" /> Previous School List
        </h1>
        <p className="text-slate-600 mt-1 max-w-3xl">
          Applicants choose their previous school from this list: Grade 9 applicants see primary / junior schools,
          Grades 10–12 applicants see high schools. Add only real schools from an official or verified source, and
          record that source. Names typed by applicants whose school is not listed appear under review below.
        </p>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border font-semibold ${
            notice.kind === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 bg-white border-slate-200 space-y-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> {editingId ? 'Edit school' : 'Add a school'}
          </h2>
          <form onSubmit={submitForm} className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="font-semibold block mb-1">Official school name *</label>
              <input required className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="font-semibold block mb-1">Level *</label>
              <select className={inputCls} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as Level })}>
                <option value="PRIMARY">{LEVEL_LABEL.PRIMARY}</option>
                <option value="SECONDARY">{LEVEL_LABEL.SECONDARY}</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Subcity</label>
              <input className={inputCls} value={form.subcity} onChange={(e) => setForm({ ...form, subcity: e.target.value })} />
            </div>
            <div>
              <label className="font-semibold block mb-1">City</label>
              <input className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div>
              <label className="font-semibold block mb-1">Ownership</label>
              <select className={inputCls} value={form.ownership} onChange={(e) => setForm({ ...form, ownership: e.target.value })}>
                <option value="">Not recorded</option>
                <option value="Government">Government</option>
                <option value="Private">Private</option>
                <option value="Public">Public</option>
                <option value="Faith-based">Faith-based</option>
                <option value="Community">Community</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Source of record</label>
              <input
                className={inputCls}
                placeholder="e.g. Education Bureau school list 2026"
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
              />
            </div>
            <div className="col-span-2 flex gap-2">
              <Button type="submit" className="bg-[#0B1843] text-white">
                {editingId ? 'Save changes' : 'Add school'}
              </Button>
              {editingId && (
                <Button type="button" variant="outline" onClick={() => setEditingId(null)}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </Card>

        <Card className="p-5 bg-white border-slate-200 space-y-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
            <Upload className="w-4 h-4" /> Import a list
          </h2>
          <p className="text-slate-600">
            Paste one school per line as <code>Name, Subcity</code> (subcity optional). Schools already listed are skipped.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <select className={inputCls} value={importLevel} onChange={(e) => setImportLevel(e.target.value as Level)}>
              <option value="PRIMARY">{LEVEL_LABEL.PRIMARY}</option>
              <option value="SECONDARY">{LEVEL_LABEL.SECONDARY}</option>
            </select>
            <input
              className={inputCls}
              placeholder="Source of the list (required for traceability)"
              value={importSource}
              onChange={(e) => setImportSource(e.target.value)}
            />
          </div>
          <textarea
            className={`${inputCls} h-32 font-mono`}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <Button type="button" className="bg-[#0B1843] text-white" disabled={!importSource.trim()} onClick={() => void submitImport()}>
            Import schools
          </Button>
        </Card>
      </div>

      <Card className="p-5 bg-white border-slate-200 space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
          <Flag className="w-4 h-4 text-amber-600" /> Schools typed by applicants (not listed) — {unlisted.length}
        </h2>
        {unlisted.length === 0 ? (
          <p className="text-slate-500">No typed school names are waiting for review.</p>
        ) : (
          <div className="space-y-2">
            {unlisted.map((g) => {
              const key = `${g.level}|${g.name}`;
              const candidates = schools.filter((s) => s.level === g.level && s.isActive);
              return (
                <div key={key} className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-bold text-slate-900">{g.name}</span>{' '}
                    <span className="text-slate-500">({g.level === 'PRIMARY' ? 'primary' : 'high school'})</span>
                    <span className="block text-[11px] text-slate-600">
                      {g.applications.map((a) => a.applicationNumber).join(', ')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingId(null);
                        setForm({ name: g.name, level: g.level, subcity: '', city: 'Addis Ababa', ownership: '', source: '' });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      Verify &amp; add to list
                    </Button>
                    <select
                      className="p-1.5 rounded-lg border border-slate-300 bg-white"
                      value={resolveChoice[key] || ''}
                      onChange={(e) => setResolveChoice({ ...resolveChoice, [key]: e.target.value })}
                    >
                      <option value="">Match to a listed school…</option>
                      {candidates.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      className="bg-[#0B1843] text-white"
                      disabled={!resolveChoice[key]}
                      onClick={() =>
                        void send(
                          '/api/v1/admissions/school-references/unlisted/resolve',
                          'POST',
                          { name: g.name, level: g.level, schoolReferenceId: resolveChoice[key] },
                          `Linked the applications that typed "${g.name}".`,
                        )
                      }
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Link
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="p-5 bg-white border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-slate-900">Listed schools ({schools.length})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
              <input className="pl-7 pr-2 py-1.5 rounded-lg border border-slate-300" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="p-1.5 rounded-lg border border-slate-300 bg-white" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value as '' | Level)}>
              <option value="">All levels</option>
              <option value="PRIMARY">Primary / junior</option>
              <option value="SECONDARY">High school</option>
            </select>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show inactive
            </label>
            <Button type="button" variant="outline" onClick={() => void load()}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
        {schools.length === 0 ? (
          <p className="text-slate-500">
            No schools are listed yet. Until the list is filled, applicants use “My school is not listed”.
          </p>
        ) : (
          <table className="w-full text-left">
            <thead className="text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2">Name</th>
                <th>Level</th>
                <th>Subcity</th>
                <th>Source</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {schools.map((s) => (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="py-2 font-semibold text-slate-900">{s.name}</td>
                  <td>{s.level === 'PRIMARY' ? 'Primary / junior' : 'High school'}</td>
                  <td>{s.subcity || '—'}</td>
                  <td className="text-slate-500">{s.source || '—'}</td>
                  <td>{s.isActive ? 'Active' : 'Inactive'}</td>
                  <td className="text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      className="font-bold text-[#0B1843] hover:underline cursor-pointer"
                      onClick={() => {
                        setEditingId(s.id);
                        setForm({
                          name: s.name,
                          level: s.level,
                          subcity: s.subcity || '',
                          city: s.city || '',
                          ownership: s.ownership || '',
                          source: s.source || '',
                        });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="font-bold text-slate-600 hover:underline cursor-pointer"
                      onClick={() =>
                        void send(
                          `/api/v1/admissions/school-references/${s.id}`,
                          'PATCH',
                          { isActive: !s.isActive },
                          `${s.name} ${s.isActive ? 'deactivated' : 'activated'}.`,
                        )
                      }
                    >
                      {s.isActive ? 'Deactivate' : 'Activate'}
                    </button>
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
