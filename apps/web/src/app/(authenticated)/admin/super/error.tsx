'use client';

import React, { useEffect } from 'react';
import Link from '@/components/ui/link';
import { RefreshCw, Home, ShieldAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function SuperAdminErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[SuperAdmin Error Boundary caught error]:', error);
  }, [error]);

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6 font-sans">
      <Card className="p-8 bg-white border border-rose-200 text-center space-y-6 shadow-xl rounded-2xl">
        <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto shadow-inner">
          <ShieldAlert className="w-7 h-7 text-rose-600" />
        </div>

        <div className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            Something went wrong
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
            {error?.message ||
              'This page could not be shown. No records were changed by this error.'}
          </p>
          {error?.digest && (
            <details className="text-[10px] font-mono text-slate-500">
              <summary className="cursor-pointer">Support reference</summary>
              {error.digest}
            </details>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-slate-100">
          <Button
            onClick={() => reset()}
            className="w-full sm:w-auto px-6 py-2.5 bg-[#162A63] hover:bg-[#122359] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload Console</span>
          </Button>
          <Link
            href="/dashboard"
            className="w-full sm:w-auto px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
