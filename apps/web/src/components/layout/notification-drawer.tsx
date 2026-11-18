'use client';

import React, { useState } from 'react';
import {
  Bell,
  X,
  ShieldAlert,
  BookOpen,
  DollarSign,
  CheckCircle,
  Clock,
  Trash2,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'SECURITY' | 'ACADEMIC' | 'FINANCE' | 'SYSTEM';
  timestamp: string;
  read: boolean;
}

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Account Lockout Enforced (SC-02)',
    message: 'User kidanemariam@example.com locked out after 5 failed authentication attempts.',
    category: 'SECURITY',
    timestamp: '15 mins ago',
    read: false,
  },
  {
    id: 'notif-2',
    title: 'Continuous Assessment Batch Submitted',
    message: 'Grade 11 Chemistry (Section 11-A) continuous marks submitted for moderation.',
    category: 'ACADEMIC',
    timestamp: '1 hour ago',
    read: false,
  },
  {
    id: 'notif-3',
    title: 'Telebirr Reconciliation Complete',
    message: '14 payment transactions totaling ETB 63,000.00 reconciled into fiscal ledger.',
    category: 'FINANCE',
    timestamp: '3 hours ago',
    read: true,
  },
];

export interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  className,
}) => {
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [activeTab, setActiveTab] = useState<'ALL' | 'UNREAD'>('ALL');

  if (!isOpen) return null;

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleDismiss = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const filtered = notifications.filter((n) => (activeTab === 'UNREAD' ? !n.read : true));

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col justify-between border-l border-stitch-border">
          {/* Header */}
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-stitch-gold-700" />
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Notifications & Alerts
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Filter & Action Bar */}
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('ALL')}
                className={cn(
                  'px-2.5 py-1 rounded-lg font-semibold transition-colors',
                  activeTab === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                )}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('UNREAD')}
                className={cn(
                  'px-2.5 py-1 rounded-lg font-semibold transition-colors',
                  activeTab === 'UNREAD' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                )}
              >
                Unread ({notifications.filter((n) => !n.read).length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleMarkAllRead}
              className="font-semibold text-stitch-gold-700 hover:underline"
            >
              Mark all as read
            </button>
          </div>

          {/* List Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {filtered.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <span className="font-semibold text-slate-700">All caught up!</span>
                <p className="text-[11px] text-slate-400 mt-0.5">No notifications matching criteria.</p>
              </div>
            ) : (
              filtered.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    'p-3.5 rounded-xl border text-xs transition-colors flex items-start justify-between gap-3',
                    item.read
                      ? 'bg-white border-slate-200 text-slate-600'
                      : 'bg-stitch-primary-50/40 border-stitch-primary-200 text-slate-900'
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{item.title}</span>
                      {!item.read && (
                        <span className="w-2 h-2 rounded-full bg-stitch-gold shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{item.message}</p>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono pt-1">
                      <Clock className="w-3 h-3" />
                      <span>{item.timestamp}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDismiss(item.id)}
                    className="p-1 rounded text-slate-400 hover:text-red-500 transition-colors shrink-0"
                    title="Dismiss"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100 bg-slate-50 text-center text-[11px] text-slate-500">
            Real-time event notifications powered by MAFED Academy SMIS
          </div>
        </div>
      </div>
    </div>
  );
};
