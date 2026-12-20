'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Globe,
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

export default function ApiIntegrationsPage() {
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
    void loadKeleme();
  }, [loadKeleme]);

  const handleProbeAll = async () => {
    setProbing(true);
    try {
      const [, probeRes] = await Promise.all([refresh(), probeKelemeConfig()]);
      setKelemeProbe(probeRes);
      toast.success(`Live connector health refreshed. Keleme AI status: ${probeRes.status} (${probeRes.detail})`);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to complete live connection probe.');
    } finally {
      setProbing(false);
    }
  };

  const connectors = [
    {
      id: 'INT-KELEME',
      name: 'Keleme AI Grounded Assistant',
      provider: kelemeConfig ? `${kelemeConfig.provider} · ${kelemeConfig.model}` : 'Keleme LLM Adapter',
      endpoint: kelemeProbe?.endpoint || kelemeConfig?.localEndpoint || 'Configured via KELEME_AI_PROVIDER',
      authMethod: kelemeConfig?.provider === 'local_ollama' ? 'Local Endpoint' : 'Environment API Key (`KELEME_AI_API_KEY`)',
      healthy: Boolean(kelemeProbe?.healthy ?? telemetry?.kelemeAiConfigured),
      statusLabel: kelemeProbe?.status || (telemetry?.kelemeAiConfigured ? 'CONNECTED' : 'UNCONFIGURED'),
      detail: kelemeProbe?.detail || telemetry?.kelemeStatus?.detail || 'Click Probe Live Connectors to verify.',
      manageHref: '/admin/super/keleme',
    },
    {
      id: 'INT-SMTP',
      name: 'SMTP Transactional Mailer',
      provider: 'Nodemailer SMTP Transport',
      endpoint: 'Configured via SMTP_HOST / SMTP_PORT',
      authMethod: 'SMTP_USER + SMTP_PASS',
      healthy: Boolean(telemetry?.mailerConfigured),
      statusLabel: telemetry?.mailerConfigured ? 'CONNECTED' : 'UNCONFIGURED',
      detail: telemetry?.mailerConfigured ? 'SMTP credentials active for invitations and recovery.' : 'Set SMTP_PASS in environment.',
      manageHref: '/admin/super/telemetry',
    },
    {
      id: 'INT-SMS',
      name: 'SMS Notification Gateway',
      provider: 'Ethio Telecom / Twilio',
      endpoint: 'Configured via SMS_PROVIDER',
      authMethod: 'SMS_API_KEY',
      healthy: Boolean(telemetry?.smsConfigured),
      statusLabel: telemetry?.smsConfigured ? 'CONNECTED' : 'UNCONFIGURED',
      detail: telemetry?.smsConfigured ? 'SMS API key active.' : 'Awaiting SMS_API_KEY in environment.',
      manageHref: '/admin/super/telemetry',
    },
    {
      id: 'INT-CHAPA',
      name: 'Chapa Payment Gateway',
      provider: 'Chapa API & Verified Webhooks',
      endpoint: 'Configured via CHAPA_SECRET_KEY / CHAPA_WEBHOOK_SECRET',
      authMethod: 'Secret Key + HMAC Webhook Signature',
      healthy: Boolean((telemetry as any)?.chapaConfigured),
      statusLabel: (telemetry as any)?.chapaConfigured ? 'CONFIGURED' : 'UNCONFIGURED',
      detail: (telemetry as any)?.chapaConfigured
        ? 'Chapa checkout secret is loaded in the backend environment.'
        : 'Set CHAPA_SECRET_KEY in backend environment to enable live payments.',
      manageHref: '/finance/payments',
    },
    {
      id: 'INT-PG',
      name: 'Primary PostgreSQL / Neon Cluster',
      provider: 'PostgreSQL + Immutable Triggers (IC-14)',
      endpoint: 'Configured via DATABASE_URL',
      authMethod: 'TLS Connection String',
      healthy: Boolean(telemetry?.databaseConnected),
      statusLabel: telemetry?.databaseConnected ? 'CONNECTED' : 'PENDING',
      detail: `${telemetry?.counts.users ?? 0} users · ${telemetry?.counts.auditLogs ?? 0} immutable audit logs`,
      manageHref: '/admin/super/telemetry',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Globe className="w-4 h-4" />
            <span>Institutional API Connectors &amp; External Webhooks</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Payment Gateways &amp; Live Service Integrations
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Live environment connector status for PostgreSQL, SMTP Mailer, SMS Gateway, and Keleme AI
          </p>
        </div>
        <button
          type="button"
          disabled={probing}
          onClick={() => void handleProbeAll()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${probing ? 'animate-spin' : ''}`} />
          <span>{probing ? 'Probing Live Services...' : 'Probe Live Connectors'}</span>
        </button>
      </div>

      {/* Connectors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {connectors.map((c) => (
          <Card key={c.id} className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="font-mono text-xs font-bold text-slate-400">{c.id}</span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  c.healthy ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                }`}
              >
                {c.healthy ? <CheckCircle className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {c.statusLabel}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-3">{c.name}</h3>
            <p className="text-xs text-slate-500">{c.provider}</p>

            <div className="mt-4 space-y-2 text-xs">
              <div className="p-2 rounded bg-slate-50 font-mono text-[11px] text-slate-700 border border-slate-100 truncate">
                {c.endpoint}
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-slate-400">Authentication:</span>
                <span className="font-bold text-slate-700">{c.authMethod}</span>
              </div>
              <p className="text-[11px] text-slate-600 pt-1">{c.detail}</p>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center">
              <Link
                href={c.manageHref}
                className="inline-flex items-center gap-1 text-xs font-semibold text-stitch-primary hover:underline"
              >
                <span>Open Configuration</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              {c.id === 'INT-KELEME' ? (
                <button
                  type="button"
                  disabled={probing}
                  onClick={() => void handleProbeAll()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Probe Keleme AI</span>
                </button>
              ) : (
                <span className="text-[11px] font-medium text-slate-400">
                  Status read from server config
                </span>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
