'use client';

import React, { useEffect } from 'react';
import Link from '@/components/ui/link';
import { ShieldAlert, RefreshCw, Home } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function AuthenticatedErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Authenticated Route Error Boundary caught error]:', error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6 font-sans">
      <Card className="w-full max-w-md p-8 bg-white border border-slate-200 text-center space-y-6 shadow-xl rounded-2xl">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto shadow-inner">
          <ShieldAlert className="w-7 h-7 text-amber-600" />
        </div>

        <div className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            Application View Notification
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {error?.message ||
              'A display exception occurred while rendering this view. Your session and data are secure.'}
          </p>
          {error?.digest && (
            <p className="text-[10px] font-mono text-slate-500">
              Digest: {error.digest}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-slate-100">
          <Button
            onClick={() => reset()}
            className="w-full sm:w-auto px-6 py-2.5 bg-[#162A63] hover:bg-[#122359] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </Button>
          <Link
            href="/dashboard"
            className="w-full sm:w-auto px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
