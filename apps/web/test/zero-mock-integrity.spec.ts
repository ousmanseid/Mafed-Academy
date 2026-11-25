import { describe, it, expect, vi, afterEach } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { GET as verifyReceipt } from '../src/app/api/v1/finance/receipts/verify/[receiptNumber]/route';
import { GET as verifyIdCard } from '../src/app/api/v1/student-services/id-cards/verify/[serial]/route';
import { sessionAuthHeaders } from '../src/lib/session-auth-headers';

const webRoot = path.resolve(import.meta.dirname, '..');
const readSource = (relative: string) => readFileSync(path.join(webRoot, relative), 'utf8');

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (full.endsWith('.ts') || full.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Zero-Mock Integrity: Backend-Only Security Architecture', () => {
  it('verifies legacy in-memory workflow-engine and JSON store files are permanently removed', () => {
    expect(existsSync(path.join(webRoot, 'src/lib/server/workflow-engine.ts'))).toBe(false);
    expect(existsSync(path.join(webRoot, 'storage/integrated_workflow_db.json'))).toBe(false);
  });

  it('never emits spoofable x-user-actor or x-user-id headers from client session helpers', () => {
    const headers = sessionAuthHeaders() as Record<string, string>;
    expect(headers).toEqual({});
    expect(headers['x-user-actor']).toBeUndefined();
    expect(headers['x-user-id']).toBeUndefined();
  });

  it('strips spoofable identity headers inside the BFF api-proxy helper', () => {
    const proxySource = readSource('src/lib/server/api-proxy.ts');
    expect(proxySource).toContain("delete('x-user-actor')");
    expect(proxySource).toContain("delete('x-user-id')");
  });

  it('contains zero hardcoded passwords, demo logins, or fake student fixtures in web src/', () => {
    const srcFiles = walkFiles(path.join(webRoot, 'src'));
    const forbiddenPatterns = [
      /Password123/,
      /Mafed@2026/,
      /Mafed2026!Pass/,
      /Mafed@Credential/,
      /Mafed@SuperAdmin2026/,
      /DEFAULT_LINKED_CHILDREN/,
      /Demonstration Role Switcher/,
    ];
    for (const file of srcFiles) {
      const content = readFileSync(file, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(content).not.toMatch(pattern);
      }
    }
  });
});

describe('Zero-Mock Integrity: Runtime Data Artifacts', () => {
  it('excludes runtime workflow stores from version control', () => {
    const gitignore = readSource('../../.gitignore');
    expect(gitignore).toMatch(/\*\*\/storage\//);
    expect(gitignore).toMatch(/storage\//);
  });
});

describe('Zero-Mock Integrity: Verification Proxies', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('verifies receipts exclusively through the Finance API', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ valid: true, receiptNumber: 'RCT-001', amount: 12500 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await verifyReceipt(
      new NextRequest('http://localhost:3000/api/v1/finance/receipts/verify/RCT-001'),
      { params: { receiptNumber: 'RCT-001' } },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.valid).toBe(true);
    expect(body.receiptNumber).toBe('RCT-001');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls as any[][])[0]?.[0])).toContain('/finance/receipts/verify/RCT-001');
  });

  it('fails closed with 503 when the backend verification API is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    );

    const idRes = await verifyIdCard(
      new NextRequest('http://localhost:3000/api/v1/student-services/id-cards/verify/CARD-001'),
      { params: { serial: 'CARD-001' } },
    );
    expect(idRes.status).toBe(503);
    const idBody = await idRes.json();
    expect(idBody.valid).toBe(false);
  });
});
