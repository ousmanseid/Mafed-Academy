'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { readable } from '@/lib/display-text';
import { showThenRefresh } from '@/lib/client-cache';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { notifyNotificationsChanged } from '@/lib/notification-badge';
import Link from '@/components/ui/link';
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
  const tr = useT();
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
        setError(tr('Your notifications could not be loaded.'));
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
    if (!res.ok) setError(tr('Your notifications could not be loaded. Check your connection and try again.'));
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
      setError(tr('The notification could not be marked as read. Try again.'));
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
      setError(tr('Your notifications could not be marked as read. Try again.'));
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">{tr('Notifications')}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/profile?tab=notifications"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stitch-border bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Settings2 className="w-4 h-4" />
            {tr('Notification settings')}
          </Link>
          {unreadCount > 0 && (
            <Button
              onClick={markAllRead}
              className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
            >
              <CheckCheck className="w-4 h-4 mr-1.5" />
              {tr('Mark all read ({0})', [unreadCount])}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> {tr(error)}
          </span>
          <button type="button" onClick={() => void load()} className="underline font-bold">
            {tr('Retry')}
          </button>
        </div>
      )}

      {feed.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={filtered.length}
          fields={[
            { id: 'search', type: 'search', label: tr('Search'), placeholder: tr('Title or message') },
            { id: 'category', type: 'select', label: tr('Category'), allLabel: tr('All categories'), options: optionsFrom(feed, (n) => n.category, (c) => CATEGORY_LABEL[c] ?? readable(c)) },
            {
              id: 'read',
              type: 'select',
              label: tr('Read'),
              allLabel: tr('All'),
              options: [
                { value: 'unread', label: tr('Unread') },
                { value: 'read', label: tr('Read') },
              ],
            },
            { id: 'from', type: 'date', label: tr('From') },
            { id: 'to', type: 'date', label: tr('To') },
          ]}
        />
      )}

      <div className="space-y-3">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-stitch-primary" aria-label={tr('Loading notifications')} />
          </div>
        ) : filtered.length === 0 ? (
          <Card className="p-12 text-center bg-white border-stitch-border">
            <Bell className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <h2 className="text-sm font-bold text-slate-800">{tr('No notifications')}</h2>
            <p className="text-xs text-slate-500 mt-1">{filters.active ? tr('No notifications match these filters.') : tr('You have no notifications yet.')}</p>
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
                        {tr(readable(n.category))}
                      </span>
                      {!n.isRead && <span className="w-2 h-2 rounded-full bg-stitch-gold shrink-0" />}
                      <span className="text-xs font-bold text-slate-900">{tr(n.title)}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{tr(n.message)}</p>
                    {n.createdAt && (
                      <div className="flex items-center gap-1 mt-2 text-[11px] text-slate-500 font-mono">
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
                    {tr('Mark read')}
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
