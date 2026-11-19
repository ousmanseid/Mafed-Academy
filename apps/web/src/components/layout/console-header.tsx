'use client';

import React from 'react';
import {
  Menu,
  Search,
  Bell,
  Calendar,
  MapPin,
  ShieldCheck,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { ActorCode } from '@mafed/shared';
import { AuthenticatedUser } from './authenticated-layout';

export interface ConsoleHeaderProps {
  user: AuthenticatedUser;
  onOpenSidebar?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenNotifications?: () => void;
  onOpenKeleme?: () => void;
  unreadNotificationsCount?: number;
  className?: string;
}

export const ConsoleHeader: React.FC<ConsoleHeaderProps> = ({
  user,
  onOpenSidebar,
  onOpenCommandPalette,
  onOpenNotifications,
  onOpenKeleme,
  unreadNotificationsCount = 2,
  className,
}) => {
  return (
    <header
      className={cn(
        'h-16 bg-white border-b border-stitch-border px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-xs',
        className
      )}
    >
      <div className="flex items-center gap-3">
        {onOpenSidebar && (
          <button
            type="button"
            onClick={onOpenSidebar}
            className="p-2 rounded-lg text-stitch-primary hover:bg-slate-100 md:hidden transition-colors"
            aria-label="Open Navigation Drawer"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Quick Command Palette Button (⌘K) */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-stitch-border bg-slate-50 text-stitch-slate-muted hover:bg-slate-100 text-xs transition-colors"
        >
          <Search className="w-3.5 h-3.5 text-stitch-slate-muted" />
          <span className="text-slate-500">Quick jump to module, record, or command...</span>
          <kbd className="px-1.5 py-0.5 rounded bg-white border border-stitch-border text-[10px] font-mono font-bold text-slate-600 shadow-2xs">
            ⌘K
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-3">
        {/* Campus Location Pill */}
        <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          <span>Bole Campus (HQ)</span>
        </div>

        {/* Dual Ethiopic / Gregorian Academic Calendar Widget */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-xl bg-stitch-surface border border-stitch-border text-xs text-stitch-slate-dark">
          <Calendar className="w-3.5 h-3.5 text-stitch-gold shrink-0" />
          <span className="font-bold text-slate-800">2017 E.C.</span>
          <span className="text-stitch-gold font-black">•</span>
          <span className="text-slate-500 font-medium">Semester I (2026/2027)</span>
        </div>

        {/* Keleme AI Assistant Trigger */}
        <button
          type="button"
          onClick={onOpenKeleme}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stitch-primary text-stitch-gold hover:bg-stitch-primary-800 border border-stitch-primary-700 transition-colors shadow-xs text-xs font-semibold"
          title="Open Keleme Grounded AI Assistant (⌘J)"
          aria-label="Keleme AI Assistant"
        >
          <Sparkles className="w-3.5 h-3.5 text-stitch-gold animate-pulse" />
          <span className="hidden sm:inline font-bold">Keleme AI</span>
        </button>

        {/* System Notifications Bell */}
        <button
          type="button"
          onClick={onOpenNotifications}
          className="p-2 rounded-xl text-stitch-slate-body hover:bg-slate-100 relative transition-colors"
          title="Notifications & Alerts"
          aria-label="Notifications"
        >
          <Bell className="w-5 h-5" />
          {unreadNotificationsCount > 0 && (
            <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-stitch-gold text-slate-900 font-bold text-[10px] flex items-center justify-center ring-2 ring-white">
              {unreadNotificationsCount}
            </span>
          )}
        </button>

        {/* Active Authenticated User Pill */}
        <div className="flex items-center gap-2.5 pl-2 sm:pl-3 border-l border-slate-200">
          <div className="w-8 h-8 rounded-full bg-stitch-primary text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs ring-2 ring-stitch-gold/20">
            {user.avatarInitials || user.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="hidden sm:block text-left text-xs">
            <span className="font-bold text-stitch-slate-dark block leading-tight truncate max-w-[140px]">
              {user.name}
            </span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-stitch-gold-700 font-semibold block truncate max-w-[120px]">
                {user.roleTitle}
              </span>
              <span className="text-[9px] px-1 py-0.2 rounded bg-slate-100 font-mono text-slate-600 font-bold">
                {user.actorCode}
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
