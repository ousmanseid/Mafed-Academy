'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { readable } from '@/lib/display-text';
import { showThenRefresh } from '@/lib/client-cache';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { notifyNotificationsChanged } from '@/lib/notification-badge';
import Link from 'next/link';
import {
  Bell,
  Clock,
  DollarSign,
  Award,
  UserCheck,
  CheckCheck,
  Megaphone,
  ShieldCheck,
  Settings2,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { FilterBar, inDateRange, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useParentStore } from '@/lib/use-parent-store';

interface FeedItem {
  id: string;
  /** 'notification' rows can be marked read on the server; 'link' items are guardianship link statuses. */
  source: 'notification' | 'link';
  category: string;
  title: string;
  message: string;
  createdAt: string | null;
  isRead: boolean;
}

const CATEGORY_LABEL: Record<string, string> = { Announcement: 'Announcements', Security: 'Account & security' };

function categoryIcon(category: string) {
  switch (category) {
    case 'Academic':
      return <Award className="w-4 h-4 text-stitch-gold-700" />;
    case 'Attendance':
      return <UserCheck className="w-4 h-4 text-emerald-600" />;
    case 'Finance':
      return <DollarSign className="w-4 h-4 text-amber-600" />;
    case 'Announcement':
      return <Megaphone className="w-4 h-4 text-stitch-primary" />;
    case 'Security':
    case 'Guardianship':
      return <ShieldCheck className="w-4 h-4 text-indigo-600" />;
    default:
      return <Bell className="w-4 h-4 text-slate-500" />;
  }
}

/**
 * Guardian notification centre: the guardian's real in-app notifications (only categories the guardian
 * keeps switched on are ever created; see Notification preferences) plus the status of each
 * guardian-student link.
 */
export default function ParentNotificationsPage() {
  const { notifications: linkNotices } = useParentStore();
  const [rows, setRows] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const filters = useFilters({ search: '', category: '', read: '', from: '', to: '' });

  const load = useCallback(async () => {
    setError(null);
    const show = (body: any) => {
      const list = Array.isArray(body) ? body : Array.isArray(body?.notifications) ? body.notifications : null;
      if (!list) {
        setError('Your notifications could not be loaded.');
        return;
      }
      setRows(
        list.map((n: any) => ({
          id: String(n.id),
          source: 'notification' as const,
          category: String(n.category || 'Announcement'),
          title: String(n.title || ''),
          message: String(n.body || ''),
          createdAt: n.createdAt ? String(n.createdAt) : null,
          isRead: Boolean(n.readAt),
        })),
      );
      setLoading(false);
    };
    const res = await showThenRefresh<any>('/api/v1/notifications', show, { fresh: true });
    if (!res.ok) setError('Your notifications could not be loaded. Check your connection and try again.');
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['notifications'], () => void load());

  const feed: FeedItem[] = useMemo(
    () => [
      ...rows,
      ...(linkNotices || []).map((n: any) => ({
        id: String(n.id),
        source: 'link' as const,
        category: 'Guardianship',
        title: String(n.title || ''),
        message: String(n.message || ''),
        createdAt: null,
        isRead: true,
      })),
    ],
    [rows, linkNotices],
  );

  const { search, category, read, from, to } = filters.applied;
  const filtered = feed.filter(
    (n) =>
      matchesSearch(search, n.title, n.message) &&
      (!category || n.category === category) &&
      (!read || n.isRead === (read === 'read')) &&
      inDateRange(n.createdAt, from, to),
  );
  const unreadCount = rows.filter((n) => !n.isRead).length;

  const markRead = async (id: string) => {
    const res = await fetch(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: '{}',
    }).catch(() => null);
    if (res?.ok) {
      setRows((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      notifyNotificationsChanged();
    } else {
      setError('The notification could not be marked as read. Try again.');
    }
  };

  const markAllRead = async () => {
    const res = await fetch('/api/v1/notifications', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: '{}',
    }).catch(() => null);
    if (res?.ok) {
      setRows((prev) => prev.map((n) => ({ ...n, isRead: true })));
      notifyNotificationsChanged();
    } else {
      setError('Your notifications could not be marked as read. Try again.');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Bell className="w-4 h-4 text-stitch-gold" />
            <span>Parent notifications</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Notification Center</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            School notifications sent to your account and the status of your links to your children.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/profile?tab=notifications"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stitch-border bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Settings2 className="w-4 h-4" />
            Notification settings
          </Link>
          {unreadCount > 0 && (
            <Button
              onClick={markAllRead}
              className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
            >
              <CheckCheck className="w-4 h-4 mr-1.5" />
              Mark all read ({unreadCount})
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> {error}
          </span>
          <button type="button" onClick={() => void load()} className="underline font-bold">
            Retry
          </button>
        </div>
      )}

      {feed.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={filtered.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Title or message' },
            { id: 'category', type: 'select', label: 'Category', allLabel: 'All categories', options: optionsFrom(feed, (n) => n.category, (c) => CATEGORY_LABEL[c] ?? readable(c)) },
            {
              id: 'read',
              type: 'select',
              label: 'Read',
              allLabel: 'All',
              options: [
                { value: 'unread', label: 'Unread' },
                { value: 'read', label: 'Read' },
              ],
            },
            { id: 'from', type: 'date', label: 'From' },
            { id: 'to', type: 'date', label: 'To' },
          ]}
        />
      )}

      <div className="space-y-3">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-stitch-primary" aria-label="Loading notifications" />
          </div>
        ) : filtered.length === 0 ? (
          <Card className="p-12 text-center bg-white border-stitch-border">
            <Bell className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-800">No notifications</h3>
            <p className="text-xs text-slate-500 mt-1">{filters.active ? 'No notifications match these filters.' : 'You have no notifications yet.'}</p>
          </Card>
        ) : (
          filtered.map((n) => (
            <Card
              key={`${n.source}-${n.id}`}
              className={`p-4 transition-all border ${
                n.isRead ? 'bg-white border-slate-200' : 'bg-amber-50/30 border-stitch-gold/50 shadow-2xs'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-stitch-surface border border-stitch-border flex items-center justify-center shrink-0 mt-0.5">
                    {categoryIcon(n.category)}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-stitch-primary bg-stitch-surface px-2 py-0.5 rounded border border-stitch-border">
                        {readable(n.category)}
                      </span>
                      {!n.isRead && <span className="w-2 h-2 rounded-full bg-stitch-gold shrink-0" />}
                      <span className="text-xs font-bold text-slate-900">{n.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                    {n.createdAt && (
                      <div className="flex items-center gap-1 mt-2 text-[11px] text-slate-400 font-mono">
                        <Clock className="w-3 h-3" />
                        {new Date(n.createdAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>
                {n.source === 'notification' && !n.isRead && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void markRead(n.id)}
                    className="text-[11px] text-slate-500 hover:text-slate-800 shrink-0"
                  >
                    Mark read
                  </Button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
