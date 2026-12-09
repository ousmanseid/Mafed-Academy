'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Mail, Lock, Loader2, CheckCircle2, AlertTriangle, Save } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  apiErrorMessage,
  formatDateTime,
  preferencesEqual,
  preferencesPayload,
  togglePreference,
  type NotificationChannelKey,
  type NotificationPreferenceItem,
} from './profile-model';

const PREFERENCES_URL = '/api/v1/profile/notification-preferences';

interface PreferencesResponse {
  preferences: NotificationPreferenceItem[];
  updatedAt: string | null;
}

function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-stitch-primary/40 ${
        checked ? 'bg-stitch-primary' : 'bg-slate-300'
      } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

const CHANNEL_LABELS: Record<NotificationChannelKey, { label: string; icon: React.ElementType }> = {
  inApp: { label: 'In-app', icon: Bell },
  email: { label: 'Email', icon: Mail },
};

/**
 * Notification preferences of the signed-in user. Reads and saves through the API, which keys the
 * preferences to the session user and enforces them when notifications and emails are sent.
 */
export function NotificationPreferencesPanel() {
  const [saved, setSaved] = useState<NotificationPreferenceItem[] | null>(null);
  const [draft, setDraft] = useState<NotificationPreferenceItem[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const apply = (data: PreferencesResponse) => {
    setSaved(data.preferences);
    setDraft(data.preferences);
    setUpdatedAt(data.updatedAt);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(PREFERENCES_URL, { cache: 'no-store', credentials: 'include' });
      const body = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(body?.preferences)) {
        setError(apiErrorMessage(body, 'Your notification preferences could not be loaded.'));
        return;
      }
      apply(body as PreferencesResponse);
    } catch {
      setError('Your notification preferences could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = saved !== null && !preferencesEqual(saved, draft);

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(PREFERENCES_URL, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(preferencesPayload(draft)),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(body?.preferences)) {
        setError(apiErrorMessage(body, 'Your notification preferences could not be saved.'));
        return;
      }
      apply(body as PreferencesResponse);
      setNotice('Notification preferences saved.');
    } catch {
      setError('Your notification preferences could not be saved. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6 bg-white border-stitch-border space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-4 h-4 text-stitch-primary" />
            Notification preferences
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Choose which notifications you receive in the portal and by email. Changes apply to everything sent
            after you save. Account and security notifications are always delivered.
          </p>
          {updatedAt && <p className="text-[11px] text-slate-400 mt-1">Last changed {formatDateTime(updatedAt)}</p>}
        </div>
        <Button
          type="button"
          onClick={save}
          disabled={!dirty || saving || loading}
          className="bg-stitch-primary text-white text-xs font-bold shrink-0"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
          {saving ? 'Saving…' : 'Save preferences'}
        </Button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> {error}
          </span>
          {saved === null && (
            <button type="button" onClick={() => void load()} className="underline font-bold">
              Retry
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-stitch-primary" />
        </div>
      ) : draft.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3">Category</th>
                {(Object.keys(CHANNEL_LABELS) as NotificationChannelKey[]).map((channel) => {
                  const Icon = CHANNEL_LABELS[channel].icon;
                  return (
                    <th key={channel} className="py-2 px-3 text-center w-24">
                      <span className="inline-flex items-center gap-1">
                        <Icon className="w-3 h-3" /> {CHANNEL_LABELS[channel].label}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draft.map((item) => (
                <tr key={item.category}>
                  <td className="py-3 pr-3">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      {item.label}
                      {item.mandatory && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5">
                          <Lock className="w-2.5 h-2.5" /> Always on
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 max-w-xl">{item.description}</p>
                  </td>
                  {(Object.keys(CHANNEL_LABELS) as NotificationChannelKey[]).map((channel) => (
                    <td key={channel} className="py-3 px-3 text-center">
                      {item.channels.includes(channel) ? (
                        <Toggle
                          checked={item[channel]}
                          disabled={item.mandatory || saving}
                          label={`${item.label}: ${CHANNEL_LABELS[channel].label}`}
                          onChange={(value) => {
                            setNotice(null);
                            setDraft((prev) => togglePreference(prev, item.category, channel, value));
                          }}
                        />
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Card>
  );
}
