'use client';

import React, { useEffect, useState } from 'react';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import {
  KeyRound,
  Search,
  ShieldAlert,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportPasswordsPage() {
  const { accounts, accountsTotal, accountsLoading: loading, accountsError: error, loadAccounts, issueRecoveryLink } =
    useItSupportStore();
  const [search, setSearch] = useState('');
  // Server-side search across all accounts (debounced); the list is bounded to 200 rows.
  useEffect(() => {
    const t = setTimeout(() => void loadAccounts(search), search ? 300 : 0);
    return () => clearTimeout(t);
  }, [search, loadAccounts]);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = accounts.filter(
    (a) =>
      a.fullName.toLowerCase().includes(search.toLowerCase()) ||
      a.username.toLowerCase().includes(search.toLowerCase()) ||
      a.roleName.toLowerCase().includes(search.toLowerCase()),
  );

  const handleDispatch = async (userId: string) => {
    setSubmittingId(userId);
    setFormError(null);
    try {
      const res = await issueRecoveryLink(userId);
      void loadAccounts(search); // status / must-change flags changed
      setFeedback(
        `${res.username}: ${res.deliveryMessage} (Status: ${res.emailDeliveryStatus})`,
      );
      setTimeout(() => setFeedback(null), 5000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to issue recovery link.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Supervised Account Recovery · SC-05 / ACT-14
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Account Recovery &amp; One-Time Reset Links
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Issue secure hashed one-time recovery tokens. Protected privileged accounts (Super Admin, Director, Auditor) require Super Admin sign-off.
        </p>
      </div>

      {feedback && (
        <div className="bg-[#F2F4FA] border border-[#D4DCF0] rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0B1843]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-400" />
        <Input
          placeholder="Search accounts by username, full name, or role..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 text-xs border-slate-200"
        />
      </div>

      {accountsTotal !== null && accountsTotal > accounts.length && (
        <p className="text-xs text-slate-500">
          Showing {accounts.length} of {accountsTotal} accounts. Search to find a specific account.
        </p>
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && accounts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading institutional directory...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No accounts matched your search.</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">User Account</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Account Status</th>
                <th className="py-3.5 px-5 text-right">Recovery Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((acc) => (
                <tr key={acc.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#0B1843]" />
                      <span>{acc.fullName || acc.username}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      @{acc.username} · {acc.email || 'No email'}
                    </p>
                  </td>
                  <td className="py-3 px-4">{acc.roleName}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        acc.status === 'Locked'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]'
                      }`}
                    >
                      {acc.status} {acc.failedLoginAttempts > 0 ? `(${acc.failedLoginAttempts} fails)` : ''}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right">
                    {acc.isPrivilegedProtected ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded border border-amber-200">
                        <ShieldAlert className="w-3.5 h-3.5" /> SC-05 Protected
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        disabled={submittingId === acc.id}
                        onClick={() => void handleDispatch(acc.id)}
                        className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5 mr-1.5" />
                        {submittingId === acc.id ? 'Sending...' : 'Issue Reset Link'}
                      </Button>
                    )}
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
