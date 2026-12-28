import React from 'react';
import type { Metadata } from 'next';
import './globals.css';
import { fontVariables } from './fonts';
import { DataLoadAlert } from '@/components/ui/data-load-alert';
import { ClientSecurityBootstrap } from '@/components/ui/client-security-bootstrap';
import { WebVitalsReporter } from '@/components/ui/web-vitals-reporter';
import { ConnectionRecoveryBoundary } from '@/components/ui/connection-recovery-boundary';
import { Toaster } from '@/components/ui/toaster';

export const metadata: Metadata = {
  title: 'MAFED Academy — School Management Information System (SMIS)',
  description:
    'MAFED Academy delivers world-class accredited secondary education (Grades 9-12) in Addis Ababa, Ethiopia.',
  icons: {
    icon: '/images/mafed-crest.png',
    shortcut: '/favicon.ico',
    apple: '/images/mafed-crest.png',
  },
  keywords: [
    'MAFED Academy',
    'Addis Ababa High School',
    'Ethiopian Secondary Education',
    'Natural Science Stream',
    'Social Science Stream',
    'SMIS',
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-screen bg-stitch-surface text-stitch-slate antialiased">
        {/* Only in the test copy (scripts/test-copy.mjs), so nobody mistakes it for the real school. */}
        {process.env.NEXT_PUBLIC_MAFED_TEST_COPY === 'true' && (
          <div data-print-hide className="bg-amber-400 px-3 py-1 text-center text-xs font-bold text-slate-900">
            TEST COPY: made-up people. Nothing here reaches the real school.
          </div>
        )}
        <ClientSecurityBootstrap />
        <WebVitalsReporter />
        <ConnectionRecoveryBoundary>{children}</ConnectionRecoveryBoundary>
        <DataLoadAlert />
        <div data-print-hide className="contents">
          <Toaster />
        </div>
      </body>
    </html>
  );
}
