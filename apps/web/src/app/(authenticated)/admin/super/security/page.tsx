'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle, Key, Lock, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { extractApiError } from '@/lib/api-error';

interface SecurityStatus {
  checkedAt: string;
  keys: Array<{
    setting: string;
    name: string;
    purpose: string;
    ifMissing: string;
    howToChange: string;
    state: 'Ready' | 'Development value' | 'Missing';
    keyId?: string | null;
    previousKeys?: number;
  }>;
  checks: Array<{ name: string; description: string; passed: boolean }>;
  passwords: { protected: number; waitingForActivation: number; other: number; twoStepSignIn: number };
}

const STATE = {
  Ready: { tone: 'bg-emerald-50 text-emerald-700', icon: CheckCircle, label: 'Ready' },
  'Development value': { tone: 'bg-amber-50 text-amber-800', icon: AlertTriangle, label: 'Replace before real use' },
  Missing: { tone: 'bg-red-50 text-red-700', icon: XCircle, label: 'Not set' },
} as const;

export default function SecurityStatusPage() {
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/superadmin/security-status', { credentials: 'include', cache: 'no-store' });
      if (!res.ok) throw new Error(await extractApiError(res, 'The checks could not be run.'));
      setStatus(await res.json());
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Lock className="w-4 h-4" />
            <span>Security</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Encryption &amp; Keys</h1>
          <p className="text-xs text-slate-500 mt-1">
            Whether passwords, snapshots and signed links are protected, and which secret keys the server has.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Checking…' : 'Check again'}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}
      {!status && loading && <p className="text-xs text-slate-500">Running the checks…</p>}

      {status && (
        <>
          <Card className="bg-white border-stitch-border overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-stitch-gold-700" />
                <span>Checks</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Run on the server at {new Date(status.checkedAt).toLocaleString()}.</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {status.checks.map((c) => (
                <li key={c.name} className="flex items-start justify-between gap-4 p-4 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{c.name}</p>
                    <p className="text-slate-600 mt-0.5">{c.description}</p>
                  </div>
                  <Pill tone={c.passed ? STATE.Ready.tone : STATE.Missing.tone} icon={c.passed ? CheckCircle : XCircle}>
                    {c.passed ? 'Works' : 'Does not work'}
                  </Pill>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4 bg-white border-stitch-border text-xs text-slate-700">
            <h3 className="text-sm font-bold text-slate-900">Accounts</h3>
            <p className="mt-1">
              {status.passwords.protected.toLocaleString()} accounts have a protected password.{' '}
              {status.passwords.waitingForActivation.toLocaleString()} have not chosen one yet.{' '}
              {status.passwords.other > 0 && (
                <strong className="text-red-700">
                  {status.passwords.other.toLocaleString()} have a password in an unknown form and cannot sign in until it is reset.
                </strong>
              )}
            </p>
            <p className="mt-1">
              {status.passwords.twoStepSignIn > 0
                ? `${status.passwords.twoStepSignIn.toLocaleString()} accounts are marked for two-step sign-in, which this system does not offer yet. They cannot finish signing in.`
                : 'Two-step sign-in is not offered by this system yet.'}
            </p>
          </Card>

          <Card className="bg-white border-stitch-border overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Key className="w-4 h-4 text-stitch-gold-700" />
                <span>Secret keys</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Keys are kept in the server&apos;s settings and are never shown here. The person who runs the server changes them there and restarts it.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                    <th className="p-3.5">Used for</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">How to change it</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {status.keys.map((k) => {
                    const state = STATE[k.state];
                    return (
                      <tr key={k.setting} className="align-top">
                        <td className="p-3.5">
                          <div className="font-bold text-slate-900">{k.name}</div>
                          <div className="text-slate-600">{k.purpose}</div>
                          <div className="mt-0.5 text-[10px] text-slate-500">Server setting: {k.setting}</div>
                        </td>
                        <td className="p-3.5">
                          <Pill tone={state.tone} icon={state.icon}>
                            {state.label}
                          </Pill>
                          {k.state === 'Missing' && <p className="mt-1 text-[11px] text-slate-600">{k.ifMissing}</p>}
                          {k.keyId && (
                            <p className="mt-1 text-[11px] text-slate-600">
                              Key {k.keyId}
                              {k.previousKeys ? `, and ${k.previousKeys} earlier for old snapshots` : ''}
                            </p>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-700 max-w-md">{k.howToChange}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function Pill({ tone, icon: Icon, children }: { tone: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${tone}`}>
      <Icon className="w-3 h-3" />
      {children}
    </span>
  );
}
