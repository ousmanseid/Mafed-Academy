'use client';

import { useLanguage } from '@/lib/i18n';
import { LanguageSwitch } from './language-switch';
import { NightChoice } from './night-mode';
import React, { useState, useEffect, useRef } from 'react';
import Link from '@/components/ui/link';
import { Bell, Calendar, MapPin, CheckCircle2, Clock, ChevronDown, UserCircle, LogOut, Menu } from 'lucide-react';
import { AuthenticatedUser } from './authenticated-layout';
import { NotificationDrawer } from './notification-drawer';
import { EthiopianCalendar } from '@mafed/shared';
import { describeUserRole } from './authenticated-user-context';

export function ConsoleHeader({
  user,
  unreadNotificationsCount = 0,
  onLogout,
  onOpenMenu,
  menuOpen: sidebarOpen = false,
  menuButtonRef,
  menuBelow = false,
}: {
  user: AuthenticatedUser;
  unreadNotificationsCount?: number;
  onLogout?: () => void | Promise<void>;
  /** Phones and tablets: opens the main menu, which is a drawer there. */
  onOpenMenu?: () => void;
  menuOpen?: boolean;
  menuButtonRef?: React.Ref<HTMLButtonElement>;
  /** The menu is opened from the bar at the bottom of a phone. */
  menuBelow?: boolean;
}) {
  const { tr, language, choose } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const roleLabel = tr(describeUserRole(user));

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);
  const [timeStr, setTimeStr] = useState('');
  const [ethDateStr, setEthDateStr] = useState('');
  const [gregDateStr, setGregDateStr] = useState('');
  const currentYearLabel = 'Active Academic Year';

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString('en-US', {
          timeZone: 'Africa/Addis_Ababa',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
      );
      setGregDateStr(
        now.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
      );
      try {
        const eth = EthiopianCalendar.fromGregorianDate(now);
        setEthDateStr(language === 'am' ? `${eth.monthNameAm} ${eth.day}፣ ${eth.year} ዓ.ም.` : `${eth.day} ${eth.monthNameEn} ${eth.year} E.C.`);
      } catch {
        setEthDateStr('');
      }
    };

    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, [language]);

  return (
    <header className="h-14 lg:h-16 gap-3 bg-white border-b border-stitch-border px-4 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-20 shrink-0">
      <div className="flex min-w-0 items-center gap-3 lg:gap-4">
        {onOpenMenu && (
          <button
            ref={menuButtonRef}
            type="button"
            onClick={onOpenMenu}
            aria-label={tr('Open menu')}
            aria-expanded={sidebarOpen}
            aria-controls="main-menu"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden ${menuBelow ? 'max-md:hidden' : ''}`}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 leading-tight sm:hidden">
          <div className="truncate font-heading text-sm font-bold text-stitch-primary">{tr('MAFED SMIS')}</div>
          <div className="truncate text-xs font-medium text-slate-600">{tr(roleLabel)}</div>
        </div>
        <div className="hidden md:flex shrink-0 whitespace-nowrap items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
          <Calendar className="w-3.5 h-3.5 text-stitch-gold-700" />
          <div className="flex items-center gap-2 font-medium">
            {ethDateStr && <span className="font-semibold text-stitch-primary">{ethDateStr}</span>}
            {ethDateStr && <span className="text-slate-300">|</span>}
            <span>{tr(gregDateStr)}</span>
          </div>
          <span className="text-slate-300">|</span>
          <div className="flex items-center gap-1 text-slate-500 font-mono text-[11px]">
            <Clock className="w-3 h-3" />
            <span>{timeStr || tr('EAT')}</span>
          </div>
        </div>

        {/* The language button takes its place on the pages that have one. */}
        <div className={`hidden min-w-0 items-center gap-1.5 text-xs font-medium text-slate-600 ${choose ? '2xl:flex' : 'sm:flex'}`}>
          <MapPin className="w-3.5 h-3.5 shrink-0 text-stitch-crimson" />
          <span className="truncate">{tr(user.scope) || tr('Bole Bulbula, Addis Ababa, Ethiopia')}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stitch-primary-50 text-stitch-primary text-xs font-semibold border border-stitch-primary-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-stitch-crimson" />
          {tr(currentYearLabel)}
        </span>

        <LanguageSwitch compact />

        <button
          onClick={() => setDrawerOpen(true)}
          className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
          aria-label={unreadNotificationsCount > 0 ? tr('Notifications, {0} unread', [unreadNotificationsCount]) : tr('Notifications')}
        >
          <Bell className="w-4 h-4" />
          {unreadNotificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
              {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
            </span>
          )}
        </button>

        <div className="relative pl-2 border-l border-slate-200" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={tr('Account menu, {0}', [user.name])}
            className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="hidden max-w-[11rem] md:block text-right">
              <div className="truncate text-xs font-bold text-slate-900 leading-tight">{user.name}</div>
              <div className="truncate text-[11px] text-slate-600">{tr(roleLabel)}</div>
            </div>
            <div className="w-8 h-8 rounded-full bg-stitch-primary text-white text-xs font-bold flex items-center justify-center">
              {user.avatarInitials || user.name.substring(0, 2).toUpperCase()}
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-30"
            >
              <div className="px-3 py-2 border-b border-slate-100">
                <div className="text-xs font-bold text-slate-900 truncate">{user.name}</div>
                {user.email && <div className="text-[11px] text-slate-500 truncate">{user.email}</div>}
              </div>
              <Link
                href="/profile"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <UserCircle className="w-4 h-4 text-stitch-primary" />
                <span>{tr('Profile')}</span>
              </Link>
              {/* Like the language button: student and parent pages only. */}
              {choose && <NightChoice />}
              {onLogout && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    void onLogout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-[13px] font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{tr('Log Out')}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <NotificationDrawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </header>
  );
}
