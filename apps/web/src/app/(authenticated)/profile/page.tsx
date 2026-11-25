'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { UserCheck, ShieldCheck, KeyRound, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function UserProfilePage() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v1/auth/me', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) setUser(data.user);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="py-12 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-stitch-primary" />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-stitch-border pb-4">
        <h1 className="text-2xl font-bold text-slate-900 font-heading">Account Profile &amp; Security</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Server-verified identity record retrieved live from PostgreSQL.
        </p>
      </div>

      <Card className="p-6 bg-white border-stitch-border space-y-4 text-xs">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-stitch-primary text-white flex items-center justify-center font-bold">
              <UserCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{user.name}</h2>
              <p className="text-slate-500 font-mono">@{user.username}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" /> {user.actorCode} · {user.roleTitle}
          </span>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 block uppercase text-[10px] font-bold">Email</span>
            <span className="font-semibold text-slate-800">{user.email || 'Not configured'}</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 block uppercase text-[10px] font-bold">Department</span>
            <span className="font-semibold text-slate-800">{user.department || 'Institutional Staff'}</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 block uppercase text-[10px] font-bold">Account Status</span>
            <span className="font-semibold text-emerald-700">{user.status || 'Active'}</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 block uppercase text-[10px] font-bold">Last Verified Login</span>
            <span className="font-mono text-slate-800">
              {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Active session'}
            </span>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <Link
            href="/change-password"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stitch-primary text-white font-bold text-xs"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Change Account Password</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
