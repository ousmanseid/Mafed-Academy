'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, ShieldAlert } from 'lucide-react';
import Link from 'next/link';

/**
 * Single-Role Portal Router
 * Cross-actor portal switching is permanently disabled. Authenticated users
 * are automatically directed to their server-assigned institutional console.
 */
export default function DashboardRedirectPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/v1/auth/me', { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) {
          router.replace('/login');
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!data?.user) return;
        if (data.user.mustChangePassword) {
          router.replace('/change-password');
          return;
        }
        const target = data.user.dashboardUrl;
        if (target && target !== '/dashboard') {
          router.replace(target);
        } else {
          setError('No institutional workspace is mapped for your role.');
        }
      })
      .catch(() => setError('Unable to verify session with authentication service.'));
  }, [router]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-600 p-6">
      {error ? (
        <div className="max-w-md text-center space-y-3 bg-white border border-slate-200 rounded-2xl p-6">
          <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
          <p className="text-sm font-bold text-slate-900">Workspace Resolution Error</p>
          <p className="text-xs text-slate-500">{error}</p>
          <Link href="/login" className="inline-block px-4 py-2 rounded-xl bg-[#144D3D] text-white text-xs font-bold">
            Return to Sign In
          </Link>
        </div>
      ) : (
        <>
          <Loader2 className="w-7 h-7 animate-spin text-[#144D3D]" />
          <p className="text-xs font-semibold">Directing you to your authorized institutional workspace...</p>
        </>
      )}
    </div>
  );
}
