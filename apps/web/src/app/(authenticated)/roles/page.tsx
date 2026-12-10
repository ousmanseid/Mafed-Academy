'use client';

import React, { useEffect, useState } from 'react';
import { getActorDisplayName } from '@mafed/shared';
import { Shield, CheckCircle2, Lock, AlertTriangle, Loader2, Save } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';

interface RoleRecord {
  id: string;
  code: string;
  name: string;
  authorityBoundary?: string;
  assignedUsers: number;
  permissions: string[];
}

interface PermissionRecord {
  id: string;
  code: string;
  moduleCode: string;
  description: string;
}

export default function RolesAndPbacMatrixPage() {
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>('');
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMatrix = async (force = false) => {
    if (force || !getCachedSnapshot('/api/v1/superadmin/roles')) setLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/superadmin/roles');
      const { ok, data } = await cachedJsonFetch<any>('/api/v1/superadmin/roles', {
        ttlMs: 15_000,
        force,
      });
      if (ok && Array.isArray(data?.roles)) {
        setRoles(data.roles);
        setPermissions(data.permissions || []);
        const first = data.roles.find((r: RoleRecord) => r.code === selectedCode) || data.roles[0];
        if (first) {
          setSelectedCode(first.code);
          setDraftPerms(first.permissions);
        }
      }
    } catch {
      setNotice({ type: 'err', text: 'Failed to load live PBAC role matrix from PostgreSQL.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatrix();
  }, []);

  const handleSelectRole = (role: RoleRecord) => {
    setSelectedCode(role.code);
    setDraftPerms(role.permissions);
    setNotice(null);
  };

  const togglePerm = (code: string) => {
    setDraftPerms((prev) => (prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code]));
  };

  const handleSavePermissions = async () => {
    if (!selectedCode) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/superadmin/roles/${encodeURIComponent(selectedCode)}/permissions`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ permissions: draftPerms }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotice({ type: 'err', text: data.message || data.error || 'Could not save permissions.' });
        return;
      }
      invalidateClientCache('/api/v1/superadmin/roles');
      setNotice({ type: 'ok', text: `Updated permissions for ${selectedCode} in PostgreSQL and logged to Audit Trail.` });
      await loadMatrix(true);
    } catch {
      setNotice({ type: 'err', text: 'Network error updating permissions.' });
    } finally {
      setSaving(false);
    }
  };

  const selectedRole = roles.find((r) => r.code === selectedCode);

  return (
    <div className="space-y-6">
      <div className="border-b border-stitch-border pb-4">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stitch-primary bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 mb-2">
          <Shield className="w-3.5 h-3.5" /> Super Admin · PBAC Governance
        </span>
        <h1 className="text-2xl font-bold text-slate-900 font-heading">Institutional Roles &amp; Permissions Matrix</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Live database assignment across all 16 institutional roles and 40 granular permissions with BR-030 enforcement.
        </p>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${notice.type === 'ok'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-stitch-primary" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="p-4 bg-white border-stitch-border space-y-2 lg:col-span-1">
            <h2 className="text-xs font-bold uppercase text-slate-500 px-2 pb-2 border-b border-slate-100">
              System Roles ({roles.length})
            </h2>
            <div className="space-y-1 max-h-[560px] overflow-y-auto">
              {roles.map((r) => (
                <button
                  key={r.code}
                  onClick={() => handleSelectRole(r)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-colors flex items-center justify-between cursor-pointer ${r.code === selectedCode
                    ? 'bg-stitch-primary text-white border-stitch-primary'
                    : 'bg-white border-slate-100 hover:bg-slate-50 text-slate-800'
                    }`}
                >
                  <div>
                    <div className="font-bold">{r.name}</div>
                    <div className={`text-[10px] font-mono ${r.code === selectedCode ? 'text-slate-200' : 'text-slate-400'}`}>
                      {getActorDisplayName(r.code, r.name)} · {r.permissions.length} perms
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-black/10">
                    {r.assignedUsers} users
                  </span>
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-6 bg-white border-stitch-border lg:col-span-2 space-y-4">
            {selectedRole && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {selectedRole.name}
                    </h2>
                    {selectedRole.authorityBoundary && (
                      <p className="text-xs text-slate-500 mt-1">{selectedRole.authorityBoundary}</p>
                    )}
                  </div>
                  <Button
                    onClick={handleSavePermissions}
                    disabled={saving}
                    className="bg-stitch-primary text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Permissions'}</span>
                  </Button>
                </div>

                {selectedRole.code === 'ACT-01' && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>BR-030 enforces separation of duties: Academic mark approvals and Fee authorizations cannot be granted to the Super Admin.</span>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-2.5 max-h-[480px] overflow-y-auto pr-1">
                  {permissions.map((perm) => {
                    const checked = draftPerms.includes(perm.code);
                    return (
                      <label
                        key={perm.code}
                        className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 cursor-pointer transition-colors ${checked ? 'bg-emerald-50/50 border-emerald-300' : 'bg-slate-50/50 border-slate-200'
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePerm(perm.code)}
                          className="mt-0.5 accent-[#162A63]"
                        />
                        <div>
                          <div className="font-mono font-bold text-slate-900">{perm.code}</div>
                          <div className="text-[11px] text-slate-500">{perm.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
