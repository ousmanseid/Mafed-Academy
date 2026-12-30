'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { AlertTriangle, RefreshCw, ArrowRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function AccountActivationErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#F3F5F9] flex flex-col justify-center items-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-amber-500 text-white flex items-center justify-center mx-auto shadow-md">
            <AlertTriangle className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-serif font-black text-[#162A63] tracking-tight">MAFED Academy</h1>
          <p className="text-xs text-slate-500 font-medium">Account Activation Service</p>
        </div>

        <Card className="p-8 bg-white border border-amber-200 text-center space-y-5 shadow-xl rounded-3xl">
          <div className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">An unexpected error occurred</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {error?.message || 'We encountered an issue processing your activation request. Your account state is safe.'}
            </p>
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
            <Button
              onClick={() => reset()}
              className="w-full py-3 bg-[#162A63] hover:bg-[#122359] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Activation</span>
            </Button>
            <Link
              href="/login"
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5"
            >
              <span>Return to Login</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
