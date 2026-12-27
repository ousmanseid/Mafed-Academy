import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SignatureBlock } from '../src/components/signatures/signature-block';
import { inkOnly } from '../src/components/signatures/signature-image';
import { renderOfficialDocument } from '../src/lib/server/official-document-pdf';

const base = { signed: false, name: null, signedAt: null, image: null };

/** A wave of dark ink on a transparent 300 x 100 picture. */
function wave(): string {
  const [w, h] = [300, 100];
  const rows = Buffer.alloc(h * (1 + w * 4));
  for (let x = 5; x < w - 5; x++) {
    const mid = Math.round(50 + 35 * Math.sin(x / 14) * Math.cos(x / 60));
    for (let y = mid - 2; y <= mid + 2; y++) rows.set([11, 24, 67, 255], y * (1 + w * 4) + 1 + x * 4);
  }
  const chunk = (type: string, data: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    return Buffer.concat([size, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return `data:image/png;base64,${Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}

describe('signatures on prints', () => {
  it('shows a picture only for an approved record, and says when nothing is signed', () => {
    const html = renderToStaticMarkup(<SignatureBlock lines={[
      { ...base, role: 'Registrar', signed: true, name: 'Hana T', signedAt: '2026-12-01T09:00:00Z', image: wave() },
      { ...base, role: 'School Director' },
      { ...base, role: 'Finance Office', note: 'Issued automatically' },
    ]} />);
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain('alt="Signature of Hana T"');
    expect(html.match(/Not signed yet/g)).toHaveLength(1);
    expect(html).toContain('Issued automatically');
  });

  it('never calls a record unsigned because the signatures could not be read', () => {
    const html = renderToStaticMarkup(<SignatureBlock lines={null} failed />);
    expect(html).not.toContain('Not signed yet');
    expect(html).toContain('could not be loaded');
  });

  it('removes grey paper from a photo and finds the ink', () => {
    const [w, h] = [40, 20];
    const px = new Uint8ClampedArray(w * h * 4).fill(190);
    for (let x = 10; x < 30; x++) px.set([20, 20, 60, 255], (8 * w + x) * 4);
    expect(inkOnly(px, w, h)).toEqual({ x: 10, y: 8, w: 20, h: 1 });
    expect(px[3]).toBe(0);
    expect(px[(8 * w + 15) * 4 + 3]).toBe(255);
    expect(inkOnly(new Uint8ClampedArray(w * h * 4).fill(200), w, h)).toBeNull();
  });

  it.each(['Transcript', 'GraduationCertificate'] as const)('draws the signatures on the %s, and only those given', async (docType) => {
    const semester = { value: 75, rank: 1, cohortSize: 90, total: 900, maxTotal: 1200, previousSchool: null };
    const doc = (signatures: unknown) => ({
      documentNumber: 'MA-TR-2026-000001', verificationCode: 'ABCDE-FGHJK-LMNPQ-RSTUV', verificationUrl: 'https://school.example/verify/document/ABCDE-FGHJK-LMNPQ-RSTUV', issuedAt: '2026-12-26T09:00:00Z', signatures,
      content: {
        docType, student: { fullName: 'Selam Bekele Tadesse', studentCode: 'MAFED/2023/0001', gender: 'Female', dateOfBirth: '2008-05-04' },
        years: [{ academicYear: '2025/2026', grade: 'Grade 12', section: 'A', enrollmentStatus: 'Completed', complete: true, subjects: [{ name: 'Mathematics', semester1: 75, semester2: 75, final: 75, semester1Previous: null, semester2Previous: null }], semester1: semester, semester2: semester, annualAverage: 75, annualTotal: 900, rank: { position: 3, of: 90 }, outcome: 'Pass', promotion: 'Graduated', supplementaryApplied: false }],
        previousSchools: [], overall: { completedYears: 1, average: 75 }, passMark: 50, studentStatus: 'Graduated', graduatedAt: '2026-12-20T09:00:00Z', verifiedByName: 'Registrar Name', issuedByName: 'Registrar Name', issuedByRole: 'Registrar',
      },
    }) as any;
    const pictures = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Subtype \/Image /g) ?? []).length / 2;
    const plain = await renderOfficialDocument(doc(undefined));
    const line = (role: string, name: string) => ({ role, signed: true, name, image: wave() });
    const one = await renderOfficialDocument(doc([line('Registrar', 'Registrar Name'), { role: 'School Director', signed: false, name: null, image: null }]));
    const two = await renderOfficialDocument(doc([line('Registrar', 'Registrar Name'), line('School Director', 'ዳይሬክተር')]));
    expect([pictures(one), pictures(two)]).toEqual([pictures(plain) + 1, pictures(plain) + 2]);
    // Every entry of the file's index points at its object.
    const raw = two.toString('latin1');
    [...raw.slice(raw.lastIndexOf('xref\n')).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => expect(raw.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true));
    if (process.env.MAFED_DOC_DUMP) writeFileSync(`${process.env.MAFED_DOC_DUMP}/signed-${docType}.pdf`, two);
  });
});
