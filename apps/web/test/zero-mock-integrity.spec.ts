import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { GET as verifyReceipt } from '../src/app/api/v1/finance/receipts/verify/[receiptNumber]/route';
import { GET as verifyIdCard } from '../src/app/api/v1/student-services/id-cards/verify/[serial]/route';

const webRoot = path.resolve(import.meta.dirname, '..');
const readSource = (relative: string) => readFileSync(path.join(webRoot, relative), 'utf8');

describe('Zero-Mock Integrity: Credential Generation', () => {
  it('generates cryptographically random temporary passwords', () => {
    const engineSource = readSource('src/lib/server/workflow-engine.ts');
    expect(engineSource).toContain('generateTemporaryPassword');
    expect(engineSource).not.toMatch(/Mafed@\$\{/);

    // The generated credentials must differ across registrations and never be
    // derived from a student name.
    const registration = (name: string, email: string) =>
      workflowEngine.registrarDirectRegisterStudent({
        category: 'BRAND_NEW',
        studentFullName: name,
        gender: 'MALE',
        dateOfBirth: '2010-01-01',
        guardianFullName: 'Guardian',
        guardianPhone: '+251911000111',
        guardianEmail: email,
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 9',
        targetSection: 'Section 9-A',
        registrarName: 'Registrar (ACT-04)',
        paymentOption: 'PAID',
      });

    workflowEngine.resetState();
    const a = registration('Test Student Alpha', `alpha.${Date.now()}@example.com`);
    const b = registration('Test Student Beta', `beta.${Date.now()}@example.com`);

    expect(a.temporaryPassword).toMatch(/^MfAa1!/);
    expect(b.temporaryPassword).toMatch(/^MfAa1!/);
    expect(a.temporaryPassword).not.toBe(b.temporaryPassword);
    expect(a.temporaryPassword).not.toContain('Alpha');
    expect(b.temporaryPassword).not.toContain('Beta');
    expect(a.temporaryPassword.length).toBeGreaterThanOrEqual(20);
  });

  it('rejects the removed universal and deterministic passwords', () => {
    const result = workflowEngine.registrarDirectRegisterStudent({
      category: 'BRAND_NEW',
      studentFullName: 'Credential Check Student',
      gender: 'MALE',
      dateOfBirth: '2010-01-01',
      guardianFullName: 'Guardian',
      guardianPhone: '+251911000222',
      guardianEmail: `credcheck.${Date.now()}@example.com`,
      academicYear: '2017 E.C. (2026/2027)',
      targetGrade: 'Grade 9',
      targetSection: 'Section 9-A',
      registrarName: 'Registrar (ACT-04)',
      paymentOption: 'PAID',
    });

    expect(workflowEngine.authenticate(result.accountUsername, 'Mafed2026!Pass').success).toBe(false);
    expect(workflowEngine.authenticate(result.accountUsername, 'Mafed@Credential2026!').success).toBe(false);
  });
});

describe('Zero-Mock Integrity: Runtime Data Artifacts', () => {
  it('excludes runtime workflow stores from version control', () => {
    // These files are generated at runtime by the workflow engine; they must
    // never be committed as demo fixtures.
    const gitignore = readSource('../../.gitignore');
    expect(gitignore).toMatch(/\*\*\/storage\//);
    expect(gitignore).toMatch(/storage\//);
  });

  it('does not embed demo credential text in source data files', () => {
    const files = [
      'src/lib/server/workflow-engine.ts',
      'src/lib/server/email-service.ts',
    ];
    const patterns = [/Mafed@[A-Z][a-z]+2026!/, /Mafed2026!Pass/, /expectedTempPass/];
    for (const file of files) {
      const source = readSource(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const pattern of patterns) {
        expect(source).not.toMatch(pattern);
      }
    }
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
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await verifyReceipt(new Request('http://localhost:3000/api/verify'), {
      params: { receiptNumber: 'RCT-001' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ valid: true, receiptNumber: 'RCT-001', amount: 12500 });
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/finance/receipts/verify/RCT-001');
  });

  it('verifies ID cards exclusively through the Student Services API', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ valid: true, studentName: 'Real Student' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await verifyIdCard(new Request('http://localhost:3000/api/verify'), {
      params: { serial: 'MAF-2026-000123' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ valid: true, studentName: 'Real Student' });
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/student-services/id-cards/verify/MAF-2026-000123');
  });

  it('fails closed when verification services are unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED'); }));

    const receiptRes = await verifyReceipt(new Request('http://localhost:3000/api/verify'), {
      params: { receiptNumber: 'RCT-002' },
    });
    expect(receiptRes.status).toBe(503);
    expect((await receiptRes.json()).valid).toBe(false);

    const cardRes = await verifyIdCard(new Request('http://localhost:3000/api/verify'), {
      params: { serial: 'MAF-2026-000124' },
    });
    expect(cardRes.status).toBe(503);
    expect((await cardRes.json()).valid).toBe(false);
  });
});
