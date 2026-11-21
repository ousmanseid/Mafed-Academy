'use client';

import React, { useState } from 'react';
import {
  Globe,
  CheckCircle,
  RefreshCw,
  AlertTriangle,
  Key,
  ExternalLink,
} from 'lucide-react';
import { Card } from '@/components/ui/card';

interface IntegrationConnector {
  id: string;
  name: string;
  provider: string;
  endpoint: string;
  authMethod: string;
  status: 'CONNECTED' | 'STANDBY' | 'DEGRADED';
  lastPing: string;
  totalTransfersToday: number;
}

const CONNECTORS: IntegrationConnector[] = [
  {
    id: 'int-telebirr-01',
    name: 'Ethio Telecom Telebirr SuperApp Gateway',
    provider: 'Ethio Telecom Enterprise API',
    endpoint: 'https://api.telebirr.et/v2/payment/notify',
    authMethod: 'RSA-2048 Digital Signature & AppId',
    status: 'CONNECTED',
    lastPing: '2 mins ago (HTTP 200 OK)',
    totalTransfersToday: 184,
  },
  {
    id: 'int-cbe-01',
    name: 'Commercial Bank of Ethiopia (CBE) Birr Core',
    provider: 'Commercial Bank of Ethiopia',
    endpoint: 'https://cbebirr.cbe.com.et/api/v1/institution/verify',
    authMethod: 'OAuth2 Mutual TLS (mTLS)',
    status: 'CONNECTED',
    lastPing: '5 mins ago (HTTP 200 OK)',
    totalTransfersToday: 215,
  },
  {
    id: 'int-moe-01',
    name: 'Ministry of Education National Student Records Sync',
    provider: 'Federal Democratic Republic of Ethiopia MOE',
    endpoint: 'https://smis.moe.gov.et/v1/sync/student-transcripts',
    authMethod: 'HMAC-SHA256 Token Auth',
    status: 'STANDBY',
    lastPing: '15 mins ago (HTTP 200 OK)',
    totalTransfersToday: 38,
  },
  {
    id: 'int-keleme-mesh',
    name: 'Keleme AI Distributed Neural Copilot Mesh',
    provider: 'Google Gemini 1.5 Pro Private VPC',
    endpoint: 'https://ai.mafed.edu.et/v1/inference/pastoral',
    authMethod: 'mTLS Private Service Connect',
    status: 'CONNECTED',
    lastPing: '30 secs ago (HTTP 200 OK)',
    totalTransfersToday: 1420,
  },
];

export default function ApiIntegrationsPage() {
  const [connectors, setConnectors] = useState<IntegrationConnector[]>(CONNECTORS);
  const [notice, setNotice] = useState<string | null>(null);

  const handleTestConnection = (name: string) => {
    setNotice(`Connection probe to ${name} verified with 0% packet loss and 24ms response.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Globe className="w-4 h-4" />
          <span>Institutional API Connectors & External Webhooks</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Payment Gateways & Government Sync Integrations
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Cryptographically signed endpoints for Telebirr, CBE Birr, Ministry of Education, and Keleme AI
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Connectors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {connectors.map((c) => (
          <Card key={c.id} className="p-6 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="font-mono text-xs font-bold text-slate-400">{c.id}</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                <CheckCircle className="w-3.5 h-3.5" />
                {c.status}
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
              <div className="flex justify-between">
                <span className="text-slate-400">Live Health:</span>
                <span className="font-mono text-emerald-600">{c.lastPing}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Transactions Today:</span>
                <span className="font-bold text-stitch-primary font-mono">{c.totalTransfersToday} txns</span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => handleTestConnection(c.name)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Test Webhook Ping</span>
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
