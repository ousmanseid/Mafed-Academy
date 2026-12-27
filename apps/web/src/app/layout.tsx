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
