'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  X,
  ArrowRight,
  KeyRound,
  UserCheck,
  ShieldCheck,
  LayoutDashboard,
} from 'lucide-react';
import { ActorCode } from '@mafed/shared';
import { CONSOLE_NAV_ITEMS } from './authenticated-layout';

interface PaletteAction {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  href: string;
  icon: React.ElementType;
}

export function CommandPalette({
  isOpen,
  onClose,
  actorCode,
}: {
  isOpen: boolean;
  onClose: () => void;
  actorCode: ActorCode;
}) {
  const [query, setQuery] = useState('');
  const router = useRouter();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      setQuery('');
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const actions = useMemo<PaletteAction[]>(() => {
    const roleRoutes = CONSOLE_NAV_ITEMS.filter((item) => item.allowedActors.includes(actorCode)).map(
      (item, idx) => ({
        id: `nav-${idx}`,
        title: item.label,
        subtitle: `Authorized workspace route (${item.href})`,
        category: 'Workspace',
        href: item.href,
        icon: item.icon || LayoutDashboard,
      }),
    );

    const common: PaletteAction[] = [
      {
        id: 'profile',
        title: 'Account Profile & Session Info',
        subtitle: 'Inspect verified account settings and authority boundary',
        category: 'Account',
        href: '/profile',
        icon: UserCheck,
      },
      {
        id: 'password',
        title: 'Update Account Password',
        subtitle: 'Rotate current session password cleanly',
        category: 'Security',
        href: '/change-password',
        icon: KeyRound,
      },
    ];

    if (actorCode === ActorCode.ACT_01) {
      common.push({
        id: 'sa-iam',
        title: 'Provision & Manage Institutional Actors',
        subtitle: 'Create, edit, suspend, and audit real database accounts',
        category: 'IAM',
        href: '/admin/super',
        icon: ShieldCheck,
      });
    }

    return [...roleRoutes, ...common];
  }, [actorCode]);

  if (!isOpen) return null;

  const filteredActions = actions.filter(
    (act) =>
      act.title.toLowerCase().includes(query.toLowerCase()) ||
      act.subtitle.toLowerCase().includes(query.toLowerCase()) ||
      act.category.toLowerCase().includes(query.toLowerCase()),
  );

  const handleSelect = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-28 bg-slate-900/40 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center px-4 py-3 border-b border-slate-100 gap-3">
          <Search className="w-5 h-5 text-slate-400" />
          <input
            type="text"
            autoFocus
            placeholder={`Search authorized actions (${actorCode})...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none bg-transparent"
          />
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {filteredActions.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No authorized actions matching &quot;{query}&quot;
            </div>
          ) : (
            <div className="space-y-1">
              {filteredActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    onClick={() => handleSelect(act.href)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-800">{act.title}</div>
                        <div className="text-xs text-slate-500">{act.subtitle}</div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-stitch-primary" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
