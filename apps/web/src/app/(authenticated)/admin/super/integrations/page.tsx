'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import {
  CheckCircle,
  RefreshCw,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import {
  getKelemeConfig,
  probeKelemeConfig,
  type KelemeEffectiveConfig,
  type KelemeProviderProbeResult,
} from '@/lib/keleme-client';
import { toast } from '@/lib/toast';
import { ActorCode } from '@mafed/shared';
import { useAuthenticatedUser } from '@/components/layout/authenticated-user-context';
import { readable } from '@/lib/display-text';
import { smsStateDetail, smsStateLabel } from '@/lib/sms-status';

export default function ApiIntegrationsPage() {
  const isSuperAdmin = useAuthenticatedUser()?.actorCode === ActorCode.ACT_01;
  const { telemetry, refresh } = useSuperAdminStore();
  const [kelemeConfig, setKelemeConfig] = useState<KelemeEffectiveConfig | null>(null);
  const [kelemeProbe, setKelemeProbe] = useState<KelemeProviderProbeResult | null>(null);
  const [probing, setProbing] = useState(false);

  const loadKeleme = useCallback(async () => {
    try {
      const res = await getKelemeConfig();
      setKelemeConfig(res.config);
      setKelemeProbe(res.health);
    } catch {
      // Leave null when offline or unauthorized
    }
  }, []);

  useEffect(() => {
    if (isSuperAdmin) void loadKeleme(); // the settings are for the Super Admin only
  }, [loadKeleme, isSuperAdmin]);

  const handleProbeAll = async () => {
    setProbing(true);
    try {
      const [loaded, probeRes] = await Promise.all([refresh(true), isSuperAdmin ? probeKelemeConfig() : null]);
      if (!loaded) throw new Error('The connections could not be checked.');
      if (!probeRes) return void toast.success('Connections checked.');
      setKelemeProbe(probeRes);
      toast.success(`Connections checked. Keleme: ${readable(probeRes.status)} (${probeRes.detail})`);
    } catch (err: any) {
      toast.error(err?.message || 'The connections could not be checked.');
    } finally {
      setProbing(false);
    }
  };

  const connectors = [
    {
      id: 'INT-KELEME',
      name: 'Keleme assistant',
      provider: kelemeConfig ? `${kelemeConfig.provider} · ${kelemeConfig.model}` : 'Keleme LLM Adapter',
      endpoint: kelemeProbe?.endpoint || kelemeConfig?.localEndpoint || 'Configured via KELEME_AI_PROVIDER',
      authMethod: kelemeConfig?.provider === 'local_ollama' ? 'Local Endpoint' : 'Environment API Key (`KELEME_AI_API_KEY`)',
      healthy: Boolean(kelemeProbe?.healthy ?? telemetry?.kelemeAiConfigured),
      statusLabel: kelemeProbe?.status || (telemetry?.kelemeAiConfigured ? 'CONNECTED' : 'UNCONFIGURED'),
      detail: kelemeProbe?.detail || telemetry?.kelemeStatus?.detail || 'Press Check connections to verify.',
      manageHref: isSuperAdmin ? '/admin/super/keleme' : null,
    },
    {
      id: 'INT-SMTP',
      name: 'Email',
      provider: 'Nodemailer SMTP Transport',
      endpoint: 'Configured via SMTP_HOST / SMTP_PORT',
      authMethod: 'SMTP_USER + SMTP_PASS',
      healthy: Boolean(telemetry?.mailerConfigured),
      statusLabel: telemetry?.mailerConfigured ? 'CONNECTED' : 'UNCONFIGURED',
      detail: telemetry?.mailerConfigured ? 'Ready to send.' : 'Not set up.',
      manageHref: '/admin/super/emails',
    },
    {
      id: 'INT-SMS',
      name: 'SMS',
      provider: 'SMS Ethiopia',
      endpoint: 'Configured via SMS_GATEWAY_URL',
      authMethod: 'SMS_API_KEY',
      healthy: telemetry?.smsState === 'ON',
      statusLabel: smsStateLabel(telemetry?.smsState),
      detail: telemetry?.smsProblems?.length ? `${telemetry.smsProblems.join('. ')}.` : smsStateDetail(telemetry?.smsState),
      manageHref: isSuperAdmin ? '/admin/super/sms' : '/admin/super/telemetry',
    },
    {
      id: 'INT-CHAPA',
      name: 'Chapa payments',
      provider: 'Chapa API & Verified Webhooks',
      endpoint: 'Configured via CHAPA_SECRET_KEY / CHAPA_WEBHOOK_SECRET',
      authMethod: 'Secret Key + HMAC Webhook Signature',
      healthy: Boolean((telemetry as any)?.chapaConfigured),
      statusLabel: (telemetry as any)?.chapaConfigured ? 'CONFIGURED' : 'UNCONFIGURED',
      detail: (telemetry as any)?.chapaConfigured
        ? 'Ready to take payments.'
        : 'Not set up.',
      manageHref: null,
    },
    {
      id: 'INT-PG',
      name: 'Database',
      provider: 'PostgreSQL',
      endpoint: 'Configured via DATABASE_URL',
      authMethod: 'TLS Connection String',
      healthy: Boolean(telemetry?.databaseConnected),
      statusLabel: telemetry?.databaseConnected ? 'CONNECTED' : 'PENDING',
      detail: `${telemetry?.counts.users ?? 0} users · ${telemetry?.counts.auditLogs ?? 0} activity entries`,
      manageHref: '/admin/super/telemetry',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Connected Services
          </h1>
        </div>
        <button
          type="button"
          disabled={probing}
          onClick={() => void handleProbeAll()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${probing ? 'animate-spin' : ''}`} />
          <span>{probing ? 'Checking...' : 'Check connections'}</span>
        </button>
      </div>

      {/* Connectors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {connectors.map((c) => (
          <Card key={c.id} className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${c.healthy ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                  }`}
              >
                {c.healthy ? <CheckCircle className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {readable(c.statusLabel)}
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900 mt-3">{c.name}</h2>

            <div className="mt-4 space-y-2 text-xs">
              <p className="text-[11px] text-slate-600">{c.detail}</p>
              <details className="text-[11px] text-slate-600">
                <summary className="cursor-pointer font-semibold">Setup details</summary>
                <p className="mt-1">{c.provider}</p>
                <p className="font-mono break-all">{c.endpoint}</p>
                <p>Sign-in: {c.authMethod}</p>
              </details>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center">
              {c.manageHref && (
                <Link
                  href={c.manageHref}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-stitch-primary hover:underline"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              )}
              {c.id === 'INT-KELEME' && isSuperAdmin && (
                <button
                  type="button"
                  disabled={probing}
                  onClick={() => void handleProbeAll()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check Keleme</span>
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
