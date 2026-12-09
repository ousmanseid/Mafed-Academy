'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Bell, Calendar, MapPin, CheckCircle2, Clock, ChevronDown, UserCircle, LogOut } from 'lucide-react';
import { AuthenticatedUser } from './authenticated-layout';
import { NotificationDrawer } from './notification-drawer';
import { EthiopianCalendar } from '@mafed/shared';
import { describeUserRole } from './authenticated-user-context';

export function ConsoleHeader({
  user,
  unreadNotificationsCount = 0,
  onLogout,
}: {
  user: AuthenticatedUser;
  unreadNotificationsCount?: number;
  onLogout?: () => void | Promise<void>;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const roleLabel = describeUserRole(user);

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
        setEthDateStr(`${eth.day} ${eth.monthNameEn} ${eth.year} E.C.`);
      } catch {
        setEthDateStr('');
      }
    };

    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="h-16 bg-white border-b border-stitch-border px-4 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-20 shrink-0">
      <div className="flex items-center gap-4">
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
          <Calendar className="w-3.5 h-3.5 text-stitch-gold-700" />
          <div className="flex items-center gap-2 font-medium">
            {ethDateStr && <span className="font-semibold text-stitch-primary">{ethDateStr}</span>}
            {ethDateStr && <span className="text-slate-300">|</span>}
            <span>{gregDateStr}</span>
          </div>
          <span className="text-slate-300">|</span>
          <div className="flex items-center gap-1 text-slate-500 font-mono text-[11px]">
            <Clock className="w-3 h-3" />
            <span>{timeStr || 'EAT'}</span>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <MapPin className="w-3.5 h-3.5 text-stitch-crimson" />
          <span>{user.scope || 'Bole Bulbula, Addis Ababa, Ethiopia'}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stitch-primary-50 text-stitch-primary text-xs font-semibold border border-stitch-primary-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-stitch-crimson" />
          {currentYearLabel}
        </span>

        <button
          onClick={() => setDrawerOpen(true)}
          className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
          aria-label="Notifications"
        >
          <Bell className="w-4 h-4" />
          {unreadNotificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
              {unreadNotificationsCount}
            </span>
          )}
        </button>

        <div className="relative pl-2 border-l border-slate-200" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Account menu"
            className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="hidden sm:block text-right">
              <div className="text-xs font-bold text-slate-900 leading-none">{user.name}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{roleLabel}</div>
            </div>
            <div className="w-8 h-8 rounded-full bg-stitch-primary text-white text-xs font-bold flex items-center justify-center">
              {user.avatarInitials || user.name.substring(0, 2).toUpperCase()}
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-30"
            >
              <div className="px-3 py-2 border-b border-slate-100">
                <div className="text-xs font-bold text-slate-900 truncate">{user.name}</div>
                {user.email && <div className="text-[11px] text-slate-500 truncate">{user.email}</div>}
              </div>
              <Link
                href="/profile"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <UserCircle className="w-4 h-4 text-stitch-primary" />
                <span>Profile</span>
              </Link>
              {onLogout && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    void onLogout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Log Out</span>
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
