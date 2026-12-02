'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  CheckCircle,
  Clock,
  BookOpen,
  DollarSign,
  Award,
  UserCheck,
  HelpCircle,
  ArrowRight,
  CheckCheck,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentNotificationsPage() {
  const {
    notifications,
    unreadNotificationsCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
  } = useParentStore();

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const filteredNotifications =
    categoryFilter === 'ALL'
      ? notifications
      : notifications.filter((n) => n.category === categoryFilter);

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'ACADEMIC':
        return <Award className="w-4 h-4 text-stitch-gold-700" />;
      case 'ATTENDANCE':
        return <UserCheck className="w-4 h-4 text-emerald-600" />;
      case 'FINANCE':
        return <DollarSign className="w-4 h-4 text-amber-600" />;
      case 'MEETING':
        return <MessageSquare className="w-4 h-4 text-stitch-primary" />;
      case 'GUARDIANSHIP':
      case 'LINK':
        return <ShieldCheck className="w-4 h-4 text-indigo-600" />;
      default:
        return <Bell className="w-4 h-4 text-slate-500" />;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Bell className="w-4 h-4 text-stitch-gold" />
            <span>Parent Alert &amp; Event Subscriptions · FR-024</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Parent Notification Center
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated alerts for tuition reconciliations, teacher meeting replies, attendance notices, and term marks
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadNotificationsCount > 0 && (
            <Button
              onClick={markAllNotificationsAsRead}
              className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
            >
              <CheckCheck className="w-4 h-4 mr-1.5" />
              Mark All Read ({unreadNotificationsCount})
            </Button>
          )}
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent Event Notifications: Delivered in accordance with parental alert preferences. Critical absence warnings and bursar payment receipts are synchronized across SMS and portal feeds."
      />

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {['ALL', 'GUARDIANSHIP', 'MEETING', 'FINANCE', 'ACADEMIC', 'ATTENDANCE'].map((cat) => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
              categoryFilter === cat
                ? 'bg-stitch-primary text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
            }`}
          >
            {cat === 'ALL' ? 'All Alerts' : cat}
          </button>
        ))}
      </div>

      {/* Notifications List */}
      <div className="space-y-3">
        {filteredNotifications.length === 0 ? (
          <Card className="p-12 text-center bg-white border-stitch-border">
            <Bell className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-800">No Notifications</h3>
            <p className="text-xs text-slate-500 mt-1">You have no alerts matching the selected category.</p>
          </Card>
        ) : (
          filteredNotifications.map((n) => (
            <Card
              key={n.id}
              className={`p-4 transition-all border ${
                n.isRead
                  ? 'bg-white border-slate-200'
                  : 'bg-amber-50/30 border-stitch-gold/50 shadow-2xs'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-stitch-surface border border-stitch-border flex items-center justify-center shrink-0 mt-0.5">
                    {getCategoryIcon(n.category)}
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-stitch-primary bg-stitch-surface px-2 py-0.5 rounded border border-stitch-border">
                        {n.category}
                      </span>
                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-stitch-gold shrink-0" />
                      )}
                      <span className="text-xs font-bold text-slate-900">{n.title}</span>
                    </div>

                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>

                    <div className="flex items-center gap-3 mt-2 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3" />
                        {n.timestamp}
                      </span>

                      {n.actionUrl && (
                        <Link
                          href={n.actionUrl}
                          className="font-bold text-stitch-primary hover:underline flex items-center gap-0.5"
                        >
                          <span>Open Section</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                {!n.isRead && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => markNotificationAsRead(n.id)}
                    className="text-[11px] text-slate-500 hover:text-slate-800 shrink-0"
                  >
                    Mark Read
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
