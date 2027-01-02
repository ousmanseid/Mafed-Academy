'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useState } from 'react';
import { readable } from '@/lib/display-text';
import {
  UserCircle2,
  KeyRound,
  ShieldCheck,
  Bell,
  PenLine,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Save,
  Eye,
  EyeOff,
} from 'lucide-react';
import { isValidEthiopianPhone, ETHIOPIAN_PHONE_FORMAT_MESSAGE } from '@mafed/shared';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { clearAuthMeCache, fetchAuthMe } from '@/lib/auth-me';
import { cachedJsonFetch, getCachedSnapshot } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { SignaturePanel } from '@/components/signatures/signature-panel';
import { NotificationPreferencesPanel } from './notification-preferences-panel';
import {
  GuardianChildrenSection,
  InfoTile,
  StaffEmploymentSection,
  StudentSection,
  TeacherSection,
  type GuardianChildLink,
  type StaffRecord,
  type StudentRecord,
  type TeacherRecord,
} from './profile-sections';
import {
  PASSWORD_POLICY_HINTS,
  profileTabsFor,
  PROFILE_TAB_LABELS,
  apiErrorMessage,
  formatDateTime,
  initialsOf,
  profileAudienceFor,
  profileRoleName,
  profileRoleNames,
  profileTabHref,
  resolveProfileTab,
  validatePasswordChange,
  type ProfileAudience,
  type ProfileTab,
} from './profile-model';

const TAB_ICONS: Record<ProfileTab, React.ElementType> = {
  personal: UserCircle2,
  password: KeyRound,
  security: ShieldCheck,
  notifications: Bell,
  signature: PenLine,
};

interface AccountUser {
  id: string;
  username?: string;
  name?: string;
  email?: string;
  phone?: string;
  department?: string;
  status?: string;
  actorCode?: string;
  roleTitle?: string;
  roles?: string[];
  appointments?: Array<{ id: string; appointmentType: string; startDate?: string; endDate?: string | null; status?: string }>;
  mustChangePassword?: boolean;
  mfaEnabled?: boolean;
  lastLoginAt?: string | null;
}

interface PersonRecord extends StaffRecord {
  fullName?: string;
  username?: string;
  email?: string;
  phone?: string;
  officeLocation?: string;
}

interface GuardianRecord {
  occupation?: string | null;
  preferredChannel?: string;
}

interface ProfileData {
  user: AccountUser;
  person: PersonRecord | null;
  guardian: GuardianRecord | null;
  children: GuardianChildLink[] | null;
  student: StudentRecord | null;
  teacher: TeacherRecord | null;
  sectionErrors: string[];
}

async function getJsonFresh(url: string): Promise<{ ok: boolean; body: any }> {
  try {
    const res = await cachedJsonFetch<any>(url, { force: true });
    return { ok: res.ok, body: res.ok ? res.data : null };
  } catch {
    return { ok: false, body: null };
  }
}

async function sendJson(url: string, method: 'PUT' | 'POST', payload: unknown): Promise<{ ok: boolean; body: any }> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => null);
    return { ok: res.ok, body };
  } catch {
    return { ok: false, body: { message: 'The server could not be reached. Check your connection and try again.' } };
  }
}

/** Thrown when a part of the profile has no last known answer, so nothing is shown before the server replies. */
class NoSnapshot extends Error {}
async function readSnapshot(url: string): Promise<{ ok: boolean; body: any }> {
  const body = getCachedSnapshot<any>(url);
  if (body === undefined) throw new NoSnapshot();
  return { ok: true, body };
}

async function loadProfile(force: boolean, getJson = getJsonFresh): Promise<{ data: ProfileData | null; error: string | null }> {
  const me = await fetchAuthMe({ force });
  const user: AccountUser | undefined = me.ok ? me.data?.user : undefined;
  if (!user) {
    return { data: null, error: 'Your account details could not be loaded. Refresh the page or sign in again.' };
  }

  const audience = profileAudienceFor(user.actorCode);
  const sectionErrors: string[] = [];
  const [personRes, guardianRes, childrenRes, studentRes, teacherRes] = await Promise.all([
    getJson('/api/v1/profile'),
    audience === 'guardian' ? getJson('/api/v1/parents/profile') : Promise.resolve(null),
    audience === 'guardian' ? getJson('/api/v1/parents/children') : Promise.resolve(null),
    audience === 'student' ? getJson('/api/v1/students/me') : Promise.resolve(null),
    audience === 'teacher' ? getJson('/api/v1/teacher/profile') : Promise.resolve(null),
  ]);

  if (!personRes.ok) sectionErrors.push('contact details');
  if (guardianRes && !guardianRes.ok) sectionErrors.push('guardian details');
  if (childrenRes && !childrenRes.ok) sectionErrors.push('linked students');
  if (studentRes && !studentRes.ok) sectionErrors.push('enrollment record');
  if (teacherRes && !teacherRes.ok) sectionErrors.push('teaching record');

  const studentPayload = studentRes?.ok ? studentRes.body?.data ?? studentRes.body : null;

  return {
    data: {
      user,
      person: personRes.ok ? (personRes.body as PersonRecord) : null,
      guardian: guardianRes?.ok ? (guardianRes.body as GuardianRecord) : null,
      children: childrenRes?.ok && Array.isArray(childrenRes.body) ? (childrenRes.body as GuardianChildLink[]) : null,
      student: studentPayload
        ? {
            profile: studentPayload.profile ?? studentRes?.body?.student,
            enrollments: studentPayload.enrollments,
            guardians: studentPayload.guardians,
          }
        : null,
      teacher: teacherRes?.ok ? (teacherRes.body as TeacherRecord) : null,
      sectionErrors,
    },
    error: null,
  };
}

function Banner({ kind, children }: { kind: 'success' | 'error'; children: React.ReactNode }) {
  const styles =
    kind === 'success'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
      : 'bg-rose-50 border-rose-200 text-rose-800';
  const Icon = kind === 'success' ? CheckCircle2 : AlertTriangle;
  return (
    <div className={`flex items-start gap-2 p-3 rounded-xl border text-xs font-semibold ${styles}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon className="w-4 h-4 shrink-0 mt-px" />
      <span>{children}</span>
    </div>
  );
}

function PersonalTab({
  data,
  audience,
  onSaved,
}: {
  data: ProfileData;
  audience: ProfileAudience;
  onSaved: () => Promise<void>;
}) {
  const tr = useT();
  const person = data.person;
  const isStaffRecord = Boolean(person?.employeeId);
  const initialPhone = person?.phone || data.user.phone || '';
  const initialOffice = person?.officeLocation || '';
  const initialOccupation = data.guardian?.occupation || '';
  const initialChannel = data.guardian?.preferredChannel || 'EMAIL';

  const [phone, setPhone] = useState(initialPhone);
  const [officeLocation, setOfficeLocation] = useState(initialOffice);
  const [occupation, setOccupation] = useState(initialOccupation);
  const [preferredChannel, setPreferredChannel] = useState(initialChannel);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPhone(initialPhone);
    setOfficeLocation(initialOffice);
    setOccupation(initialOccupation);
    setPreferredChannel(initialChannel);
  }, [initialPhone, initialOffice, initialOccupation, initialChannel]);

  const contactChanged = phone !== initialPhone || (isStaffRecord && officeLocation.trim() !== initialOffice);
  const guardianChanged =
    audience === 'guardian' &&
    data.guardian !== null &&
    (occupation.trim() !== initialOccupation || preferredChannel !== initialChannel);
  const canEditContact = person !== null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone !== initialPhone && phone && !isValidEthiopianPhone(phone)) {
      toast.error(ETHIOPIAN_PHONE_FORMAT_MESSAGE);
      return;
    }
    setSaving(true);
    try {
      if (contactChanged) {
        const res = await sendJson('/api/v1/profile', 'PUT', {
          ...(phone !== initialPhone ? { phone } : {}),
          ...(isStaffRecord && officeLocation.trim() !== initialOffice ? { officeLocation: officeLocation.trim() } : {}),
        });
        if (!res.ok) {
          toast.error(apiErrorMessage(res.body, 'Your contact details could not be saved.'));
          return;
        }
      }
      if (guardianChanged) {
        const res = await sendJson('/api/v1/parents/profile', 'PUT', {
          occupation: occupation.trim(),
          preferredChannel,
        });
        if (!res.ok) {
          toast.error(apiErrorMessage(res.body, 'Your guardian details could not be saved.'));
          return;
        }
      }
      clearAuthMeCache();
      await onSaved();
      toast.success(tr('Your profile has been updated.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 bg-white border-stitch-border space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">{tr('Personal information')}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {tr('Name, username and login email are managed by the school office.')}
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <InfoTile label={tr('Full name')} value={person?.fullName || data.user.name} />
          <InfoTile label={tr('Username')} value={data.user.username ? `@${data.user.username}` : ''} mono />
          <InfoTile label={tr('Email')} value={person?.email || data.user.email} />
          <InfoTile label={tr('Role')} value={profileRoleName(data.user.actorCode, data.user.roleTitle)} />
          {person?.department && audience !== 'student' && audience !== 'guardian' ? (
            <InfoTile label={tr('Department')} value={person.department} />
          ) : null}
        </div>

        {canEditContact ? (
          <form onSubmit={save} className="grid md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <PhoneInput
              label={tr('Contact phone')}
              size="sm"
              value={phone}
              onChange={setPhone}
              disabled={saving}
            />
            {isStaffRecord && (
              <div className="space-y-1.5">
                <label htmlFor="profile-office" className="block text-xs font-semibold text-slate-700 tracking-wide">
                  {tr('Office location')}
                </label>
                <Input
                  id="profile-office"
                  value={officeLocation}
                  maxLength={120}
                  onChange={(e) => setOfficeLocation(e.target.value)}
                  disabled={saving}
                />
              </div>
            )}
            {audience === 'guardian' && data.guardian && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="profile-occupation" className="block text-xs font-semibold text-slate-700 tracking-wide">
                    {tr('Occupation')}
                  </label>
                  <Input
                    id="profile-occupation"
                    value={occupation}
                    maxLength={100}
                    onChange={(e) => setOccupation(e.target.value)}
                    disabled={saving}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="profile-channel" className="block text-xs font-semibold text-slate-700 tracking-wide">
                    {tr('Preferred contact channel for school staff')}
                  </label>
                  <select
                    id="profile-channel"
                    value={preferredChannel}
                    onChange={(e) => setPreferredChannel(e.target.value)}
                    disabled={saving}
                    className="w-full h-9 px-3 rounded-lg border border-stitch-border bg-white text-sm"
                  >
                    <option value="EMAIL">{tr('Email')}</option>
                    <option value="SMS">{tr('SMS / phone call')}</option>
                    <option value="PORTAL">{tr('Portal messages')}</option>
                  </select>
                </div>
              </>
            )}
            <div className="md:col-span-2 flex justify-end">
              <Button
                type="submit"
                disabled={saving || (!contactChanged && !guardianChanged)}
                className="bg-stitch-primary text-white text-xs font-bold"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
                {saving ? tr('Saving…') : tr('Save changes')}
              </Button>
            </div>
          </form>
        ) : (
          <Banner kind="error">{tr('Your contact details could not be loaded, so they cannot be edited right now.')}</Banner>
        )}
      </Card>

      {audience === 'staff' && person && <StaffEmploymentSection staff={person} />}
      {audience === 'teacher' && data.teacher && <TeacherSection teacher={data.teacher} />}
      {audience === 'guardian' && data.children && <GuardianChildrenSection links={data.children} />}
      {audience === 'student' && data.student && <StudentSection student={data.student} />}
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  disabled?: boolean;
}) {
  const tr = useT();
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 tracking-wide">
        {tr(label)}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="pr-10"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
          aria-label={visible ? tr('Hide {0}', [label.toLowerCase()]) : tr('Show {0}', [label.toLowerCase()])}
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

function PasswordTab({ onChanged }: { onChanged: () => Promise<void> }) {
  const tr = useT();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validatePasswordChange({ currentPassword, newPassword, confirmPassword });
    if (problem) {
      toast.error(problem);
      return;
    }
    setBusy(true);
    try {
      const res = await sendJson('/api/v1/auth/change-password', 'POST', {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (!res.ok) {
        toast.error(apiErrorMessage(res.body, 'Your password could not be changed.'));
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      clearAuthMeCache();
      await onChanged();
      toast.success(tr('Your password has been changed. Every other signed-in session has been signed out.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6 bg-white border-stitch-border space-y-4 max-w-2xl">
      <div>
        <h2 className="text-sm font-bold text-slate-900">{tr('Change password')}</h2>
        <p className="text-xs text-slate-500 mt-1">
          {tr('Enter your current password, then choose a new one. Changing your password signs out your other sessions; this session stays signed in.')}
        </p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <PasswordField
          id="profile-current-password"
          label={tr('Current password')}
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
          disabled={busy}
        />
        <PasswordField
          id="profile-new-password"
          label={tr('New password')}
          value={newPassword}
          onChange={setNewPassword}
          autoComplete="new-password"
          disabled={busy}
        />
        <PasswordField
          id="profile-confirm-password"
          label={tr('Confirm new password')}
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
          disabled={busy}
        />
        <ul className="text-[11px] text-slate-500 list-disc pl-5 space-y-0.5">
          {PASSWORD_POLICY_HINTS.map((hint) => (
            <li key={hint}>{tr(hint)}</li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy} className="bg-stitch-primary text-white text-xs font-bold">
            {busy ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5 mr-1.5" />}
            {busy ? tr('Updating…') : tr('Update password')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function SecurityTab({ user }: { user: AccountUser }) {
  const tr = useT();
  const roleNames = profileRoleNames(user.actorCode, user.roles);
  const appointments = (user.appointments ?? []).filter((a) => !a.status || a.status === 'Active');
  return (
    <Card className="p-6 bg-white border-stitch-border space-y-4">
      <div>
        <h2 className="text-sm font-bold text-slate-900">{tr('Account & security')}</h2>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <InfoTile label={tr('Role')} value={profileRoleName(user.actorCode, user.roleTitle)} />
        {roleNames.length > 1 ? <InfoTile label={tr('All roles')} value={roleNames.join(', ')} /> : null}
        <InfoTile label={tr('Username')} value={user.username ? `@${user.username}` : ''} mono />
        <InfoTile label={tr('Login email')} value={user.email} />
        <InfoTile label={tr('Account status')} value={readable(user.status)} />
        <InfoTile label={tr('Last sign-in')} value={formatDateTime(user.lastLoginAt)} />
        <InfoTile label={tr('Two-step verification')} value={user.mfaEnabled ? 'Enabled' : 'Not enabled'} />
        <InfoTile
          label={tr('Password')}
          value={user.mustChangePassword ? 'Temporary password: change it now' : 'Set by you'}
        />
      </div>
      {appointments.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase text-slate-500">{tr('Active appointments')}</p>
          {appointments.map((apt) => (
            <div key={apt.id} className="p-3 rounded-xl border border-slate-100 bg-slate-50 text-xs font-semibold text-slate-800">
              {tr(readable(apt.appointmentType))}
              {apt.endDate ? <span className="font-normal text-slate-500">{' '}{tr('· until {0}', [formatDateTime(apt.endDate).split(',')[0]])}</span> : null}
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-500">
        {tr('If you notice a sign-in you do not recognise, change your password straight away: that signs out every other session on your account.')}
      </p>
    </Card>
  );
}

/**
 * The one profile experience for every actor, student and guardian. Rendered at /profile and by every
 * /<role>/profile route. Tabs: personal information, change password, account & security, notification
 * preferences, selectable with ?tab=personal|password|security|notifications.
 */
export function UnifiedProfile() {
  const tr = useT();
  const [tab, setTab] = useState<ProfileTab>('personal');
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const syncFromUrl = () => setTab(resolveProfileTab(new URLSearchParams(window.location.search).get('tab')));
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  const refresh = useCallback(async (force: boolean) => {
    const result = await loadProfile(force);
    if (result.data) setData(result.data);
    setError(result.error);
  }, []);

  useEffect(() => {
    let active = true;
    let fresh = false;
    // The profile as last seen appears at once; the server's answer replaces it.
    loadProfile(false, readSnapshot)
      .then((result) => {
        if (!active || fresh || !result.data) return;
        setData(result.data);
        setLoading(false);
      })
      .catch(() => undefined);
    loadProfile(false)
      .then((result) => {
        if (!active) return;
        fresh = true;
        setData(result.data);
        setError(result.error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectTab = (next: ProfileTab) => {
    setTab(next);
    if (typeof window !== 'undefined') {
      window.history.replaceState(window.history.state, '', profileTabHref(window.location.pathname, window.location.search, next));
    }
  };

  const user = data?.user;
  const audience = profileAudienceFor(user?.actorCode);
  const displayName = data?.person?.fullName || user?.name || user?.username || '';

  return (
    <div className="max-w-5xl space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-stitch-border pb-4">
        <div className="w-14 h-14 rounded-2xl bg-stitch-primary text-white flex items-center justify-center text-lg font-bold shrink-0">
          {user ? initialsOf(displayName) : <UserCircle2 className="w-7 h-7" />}
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 font-heading truncate">{displayName || tr('My profile')}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {user ? (
              <>
                <span className="font-semibold text-slate-700">{tr(profileRoleName(user.actorCode, user.roleTitle))}</span>
                {user.username ? <span className="font-mono"> · @{user.username}</span> : null}
              </>
            ) : (
              tr('Your account, password and notification settings.')
            )}
          </p>
        </div>
      </div>

      <nav aria-label={tr('Profile sections')} className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {profileTabsFor([user?.actorCode, ...(user?.roles ?? [])]).map((key) => {
          const Icon = TAB_ICONS[key];
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors ${
                active
                  ? 'bg-stitch-primary text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-stitch-border hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tr(PROFILE_TAB_LABELS[key])}
            </button>
          );
        })}
      </nav>

      {user?.mustChangePassword && tab !== 'password' && (
        <Banner kind="error">
          {tr('You are using a temporary password.')}{' '}
          <button type="button" className="underline font-bold" onClick={() => selectTab('password')}>
            {tr('Change it now')}
          </button>
          .
        </Banner>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-stitch-primary" aria-label={tr('Loading profile')} />
        </div>
      ) : !data ? (
        <Banner kind="error">{tr(error) || tr('Your profile could not be loaded.')}</Banner>
      ) : (
        <div role="tabpanel" aria-label={tr(PROFILE_TAB_LABELS[tab])} className="space-y-4">
          {data.sectionErrors.length > 0 && tab === 'personal' && (
            <Banner kind="error">
              {tr('Some details could not be loaded ({0}). Refresh the page to try again.', [data.sectionErrors.join(', ')])}
            </Banner>
          )}
          {tab === 'personal' && <PersonalTab data={data} audience={audience} onSaved={() => refresh(true)} />}
          {tab === 'password' && <PasswordTab onChanged={() => refresh(true)} />}
          {tab === 'security' && <SecurityTab user={data.user} />}
          {tab === 'notifications' && <NotificationPreferencesPanel />}
          {tab === 'signature' && <SignaturePanel />}
        </div>
      )}
    </div>
  );
}
