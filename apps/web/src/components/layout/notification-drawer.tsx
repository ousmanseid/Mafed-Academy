'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { showThenRefresh } from '@/lib/client-cache';
import { Bell, X, CheckCheck, Shield, Wallet, Info } from 'lucide-react';
import { plainMessage } from '@/lib/display-text';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { notifyNotificationsChanged } from '@/lib/notification-badge';

interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  readAt?: string | null;
  createdAt: string;
}

export function NotificationDrawer({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const tr = useT();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const load = useCallback(() => {
    void showThenRefresh<any>(
      '/api/v1/notifications',
      (data) => {
        if (Array.isArray(data?.notifications)) setNotifications(data.notifications);
        else if (Array.isArray(data)) setNotifications(data);
      },
      { fresh: true },
    )
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);
  // A notification that arrives while the drawer is open appears without reopening it.
  useRealtimeSync(['notifications'], load, isOpen);

  // Opens with focus inside, closes with Escape and gives focus back to the bell.
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch('/api/v1/notifications', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
        credentials: 'include',
      });
      if (!res.ok) return;
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
      notifyNotificationsChanged();
    } catch {}
  };

  const markOneRead = async (id: string) => {
    try {
      const res = await fetch(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return;
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
      notifyNotificationsChanged();
    } catch {}
  };

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.readAt).length;
  const visible = unreadOnly ? notifications.filter((n) => !n.readAt) : notifications;

  // Drawn on the page itself, above the header it is opened from and the floating assistant.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-stitch-primary/25"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('Notifications')}
        className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col animate-slide-in-right"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-stitch-primary" />
            <h3 className="text-sm font-bold text-slate-900">{tr('Notifications')}</h3>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.readAt) && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs font-semibold text-stitch-primary hover:underline flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{tr('Mark all read')}</span>
              </button>
            )}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={tr('Close notifications')}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="flex gap-1 border-b border-slate-100 px-4 py-2" role="group" aria-label={tr('Show')}>
          {[
            { label: tr('All'), on: !unreadOnly, pick: false },
            { label: tr('Unread ({0})', [unreadCount]), on: unreadOnly, pick: true },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              aria-pressed={tab.on}
              onClick={() => setUnreadOnly(tab.pick)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                tab.on ? 'bg-stitch-primary-50 text-stitch-primary' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tr(tab.label)}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {visible.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">
              {!loaded ? tr('Loading notifications…') : unreadOnly ? tr('You have read every notification.') : tr('No notifications in your inbox yet.')}
            </div>
          ) : (
            visible.map((n) => (
              <div
                key={n.id}
                role={n.readAt ? undefined : 'button'}
                tabIndex={n.readAt ? undefined : 0}
                aria-label={n.readAt ? undefined : tr('Mark "{0}" as read', [tr(n.title)])}
                onClick={n.readAt ? undefined : () => void markOneRead(n.id)}
                onKeyDown={
                  n.readAt
                    ? undefined
                    : (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void markOneRead(n.id);
                        }
                      }
                }
                className={`p-3.5 rounded-xl border text-xs ${
                  n.readAt ? 'bg-white border-slate-100' : 'bg-stitch-primary-50/70 border-stitch-primary-200 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-slate-900 flex items-center gap-1.5">
                    {n.category === 'Security' ? (
                      <Shield className="w-3.5 h-3.5 text-stitch-crimson" />
                    ) : n.category === 'Finance' ? (
                      <Wallet className="w-3.5 h-3.5 text-stitch-gold-600" />
                    ) : (
                      <Info className="w-3.5 h-3.5 text-stitch-primary" />
                    )}
                    {plainMessage(n.title)}
                  </span>
                  <span className="shrink-0 pl-2 text-[11px] text-slate-500">
                    {tr(new Date(n.createdAt).toLocaleDateString())}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">{plainMessage(n.body)}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
