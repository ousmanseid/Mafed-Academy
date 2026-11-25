'use client';

import React, { useState, useEffect } from 'react';
import { Bell, Calendar, MapPin, CheckCircle2, Clock } from 'lucide-react';
import { AuthenticatedUser } from './authenticated-layout';
import { NotificationDrawer } from './notification-drawer';
import { EthiopianCalendar } from '@mafed/shared';

export function ConsoleHeader({
  user,
  unreadNotificationsCount = 0,
}: {
  user: AuthenticatedUser;
  unreadNotificationsCount?: number;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [timeStr, setTimeStr] = useState('');
  const [ethDateStr, setEthDateStr] = useState('');
  const [gregDateStr, setGregDateStr] = useState('');
  const [currentYearLabel, setCurrentYearLabel] = useState('Active Academic Year');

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

  useEffect(() => {
    fetch('/api/v1/reports/public-stats', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.academicYear) setCurrentYearLabel(data.academicYear);
      })
      .catch(() => {});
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
          <MapPin className="w-3.5 h-3.5 text-stitch-primary" />
          <span>{user.scope || 'MAFED Academy Campus'}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5" />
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

        <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
          <div className="hidden sm:block text-right">
            <div className="text-xs font-bold text-slate-900 leading-none">{user.name}</div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">{user.actorCode}</div>
          </div>
          <div className="w-8 h-8 rounded-full bg-stitch-primary text-white text-xs font-bold flex items-center justify-center">
            {user.avatarInitials || user.name.substring(0, 2).toUpperCase()}
          </div>
        </div>
      </div>

      <NotificationDrawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </header>
  );
}
