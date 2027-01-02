'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';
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

  const [form, setForm] = useState({ name: '', level: 'PRIMARY' as Level, subcity: '', city: 'Addis Ababa', ownership: '', source: '' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importLevel, setImportLevel] = useState<Level>('PRIMARY');
  const [importSource, setImportSource] = useState('');
  const [resolveChoice, setResolveChoice] = useState<Record<string, string>>({});

  const [debouncedQ, setDebouncedQ] = useState(q);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (levelFilter) qs.set('level', levelFilter);
      if (debouncedQ) qs.set('q', debouncedQ);
      if (includeInactive) qs.set('includeInactive', 'true');
      const [listRes, unlistedRes] = await Promise.all([
        fetch(`/api/v1/admissions/school-references/manage?${qs.toString()}`, { credentials: 'include', cache: 'no-store' }),
        fetch('/api/v1/admissions/school-references/unlisted', { credentials: 'include', cache: 'no-store' }),
      ]);
      const listJson = await listRes.json().catch(() => null);
      const unlistedJson = await unlistedRes.json().catch(() => null);
      if (seq !== loadSeqRef.current) return;
      if (!listRes.ok) throw new Error(extractApiError(listJson, 'Could not load the school list.'));
      setSchools(Array.isArray(listJson?.data) ? listJson.data : []);
      setUnlisted(unlistedRes.ok && Array.isArray(unlistedJson?.data) ? unlistedJson.data : []);
    } catch (err: any) {
      if (seq === loadSeqRef.current) toast.error(err?.message || 'Could not load the school list.');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [levelFilter, debouncedQ, includeInactive]);

  useEffect(() => {
    void load();
  }, [load]);
  // Applicants submitting unlisted school names, or another Registrar's edits, show up without a refresh.
  useRealtimeSync(['admissions', 'registrar'], () => void load());

  const send = async (url: string, method: 'POST' | 'PATCH', body: unknown, okText: string) => {
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      toast.error(extractApiError(json, 'The request failed.'));
      return null;
    }
    toast.success(okText);
    void load(); // confirmed by the server: close the dialog now, the list reloads behind it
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

  /** One school per row (RFC-4180 CSV): "Name, Subcity" (supports quoted commas, escaped quotes, CRLF, optional header). */
  const submitImport = async () => {
    const parsedRows: string[][] = [];
    let currentRow: string[] = [];
    let currentCell = '';
    let inQuotes = false;
    for (let i = 0; i < importText.length; i += 1) {
      const ch = importText[i];
      const next = importText[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentCell += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentCell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',' || ch === ';' || ch === '\t') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        if (currentRow.some(Boolean)) parsedRows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i += 1;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        if (currentRow.some(Boolean)) parsedRows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
    currentRow.push(currentCell.trim());
    if (currentRow.some(Boolean)) parsedRows.push(currentRow);
    const dataRows =
      parsedRows.length > 0 && /^(school\s*)?name$/i.test(parsedRows[0]?.[0] || '')
        ? parsedRows.slice(1)
        : parsedRows;
    const rows = dataRows
      .filter((cols) => Boolean(cols[0]))
      .map((cols) => ({
        name: cols[0],
        subcity: cols[1] || null,
        level: importLevel,
      }));
    if (rows.length === 0) {
      toast.error('Paste at least one school name.');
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
      (d.invalid?.length ? toast.warning : toast.success)(
        `Imported ${d.created} of ${d.received}; ${d.skippedExisting} already listed${
          d.invalid?.length ? `; ${d.invalid.length} invalid (rows ${d.invalid.map((i: any) => i.row).join(', ')})` : ''
        }.`,
      );
      if (!d.invalid?.length) setImportText('');
    }
  };

  return (
    <div className="max-w-6xl mx-auto sm:px-4 sm:py-8 space-y-6 text-xs">
      <div>
        <h1 className="text-2xl font-serif font-bold text-[#0B1843] flex items-center gap-2">
          <Building className="w-6 h-6" /> Previous School List
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 bg-white border-slate-200 space-y-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> {editingId ? 'Edit school' : 'Add a school'}
          </h2>
          <form onSubmit={submitForm} className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="font-semibold block mb-1">Official school name *</label>
              <input aria-label="Official school name" required className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="font-semibold block mb-1">Level *</label>
              <select aria-label="Level" className={inputCls} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as Level })}>
                <option value="PRIMARY">{LEVEL_LABEL.PRIMARY}</option>
                <option value="SECONDARY">{LEVEL_LABEL.SECONDARY}</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Subcity</label>
              <input aria-label="Subcity" className={inputCls} value={form.subcity} onChange={(e) => setForm({ ...form, subcity: e.target.value })} />
            </div>
            <div>
              <label className="font-semibold block mb-1">City</label>
              <input aria-label="City" className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div>
              <label className="font-semibold block mb-1">Ownership</label>
              <select aria-label="Ownership" className={inputCls} value={form.ownership} onChange={(e) => setForm({ ...form, ownership: e.target.value })}>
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
                aria-label="Source of record"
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
            <select aria-label="School level" className={inputCls} value={importLevel} onChange={(e) => setImportLevel(e.target.value as Level)}>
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
          <textarea aria-label="Schools, one per line"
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
                      aria-label="Match to a listed school…"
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
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
              <input className="pl-7 pr-2 py-1.5 rounded-lg border border-slate-300" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select aria-label="All levels" className="p-1.5 rounded-lg border border-slate-300 bg-white" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value as '' | Level)}>
              <option value="">All levels</option>
              <option value="PRIMARY">Primary / junior</option>
              <option value="SECONDARY">High school</option>
            </select>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show inactive
            </label>
            <Button aria-label="Refresh" type="button" variant="outline" onClick={() => void load()}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
        {schools.length === 0 ? (
          <p className="text-slate-500">
            No schools are listed yet. Until the list is filled, applicants use “My school is not listed”.
          </p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="w-full min-w-[640px] text-left">
            <thead className="text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2">Name</th>
                <th>Level</th>
                <th>Subcity</th>
                <th>Source</th>
                <th>Status</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {schools.map((s) => (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="py-2 font-semibold text-slate-900">{s.name}</td>
                  <td className="whitespace-nowrap pr-3">{s.level === 'PRIMARY' ? 'Primary / junior' : 'High school'}</td>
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
          </div>
        )}
      </Card>
    </div>
  );
}
