import React from 'react';
import type { Metadata } from 'next';
import './globals.css';
import { DataLoadAlert } from '@/components/ui/data-load-alert';
import { ClientSecurityBootstrap } from '@/components/ui/client-security-bootstrap';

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
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Noto+Sans+Ethiopic:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;0,700;0,800;0,900;1,500;1,600;1,700;1,800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-stitch-surface text-stitch-slate antialiased">
        <ClientSecurityBootstrap />
        {children}
        <DataLoadAlert />
      </body>
    </html>
  );
}
