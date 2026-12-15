'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, X, CheckCheck, Shield, AlertCircle, Info } from 'lucide-react';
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
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const load = useCallback(() => {
    fetch('/api/v1/notifications', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.notifications)) {
          setNotifications(data.notifications);
        } else if (Array.isArray(data)) {
          setNotifications(data);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);
  // A notification that arrives while the drawer is open appears without reopening it.
  useRealtimeSync(['notifications'], load, isOpen);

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

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-stitch-primary" />
            <h3 className="text-sm font-bold text-slate-900">Notifications</h3>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.readAt) && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs font-semibold text-stitch-primary hover:underline flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
            <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-400">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {notifications.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">
              No notifications in your inbox yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                role={n.readAt ? undefined : 'button'}
                tabIndex={n.readAt ? undefined : 0}
                aria-label={n.readAt ? undefined : `Mark "${n.title}" as read`}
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
                      <AlertCircle className="w-3.5 h-3.5 text-stitch-gold-600" />
                    ) : (
                      <Info className="w-3.5 h-3.5 text-stitch-primary" />
                    )}
                    {n.title}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {new Date(n.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">{n.body}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
