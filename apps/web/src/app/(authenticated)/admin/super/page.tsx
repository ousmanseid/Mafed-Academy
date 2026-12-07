'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Shield,
  RefreshCw,
  FileText,
  Users,
  Lock,
  Database,
  Activity,
  UserX,
  UserCheck,
  UserPlus,
  Key,
  Search,
  Filter,
  Trash2,
  Edit3,
  CheckCircle,
  AlertTriangle,
  X,
  Copy,
  Check,
  Mail,
  Phone,
  Building2,
  Sparkles,
  Clock,
  GraduationCap,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ActorCode } from '@mafed/shared';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';

export interface ActorAccount {
  id: string;
  actorCode: ActorCode;
  roleTitle: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  department?: string;
  status: 'Active' | 'PendingActivation' | 'Suspended' | 'Locked' | 'Archived' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  mustChangePassword?: boolean;
  isProtected?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface SystemMetrics {
  totalActors: number;
  activeActors: number;
  suspendedActors: number;
  inactiveActors?: number;
  totalStudents: number;
  auditLogsCount: number;
  systemHealth: string;
  lastSyncedAt: string;
}

export interface AuditLogItem {
  id: string;
  timestamp: string;
  actorCode: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}

const SYSTEM_ROLE_OPTIONS = [
  { code: ActorCode.ACT_01, title: 'Super Administrator', dept: 'Executive Administration' },
  { code: ActorCode.ACT_03, title: 'School Director', dept: 'School Leadership' },
  { code: ActorCode.ACT_04, title: 'Chief Registrar', dept: 'Office of the Registrar' },
  { code: ActorCode.ACT_05, title: 'Admissions Officer', dept: 'Admissions & Enrollment' },
  { code: ActorCode.ACT_06, title: 'HR Manager', dept: 'Human Resources' },
  { code: ActorCode.ACT_07, title: 'Finance Officer', dept: 'Finance & Treasury' },
  { code: ActorCode.ACT_08, title: 'Subject Teacher', dept: 'Academic Faculty' },
  { code: ActorCode.ACT_09, title: 'Department Head', dept: 'Academic Departments' },
  { code: ActorCode.ACT_10, title: 'Grade Level Head', dept: 'Academic Coordination' },
  { code: ActorCode.ACT_14, title: 'IT Support Specialist', dept: 'Information Technology' },
  { code: ActorCode.ACT_15, title: 'School Board Member', dept: 'Governance Board' },
  { code: ActorCode.ACT_16, title: 'Internal Auditor', dept: 'Compliance & Audit' },
];

function extractErrorMessage(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (typeof data.message === 'string') return data.message;
  if (Array.isArray(data.message)) return data.message.join(', ');
  if (typeof data.error === 'string') return data.error;
  if (data.error && typeof data.error.message === 'string') return data.error.message;
  if (typeof data.error === 'object' && data.error !== null) {
    try {
      return JSON.stringify(data.error);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export default function SuperAdminConsolePage() {
  const [activeTab, setActiveTab] = useState<'actors' | 'audit' | 'roles' | 'overview'>('actors');
  const [actors, setActors] = useState<ActorAccount[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics>({
    totalActors: 0,
    activeActors: 0,
    suspendedActors: 0,
    totalStudents: 0,
    auditLogsCount: 0,
    systemHealth: 'OPERATIONAL',
    lastSyncedAt: new Date().toISOString(),
  });
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ALL');
  // Server-side search/filter/paging: the full account list was 4 MB at ~7,200 accounts.
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actorLimit, setActorLimit] = useState(200);
  const [actorTotal, setActorTotal] = useState<number | null>(null);
  const [roleCounts, setRoleCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const actorsUrl = useMemo(() => {
    const p = new URLSearchParams();
    if (debouncedSearch) p.set('search', debouncedSearch);
    if (selectedRoleFilter !== 'ALL') p.set('roleCode', selectedRoleFilter);
    if (selectedStatusFilter !== 'ALL') p.set('status', selectedStatusFilter);
    p.set('limit', String(actorLimit));
    return `/api/v1/superadmin/actors?${p.toString()}`;
  }, [debouncedSearch, selectedRoleFilter, selectedStatusFilter, actorLimit]);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [activeActor, setActiveActor] = useState<ActorAccount | null>(null);

  // Form states for creation
  const [createRoleCode, setCreateRoleCode] = useState<string>(ActorCode.ACT_04);
  const [createRoleTitle, setCreateRoleTitle] = useState('Chief Registrar');
  const [createFullName, setCreateFullName] = useState('');
  const [createUsername, setCreateUsername] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createDepartment, setCreateDepartment] = useState('Office of the Registrar');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form states for edit
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editRoleCode, setEditRoleCode] = useState<string>('');
  const [editRoleTitle, setEditRoleTitle] = useState('');

  // Success credential display card
  const [credentialCard, setCredentialCard] = useState<{
    username: string;
    temporaryPassword: string;
    fullName: string;
    roleTitle: string;
    email: string;
    emailSent: boolean;
    emailStatus: string;
  } | null>(null);

  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Fetch real actors and telemetry from API
  const fetchActorsAndMetrics = useCallback(async (force = false) => {
    const cached = !force ? getCachedSnapshot<any>(actorsUrl) : undefined;
    if (!cached) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/superadmin/actors');
      const { ok, data } = await cachedJsonFetch<any>(actorsUrl, {
        ttlMs: 15_000,
        force,
      });
      const rawActors = data?.actors || data?.data?.actors || [];
      const summary = data?.summary || data?.data?.metrics;
      if (ok) {
        // The API returns the primary role as roleCode; the page reads actorCode.
        setActors(rawActors.map((a: any) => ({ ...a, actorCode: a.actorCode ?? a.roleCode ?? '' })));
        setActorTotal(typeof data?.total === 'number' ? data.total : rawActors.length);
        setRoleCounts(data?.roleCounts ?? null);
        if (summary) {
          setMetrics((prev) => ({
            ...prev,
            totalActors: summary.totalActors ?? prev.totalActors,
            activeActors: summary.activeActors ?? prev.activeActors,
            suspendedActors: summary.suspendedActors ?? prev.suspendedActors,
            inactiveActors: (summary.pendingActivation ?? 0) + (summary.archivedActors ?? 0),
          }));
        }
      } else {
        setNotice({ type: 'error', message: extractErrorMessage(data, 'Failed to fetch actors from live database.') });
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Network error fetching actors.' });
    } finally {
      setIsLoading(false);
    }
  }, [actorsUrl]);

  // Fetch real audit logs
  const fetchAuditLogs = useCallback(async (force = false) => {
    try {
      if (force) invalidateClientCache('/api/v1/superadmin/audit');
      const { ok, data } = await cachedJsonFetch<any>('/api/v1/superadmin/audit?limit=100', {
        ttlMs: 15_000,
        force,
      });
      if (ok && data) {
        setAuditLogs(data.logs || data.data || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchActorsAndMetrics();
    fetchAuditLogs();
  }, [fetchActorsAndMetrics, fetchAuditLogs]);

  // Handle role change in create modal
  const handleRoleSelection = (code: string) => {
    setCreateRoleCode(code);
    const found = SYSTEM_ROLE_OPTIONS.find((r) => r.code === code);
    if (found) {
      setCreateRoleTitle(found.title);
      setCreateDepartment(found.dept);
    }
  };

  // Handle Auto-Generating suggested username
  const handleFullNameChange = (name: string) => {
    setCreateFullName(name);
    if (!createUsername || createUsername.startsWith('actor.')) {
      const parts = name.trim().toLowerCase().split(/\s+/);
      if (parts.length > 0 && parts[0]) {
        const rolePrefix =
          createRoleCode === ActorCode.ACT_04
            ? 'registrar'
            : createRoleCode === ActorCode.ACT_07
              ? 'finance'
              : createRoleCode === ActorCode.ACT_08
                ? 'teacher'
                : createRoleCode === ActorCode.ACT_09
                  ? 'dept'
                  : createRoleCode === ActorCode.ACT_05
                    ? 'admission'
                    : 'staff';
        const cleanName = parts[0].replace(/[^a-z0-9]/g, '');
        setCreateUsername(`${rolePrefix}.${cleanName}`);
      }
    }
  };

  // Submit Create Actor
  const handleCreateActor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createFullName || !createUsername || !createEmail || !createPhone) {
      setNotice({ type: 'error', message: 'Please fill in all mandatory actor details.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/superadmin/actors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roleCode: createRoleCode,
          title: createRoleTitle,
          fullName: createFullName,
          username: createUsername,
          email: createEmail,
          phone: createPhone,
          department: createDepartment,
          sendInviteEmail: true,
        }),
      });

      const data = await res.json();
      const createdActor = data?.actor || data?.data?.actor;
      if (res.ok && data.success && createdActor) {
        setCredentialCard({
          username: createdActor.username,
          temporaryPassword: '',
          fullName: createdActor.fullName,
          roleTitle: createdActor.roleTitle,
          email: createdActor.email,
          emailSent: Boolean(data.inviteSent ?? data.data?.emailSent),
          emailStatus: data.emailStatus || data.data?.emailStatus || 'SMTP_NOT_CONFIGURED',
        });

        setNotice({
          type: 'success',
          message: `Official actor account created for ${createdActor.fullName} (${createdActor.username})! Credentials issued.`,
        });

        setIsCreateModalOpen(false);
        // Reset form
        setCreateFullName('');
        setCreateUsername('');
        setCreateEmail('');
        setCreatePhone('');
        setCreateDepartment('');
        invalidateClientCache('/api/v1/superadmin/');
        await Promise.all([fetchActorsAndMetrics(true), fetchAuditLogs(true)]);
      } else {
        setNotice({ type: 'error', message: extractErrorMessage(data, 'Failed to create actor account.') });
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Network error creating actor.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (actor: ActorAccount) => {
    setActiveActor(actor);
    setEditFullName(actor.fullName);
    setEditPhone(actor.phone);
    setEditDepartment(actor.department || '');
    setEditRoleCode(actor.actorCode);
    setEditRoleTitle(actor.roleTitle);
    setIsEditModalOpen(true);
  };

  // Submit Edit Actor
  const handleUpdateActor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeActor) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/v1/superadmin/actors/${encodeURIComponent(activeActor.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: editFullName,
          phone: editPhone,
          department: editDepartment,
          roleCode: editRoleCode,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setNotice({ type: 'success', message: `Actor "${editFullName}" updated successfully.` });
        setIsEditModalOpen(false);
        invalidateClientCache('/api/v1/superadmin/');
        await Promise.all([fetchActorsAndMetrics(true), fetchAuditLogs(true)]);
      } else {
        setNotice({ type: 'error', message: extractErrorMessage(data, 'Failed to update actor.') });
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Network error updating actor.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle Actor Status (Active / Suspended / Archived)
  const handleStatusToggle = async (actor: ActorAccount, targetStatus: string) => {
    if (actor.isProtected && targetStatus !== 'Active') {
      setNotice({ type: 'error', message: 'The primary Super Administrator account cannot be deactivated or suspended.' });
      return;
    }

    const mappedStatus =
      targetStatus === 'ACTIVE'
        ? 'Active'
        : targetStatus === 'SUSPENDED'
          ? 'Suspended'
          : targetStatus === 'INACTIVE'
            ? 'Suspended'
            : targetStatus;

    try {
      const res = await fetch(`/api/v1/superadmin/actors/${encodeURIComponent(actor.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: mappedStatus }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setNotice({
          type: 'success',
          message: `Actor account "${actor.fullName}" status updated to ${mappedStatus}.`,
        });
        invalidateClientCache('/api/v1/superadmin/');
        await Promise.all([fetchActorsAndMetrics(true), fetchAuditLogs(true)]);
      } else {
        setNotice({ type: 'error', message: extractErrorMessage(data, 'Failed to update actor status.') });
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Network error updating status.' });
    }
  };

  // Submit One-Time Recovery Email Link
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeActor) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/superadmin/actors/${encodeURIComponent(activeActor.id)}/reset-password`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        },
      );

      const data = await res.json();
      if (res.ok && data.success) {
        setCredentialCard({
          username: activeActor.username,
          temporaryPassword: '',
          fullName: activeActor.fullName,
          roleTitle: activeActor.roleTitle,
          email: activeActor.email,
          emailSent: Boolean(data.emailSent),
          emailStatus: data.emailStatus || (data.emailSent ? 'SENT' : 'SMTP_NOT_CONFIGURED'),
        });

        setNotice({
          type: 'success',
          message: `One-time password reset link generated for "${activeActor.fullName}" and previous sessions revoked.`,
        });

        setIsResetPasswordModalOpen(false);
        invalidateClientCache('/api/v1/superadmin/');
        await Promise.all([fetchActorsAndMetrics(true), fetchAuditLogs(true)]);
      } else {
        setNotice({ type: 'error', message: extractErrorMessage(data, 'Failed to issue password recovery.') });
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Network error resetting password.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Delete Actor
  const handleDeleteActor = async () => {
    if (!activeActor) return;
    if (activeActor.isProtected) {
      setNotice({ type: 'error', message: 'The primary Super Administrator account is protected and cannot be deleted.' });
      setIsDeleteModalOpen(false);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/v1/superadmin/actors?id=${activeActor.id}`, {
        method: 'DELETE',
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setNotice({
          type: 'success',
          message: `Actor account "${activeActor.fullName}" (${activeActor.username}) deleted permanently from the database.`,
        });
        setIsDeleteModalOpen(false);
        setActiveActor(null);
        invalidateClientCache('/api/v1/superadmin/');
        await Promise.all([fetchActorsAndMetrics(true), fetchAuditLogs(true)]);
      } else {
        setNotice({ type: 'error', message: extractErrorMessage(data, 'Failed to delete actor.') });
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Network error deleting actor.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filtered actors list
  const filteredActors = actors.filter((a) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      a.fullName.toLowerCase().includes(q) ||
      a.username.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      (a.department && a.department.toLowerCase().includes(q)) ||
      a.phone.includes(q);

    const matchesRole =
      selectedRoleFilter === 'ALL' || a.actorCode === selectedRoleFilter;

    // Status is filtered server-side (the page's ACTIVE/INACTIVE groups differ from DB statuses).
    const matchesStatus = true;

    return matchesSearch && matchesRole && matchesStatus;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Page Title & Status Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Shield className="w-4 h-4" />
            <span>Master System Administration &bull; ACT-01</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Super Administrator Command Console
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Central identity management, actor provisioning, and tamper-evident forensic audit monitoring
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            onClick={() => setIsCreateModalOpen(true)}
            className="bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-sm"
          >
            <UserPlus className="w-4 h-4 text-stitch-gold" />
            <span>Create New Actor</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchActorsAndMetrics(true);
              void fetchAuditLogs(true);
            }}
            disabled={isLoading}
            className="text-xs flex items-center gap-1.5 border-slate-300 bg-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Live Database</span>
          </Button>
        </div>
      </div>

      {/* Privilege Banner (UP-2 & BR-030) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_01}
        customNotice="Super Administrator Authority: Full administrative and actor lifecycle control. Responsible for provisioning and managing institutional staff accounts (Registrar, Finance, Teacher, Department Head). All actions are permanently recorded in the forensic audit ledger."
      />

      {/* Action Notification */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between shadow-xs ${notice.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
        >
          <span className="flex items-center gap-2 font-semibold">
            {notice.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600" />
            )}
            {typeof notice.message === 'string' ? notice.message : String(notice.message)}
          </span>
          <button onClick={() => setNotice(null)} className="font-bold hover:underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Credential Confirmation Card (when actor created or password reset) */}
      {credentialCard && (
        <Card className="p-6 bg-emerald-50/80 border-2 border-emerald-400 shadow-sm rounded-2xl relative">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-emerald-200 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base font-extrabold text-emerald-950 font-heading">
                  Actor Account Credentials Provisioned
                </h3>
                <Badge variant="verified" className="bg-emerald-700 text-white font-bold text-[10px]">
                  Database Minted
                </Badge>
                {credentialCard.emailSent ? (
                  <Badge variant="verified" className="bg-[#07102E] text-white font-bold text-[10px]">
                    <Mail className="w-3 h-3 mr-1 inline" /> Email Delivered
                  </Badge>
                ) : (
                  <Badge variant="warning" className="bg-amber-600 text-white font-bold text-[10px]">
                    Email Queued
                  </Badge>
                )}
              </div>
              <p className="text-xs text-emerald-800">
                Official credentials issued for <strong>{credentialCard.fullName}</strong> ({credentialCard.roleTitle}). The actor can immediately log in.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCredentialCard(null)}
              className="text-xs border-emerald-300 text-emerald-900 hover:bg-emerald-100"
            >
              Close Notice
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 text-xs">
            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 block font-medium">Actor Name:</span>
              <span className="text-sm font-bold text-slate-900 mt-0.5 block">{credentialCard.fullName}</span>
            </div>

            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 block font-medium">Username:</span>
              <div className="flex items-center justify-between mt-0.5">
                <code className="text-sm font-mono font-bold text-emerald-800">{credentialCard.username}</code>
                <button
                  type="button"
                  onClick={() => copyToClipboard(credentialCard.username, 'cred-username')}
                  className="text-emerald-700 hover:text-emerald-900 p-1"
                  title="Copy Username"
                >
                  {copiedField === 'cred-username' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 block font-medium">Credential Policy:</span>
              <div className="mt-1 text-xs font-bold text-emerald-800">
                One-time /activate link ({credentialCard.emailStatus})
              </div>
            </div>

            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 block font-medium">Recipient Email:</span>
              <span className="text-xs font-mono font-semibold text-slate-800 mt-1 block truncate">
                {credentialCard.email}
              </span>
            </div>
          </div>
        </Card>
      )}

      {/* Real Live Database Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Real Staff Actors</span>
            <Users className="w-4 h-4 text-stitch-primary" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2 font-mono">
            {metrics.totalActors}
          </div>
          <p className="text-[11px] text-emerald-700 font-semibold mt-1">
            {metrics.activeActors} Active in Database
          </p>
        </Card>

        <Card className="p-5 bg-white border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Enrolled Students</span>
            <GraduationCap className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2 font-mono">
            {metrics.totalStudents}
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-1">
            Real Student Records
          </p>
        </Card>

        <Card className="p-5 bg-white border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Forensic Audit Logs</span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2 font-mono">
            {metrics.auditLogsCount}
          </div>
          <p className="text-[11px] text-blue-700 font-semibold mt-1">
            Tamper-Evident Ledger
          </p>
        </Card>

        <Card className="p-5 bg-white border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>System State</span>
            <Activity className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-lg font-black text-emerald-700 mt-2 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>OPERATIONAL</span>
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-1">
            Zero Mock Data
          </p>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          onClick={() => setActiveTab('actors')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors ${activeTab === 'actors'
            ? 'border-stitch-primary text-stitch-primary'
            : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
        >
          <Users className="w-4 h-4" />
          <span>Actor Management ({actorTotal ?? actors.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors ${activeTab === 'audit'
            ? 'border-stitch-primary text-stitch-primary'
            : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
        >
          <FileText className="w-4 h-4" />
          <span>Forensic Audit Trail ({auditLogs.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('roles')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors ${activeTab === 'roles'
            ? 'border-stitch-primary text-stitch-primary'
            : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
        >
          <Shield className="w-4 h-4" />
          <span>Role &amp; Authority Matrix</span>
        </button>
      </div>

      {/* TAB 1: ACTOR MANAGEMENT */}
      {activeTab === 'actors' && (
        <div className="space-y-4">
          {actorTotal !== null && actorTotal > actors.length && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
              <span>
                Showing {actors.length} of {actorTotal} matching accounts. Search or filter to narrow the list.
              </span>
              <button
                type="button"
                onClick={() => setActorLimit((n) => Math.min(n + 200, 1000))}
                disabled={actorLimit >= 1000 || isLoading}
                className="font-bold text-blue-700 underline disabled:opacity-50"
              >
                Show more
              </button>
            </div>
          )}
          {/* Filters Bar */}
          <Card className="p-4 bg-white border-slate-200 shadow-2xs">
            <div className="flex flex-col md:flex-row items-center justify-between gap-3">
              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search by name, username, email, phone..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <select
                  value={selectedRoleFilter}
                  onChange={(e) => setSelectedRoleFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
                >
                  <option value="ALL">All Roles</option>
                  {SYSTEM_ROLE_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.title} ({r.code})
                    </option>
                  ))}
                </select>

                <select
                  value={selectedStatusFilter}
                  onChange={(e) => setSelectedStatusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                  <option value="SUSPENDED">Suspended</option>
                </select>

                <Button
                  onClick={() => setIsCreateModalOpen(true)}
                  size="sm"
                  className="bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Actor</span>
                </Button>
              </div>
            </div>
          </Card>

          {/* Real Actors Table */}
          <Card className="bg-white border-slate-200 overflow-hidden shadow-2xs rounded-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Actor / Identity</th>
                    <th className="py-3 px-4">Role &amp; Code</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Account Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredActors.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No actor accounts found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredActors.map((actor) => (
                      <tr key={actor.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-stitch-primary-100 text-stitch-primary font-bold flex items-center justify-center text-xs">
                              {actor.fullName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                <span>{actor.fullName}</span>
                                {actor.isProtected && (
                                  <Badge className="bg-amber-100 text-amber-800 text-[9px] px-1.5 py-0 font-bold border-amber-300">
                                    Primary Root
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                @{actor.username}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-semibold text-slate-800 block">{actor.roleTitle}</span>
                          <span className="font-mono text-[10px] text-slate-500 font-bold">{actor.actorCode}</span>
                        </td>

                        <td className="py-3 px-4 text-slate-600">
                          {actor.department || '—'}
                        </td>

                        <td className="py-3 px-4">
                          <div className="text-[11px] text-slate-700">{actor.email}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{actor.phone}</div>
                        </td>

                        <td className="py-3 px-4">
                          {actor.status === 'Active' || actor.status === ('ACTIVE' as any) ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                              Active
                            </span>
                          ) : actor.status === 'Suspended' || actor.status === ('SUSPENDED' as any) ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                              Suspended
                            </span>
                          ) : actor.status === 'Locked' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                              Locked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                              {actor.status}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(actor)}
                              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                              title="Edit Actor"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setActiveActor(actor);
                                setIsResetPasswordModalOpen(true);
                              }}
                              className="p-1.5 text-amber-600 hover:text-amber-800 hover:bg-amber-50 rounded-lg transition-colors"
                              title="Issue Password Recovery Link"
                            >
                              <Key className="w-3.5 h-3.5" />
                            </button>

                            {actor.status === 'Active' || actor.status === ('ACTIVE' as any) ? (
                              <button
                                type="button"
                                disabled={actor.isProtected}
                                onClick={() => handleStatusToggle(actor, 'Suspended')}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-30 disabled:pointer-events-none"
                                title="Suspend Account"
                              >
                                <UserX className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStatusToggle(actor, 'Active')}
                                className="p-1.5 text-emerald-600 hover:text-emerald-800 hover:bg-[#F2F4FA] rounded-lg transition-colors"
                                title="Reactivate Account"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {!actor.isProtected && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveActor(actor);
                                  setIsDeleteModalOpen(true);
                                }}
                                className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                title="Delete Account"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: FORENSIC AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <Card className="bg-white border-slate-200 overflow-hidden shadow-2xs rounded-xl">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 font-heading">
              Forensic Audit Events Ledger
            </h3>
            <span className="text-xs text-slate-500 font-medium">
              Real-time audit entries recorded across all actors
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Action Code</th>
                  <th className="py-2.5 px-4">Entity</th>
                  <th className="py-2.5 px-4">Audit Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 font-sans">
                      No forensic audit entries recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-bold text-slate-900">{log.actorName}</span>{' '}
                        <span className="text-slate-500">[{log.actorCode}]</span>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {log.entityType} ({log.entityId})
                      </td>
                      <td className="py-2.5 px-4 font-sans text-slate-700">
                        {log.details}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: ROLE & PERMISSION MATRIX */}
      {activeTab === 'roles' && (
        <Card className="p-6 bg-white border-slate-200 shadow-2xs rounded-xl">
          <h3 className="text-sm font-bold text-slate-900 font-heading mb-4">
            Institutional Role &amp; Access Authority Matrix
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {SYSTEM_ROLE_OPTIONS.map((role) => (
              <div key={role.code} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono font-bold text-stitch-primary text-sm">{role.code}</span>
                  <Badge className="bg-slate-200 text-slate-800 text-[10px] font-bold">System Role</Badge>
                </div>
                <h4 className="font-bold text-slate-900 text-sm">{role.title}</h4>
                <p className="text-slate-500 text-[11px] mt-1">Department: {role.dept}</p>
                <div className="mt-3 pt-3 border-t border-slate-200/80 flex items-center justify-between">
                  <span className="text-[10px] text-slate-500">
                    Accounts: {roleCounts?.[role.code] ?? actors.filter((a) => a.actorCode === role.code).length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCreateRoleCode(role.code);
                      setCreateRoleTitle(role.title);
                      setCreateDepartment(role.dept);
                      setIsCreateModalOpen(true);
                    }}
                    className="text-stitch-primary font-bold hover:underline text-[11px] flex items-center gap-1"
                  >
                    <span>+ Add {role.title}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: CREATE NEW ACTOR */}
      {/* ========================================================================= */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto animate-fade-in-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-stitch-primary" />
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Create New System Actor Account
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateActor} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Select System Role</label>
                <select
                  value={createRoleCode}
                  onChange={(e) => handleRoleSelection(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg bg-white font-medium focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                >
                  {SYSTEM_ROLE_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.title} ({r.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Actor Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Meseret Berhanu Kassa"
                  value={createFullName}
                  onChange={(e) => handleFullNameChange(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. registrar.meseret"
                    value={createUsername}
                    onChange={(e) => setCreateUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                    className="w-full p-2 border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Official Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. meseret@mafed.edu.et"
                    value={createEmail}
                    onChange={(e) => setCreateEmail(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="+251911223344"
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Department</label>
                  <input
                    type="text"
                    value={createDepartment}
                    onChange={(e) => setCreateDepartment(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
                <Mail className="w-4 h-4 text-stitch-primary shrink-0 mt-0.5" />
                <span>
                  The account is stored as PendingActivation with a one-time activation email link sent via SMTP so the actor configures their own private 12+ character password.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCreateModalOpen(false)}
                  disabled={isSubmitting}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold px-4"
                >
                  {isSubmitting ? 'Creating in Database...' : 'Create Actor Account'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: EDIT ACTOR */}
      {/* ========================================================================= */}
      {isEditModalOpen && activeActor && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fade-in-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900 font-heading">
                Edit Actor: {activeActor.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateActor} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Phone</label>
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Department</label>
                <input
                  type="text"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditModalOpen(false)}
                  disabled={isSubmitting}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold"
                >
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: RESET PASSWORD */}
      {/* ========================================================================= */}
      {isResetPasswordModalOpen && activeActor && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fade-in-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div className="flex items-center gap-2 text-amber-700">
                <Key className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Reset Password: {activeActor.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsResetPasswordModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-4 text-xs">
              <p className="text-slate-600">
                Issuing a recovery reset for <strong>@{activeActor.username}</strong> revokes all active sessions immediately and emails a 24-hour one-time password setup link to <strong>{activeActor.email}</strong>.
              </p>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsResetPasswordModalOpen(false)}
                  disabled={isSubmitting}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                >
                  {isSubmitting ? 'Dispatching...' : 'Send Reset Link'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: DELETE CONFIRMATION */}
      {/* ========================================================================= */}
      {isDeleteModalOpen && activeActor && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-red-200 animate-fade-in-up">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-slate-900 font-heading">
                Delete Actor Account?
              </h3>
            </div>

            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Are you sure you want to permanently delete the account for <strong>{activeActor.fullName}</strong> (<code>{activeActor.username}</code>)?
              This actor will lose immediate access to the system. This action is permanently audited.
            </p>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDeleteModalOpen(false)}
                disabled={isSubmitting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleDeleteActor}
                disabled={isSubmitting}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                {isSubmitting ? 'Deleting...' : 'Confirm Deletion'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
