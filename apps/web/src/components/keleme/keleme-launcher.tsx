'use client';

import { useT } from '@/lib/i18n';
import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Loader2, MessageSquare } from 'lucide-react';
import type { KelemeDashboardAssistantProps } from './keleme-dashboard-assistant';

const loadAssistant = () => import('./keleme-dashboard-assistant').then((m) => m.KelemeDashboardAssistant);

function LauncherButton({ busy = false, onClick, onIntent }: { busy?: boolean; onClick?: () => void; onIntent?: () => void }) {
  const tr = useT();
  return (
    <div data-keleme-launcher className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-[45] flex items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        onPointerEnter={onIntent}
        onTouchStart={onIntent}
        onFocus={onIntent}
        data-testid="keleme-floating-launcher"
        aria-haspopup="dialog"
        aria-expanded={false}
        aria-busy={busy}
        aria-label={tr('Open Keleme AI Assistant')}
        className="flex h-12 items-center gap-2 rounded-full border border-stitch-gold-300 bg-white pl-1.5 pr-1.5 md:pr-4 text-sm font-semibold text-stitch-primary shadow-stitch-hover transition-colors hover:border-stitch-gold hover:bg-stitch-gold-50 cursor-pointer"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-stitch-gold-100 text-stitch-gold-700">
          {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden /> : <MessageSquare className="h-[18px] w-[18px]" aria-hidden />}
        </span>
        <span className="hidden md:inline" aria-hidden="true">{tr('Ask Keleme')}</span>
      </button>
    </div>
  );
}

const Assistant = dynamic(loadAssistant, { ssr: false, loading: () => <LauncherButton busy /> });

/**
 * The floating Keleme button of every page. The chat itself (messages, formatting, history) is a large piece of code
 * that most visits never use, so it is downloaded when somebody reaches for the button, not with the page.
 */
export function KelemeLauncher(props: KelemeDashboardAssistantProps) {
  const pathname = usePathname() || '';
  const [opened, setOpened] = useState(false);
  const { fullPageHref } = props;
  const onFullPage = Boolean(fullPageHref && (pathname === fullPageHref || pathname.startsWith(`${fullPageHref}/`)));

  // Shown after the page itself: a floating button is never what a visitor waits for.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  if (!ready || onFullPage) return null;
  if (opened) return <Assistant {...props} startOpen />;
  return <LauncherButton onClick={() => setOpened(true)} onIntent={() => void loadAssistant()} />;
}
