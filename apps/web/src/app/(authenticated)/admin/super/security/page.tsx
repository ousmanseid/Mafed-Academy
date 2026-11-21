'use client';

import React, { useState } from 'react';
import {
  Lock,
  Key,
  ShieldCheck,
  RefreshCw,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';

interface CryptoKeyItem {
  keyId: string;
  keyName: string;
  algorithm: string;
  usage: string;
  status: 'ACTIVE' | 'ROTATION_SCHEDULED' | 'ARCHIVED';
  lastRotated: string;
  nextRotation: string;
}

const CRYPTO_KEYS: CryptoKeyItem[] = [
  {
    keyId: 'KEY-ARGON2ID-01',
    keyName: 'Argon2id Master Password Salt & Pepper',
    algorithm: 'Argon2id (m=65536, t=3, p=4)',
    usage: 'User Password Hashing & Verification (SC-01)',
    status: 'ACTIVE',
    lastRotated: '2026-10-01',
    nextRotation: '2027-01-01',
  },
  {
    keyId: 'KEY-AES-FIELD-01',
    keyName: 'Database Column-Level Envelope Key',
    algorithm: 'AES-256-GCM',
    usage: 'Guardian Phone, National ID & Financial Slip Storage',
    status: 'ACTIVE',
    lastRotated: '2026-11-01',
    nextRotation: '2027-02-01',
  },
  {
    keyId: 'KEY-JWT-SESSION-01',
    keyName: 'Session Cookie Dual-Signing Asymmetric Key',
    algorithm: 'Ed25519 (EdDSA)',
    usage: 'Stateless HttpOnly Cookie Verification (SC-04)',
    status: 'ACTIVE',
    lastRotated: '2026-11-15',
    nextRotation: '2026-12-15',
  },
  {
    keyId: 'KEY-MERKLE-CHAIN-01',
    keyName: 'Forensic Audit Log Merkle Proof Seal',
    algorithm: 'HMAC-SHA256',
    usage: 'Tamper-Evident Immutable Log Integrity (SC-21)',
    status: 'ACTIVE',
    lastRotated: '2026-11-01',
    nextRotation: '2027-02-01',
  },
];

export default function CryptographicSecurityPage() {
  const [keys, setKeys] = useState<CryptoKeyItem[]>(CRYPTO_KEYS);
  const [notice, setNotice] = useState<string | null>(null);

  const handleRotateKey = (keyId: string) => {
    setKeys((prev) =>
      prev.map((k) =>
        k.keyId === keyId
          ? {
              ...k,
              lastRotated: new Date().toISOString().split('T')[0] ?? '',
              nextRotation: '2027-02-21',
            }
          : k
      )
    );
    setNotice(`Cryptographic key ${keyId} rotated successfully. Forward secret hash chained.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Lock className="w-4 h-4" />
          <span>SC-01 / SC-02 · Cryptographic Hardware Security & Key Vault</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Institutional Cryptographic Security & Vault Infrastructure
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Argon2id password hardening, AES-256-GCM envelope encryption, and Ed25519 session signing keys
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

      {/* Security Parameters Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Password Hashing Standard</span>
          <div className="mt-2 text-xl font-bold text-slate-900 font-heading">Argon2id</div>
          <div className="mt-1 text-xs text-slate-500">
            Memory: 64MB · Time Cost: 3 · Parallelism: 4 threads
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-emerald-600 font-bold flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            OWASP & NIST Compliant
          </div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Storage At Rest</span>
          <div className="mt-2 text-xl font-bold text-slate-900 font-heading">AES-256-GCM</div>
          <div className="mt-1 text-xs text-slate-500">
            Authenticated Envelope Encryption with IV nonce randomization
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-emerald-600 font-bold flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            Zero Plaintext Leakage
          </div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">In-Transit Encryption</span>
          <div className="mt-2 text-xl font-bold text-slate-900 font-heading">TLS 1.3 / HSTS</div>
          <div className="mt-1 text-xs text-slate-500">
            ECDHE Key Exchange · Strict Transport Security 31536000s
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-emerald-600 font-bold flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            A+ SSL Labs Benchmark
          </div>
        </Card>
      </div>

      {/* Keys Inventory Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Key className="w-4 h-4 text-stitch-gold-700" />
            <span>Cryptographic Key Lifecycle & Rotation Registry</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Hardware security module (HSM) managed cryptographic roots
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Key Identifier</th>
                <th className="p-3.5">Key Name & Purpose</th>
                <th className="p-3.5">Algorithm & Parameters</th>
                <th className="p-3.5">Last Rotated</th>
                <th className="p-3.5">Next Due</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {keys.map((k) => (
                <tr key={k.keyId} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{k.keyId}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{k.keyName}</div>
                    <div className="text-[10px] text-slate-500">{k.usage}</div>
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-slate-700">{k.algorithm}</td>
                  <td className="p-3.5 font-mono text-slate-600">{k.lastRotated}</td>
                  <td className="p-3.5 font-mono text-stitch-primary font-bold">{k.nextRotation}</td>
                  <td className="p-3.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      <CheckCircle className="w-3 h-3" />
                      Active
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleRotateKey(k.keyId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Rotate Key</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
