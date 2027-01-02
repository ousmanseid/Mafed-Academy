import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { renderOfficialDocument, type IssuedDocument } from '../src/lib/server/official-document-pdf';

const semester = (total: number | null, rank: number | null) => ({ value: total === null ? null : total / 12, rank, cohortSize: 90, total, maxTotal: 1200, previousSchool: null });
const NAMES = ['Mathematics', 'English', 'Biology', 'Chemistry', 'Physics', 'Geography', 'History', 'Civics', 'Economics', 'Amharic', 'Physical Education', 'Information Technology'];
const year = (grade: number, over: object = {}) => ({
  academicYear: `202${grade - 6}/202${grade - 5}`, grade: `Grade ${grade}`, section: 'A', enrollmentStatus: 'Completed', complete: true,
  subjects: NAMES.map((name, i) => ({ name, semester1: 70 + i, semester2: 80 + i, final: 75 + i, semester1Previous: null, semester2Previous: null })),
  semester1: semester(906, 4), semester2: semester(1026, 3), annualAverage: 80.5, annualTotal: 966, rank: { position: 3, of: 90 },
  outcome: 'Pass', promotion: grade === 12 ? 'Graduated' : 'Promoted', supplementaryApplied: false, ...over,
});
const doc = (docType: 'Transcript' | 'GraduationCertificate'): IssuedDocument => {
  const g10 = year(10, {
    semester1: { ...semester(900, null), previousSchool: { schoolName: 'Earlier School', rank: '7 / 40' } },
    subjects: NAMES.map((name) => ({ name, semester1: null, semester2: 80, final: 80, semester1Previous: { score: 75, maxMarks: 100 }, semester2Previous: null })),
  });
  return {
    documentNumber: 'MA-TR-2026-000001', verificationCode: 'ABCDE-FGHJK-LMNPQ-RSTUV', verificationUrl: 'https://school.example/verify/document/ABCDE-FGHJK-LMNPQ-RSTUV', issuedAt: '2026-12-26T09:00:00Z',
    content: {
      docType, student: { fullName: 'Selam Bekele Tadesse', studentCode: 'MAFED/2023/0001', gender: 'Female', dateOfBirth: '2008-05-04' },
      years: docType === 'Transcript' ? [g10, year(11), year(12)] : [year(12)],
      previousSchools: docType === 'Transcript' ? [{ schoolName: 'Earlier School', academicYear: '2023/2024', gradeName: 'Grade 9', subjects: NAMES.map((subjectName) => ({ subjectName, semester1: 60, semester2: 70, yearlyAverage: 65, maxMarks: 100 })), semester1: { average: 60, total: 720, rank: 9 }, semester2: { average: 70, total: 840, rank: 5 }, yearly: { average: 65, total: 780, rank: 6 } }] : [],
      overall: { completedYears: 3, average: 80.33 }, passMark: 50, studentStatus: 'Graduated', graduatedAt: '2026-12-20T09:00:00Z', verifiedByName: 'Registrar Name', issuedByName: 'Director Name',
    },
  } as IssuedDocument;
};

/** The text drawn on every page, in order. */
function textOf(pdf: Buffer): string[] {
  const raw = pdf.toString('latin1');
  return [...raw.matchAll(/<<  \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)].map((m) => {
    const at = m.index! + m[0].length;
    return [...inflateSync(pdf.subarray(at, at + Number(m[1]))).toString('latin1').matchAll(/<([0-9a-f]+)> Tj/g)].map((t) => Buffer.from(t[1]!, 'hex').toString('latin1')).join('\n');
  });
}

describe('official document PDF', () => {
  it('prints every grade in its own table with its number, code and page count', async () => {
    const pdf = await renderOfficialDocument(doc('Transcript'));
    if (process.env.MAFED_DOC_DUMP) {
      const S = process.env.MAFED_DOC_DUMP;
      writeFileSync(`${S}/transcript-full.pdf`, pdf);
      writeFileSync(`${S}/transcript-db.pdf`, await renderOfficialDocument(JSON.parse(readFileSync(`${S}/transcript.json`, 'utf8'))));
      writeFileSync(`${S}/certificate-db.pdf`, await renderOfficialDocument(JSON.parse(readFileSync(`${S}/certificate.json`, 'utf8'))));
    }
    const pages = textOf(pdf);
    const all = pages.join('\n');
    expect(pages.length).toBeGreaterThan(1);
    for (const g of ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12']) expect(all).toContain(g);
    expect(all.match(/^TOTAL$/gm)).toHaveLength(4);
    expect(all.match(/^RANK$/gm)).toHaveLength(4);
    expect(all).toContain('Semester 1 was completed at Earlier School');
    pages.forEach((p, i) => {
      expect(p).toContain('MA-TR-2026-000001');
      expect(p).toContain('ABCDE-FGHJK-LMNPQ-RSTUV');
      expect(p).toContain(`Page ${i + 1} of ${pages.length}`);
    });
  });

  it('opens a transfer document with the letter, which is there alone when no results are published', async () => {
    const d = doc('Transcript');
    d.content.docType = 'TransferTranscript';
    d.content.transfer = { requestNumber: 'TRF-2026-000001', destinationSchool: 'Hawassa School', transferDate: '2027-01-10', lastGrade: 'Grade 11', feesPaid: true };
    const pdf = await renderOfficialDocument(d);
    if (process.env.MAFED_LETTER_DUMP) writeFileSync(process.env.MAFED_LETTER_DUMP, pdf);
    const pages = textOf(pdf);
    for (const text of ['TRANSFER LETTER', 'Hawassa School', 'Selam Bekele Tadesse', 'Grade 11', '10 January 2027', 'no unpaid fees']) expect(pages[0]!.replace(/\n/g, ' ')).toContain(text);
    expect(pages[0]).not.toContain('Mathematics');
    expect(pages[1]).toContain('OFFICIAL TRANSFER TRANSCRIPT');
    pages.forEach((p, i) => expect(p).toContain(`Page ${i + 1} of ${pages.length}`));

    // With the Director's exception nothing is said about fees.
    d.content.transfer.feesPaid = false;
    d.content.years = [];
    d.content.previousSchools = [];
    const alone = textOf(await renderOfficialDocument(d));
    expect(alone).toHaveLength(1);
    expect(alone[0]).not.toMatch(/fees|transcript of the student/);
    // A document issued before the letter existed prints as it was.
    const old = doc('Transcript');
    old.content.transfer = { requestNumber: 'TRF-2026-000001', destinationSchool: 'Hawassa School', transferDate: '2027-01-10', lastGrade: 'Grade 11' };
    expect(textOf(await renderOfficialDocument(old)).join()).not.toContain('TRANSFER LETTER');
  });

  it('prints a certificate that is not a transcript, and refuses letters it cannot print', async () => {
    const certificate = doc('GraduationCertificate');
    const [page, ...more] = textOf(await renderOfficialDocument(certificate));
    expect(more).toHaveLength(0);
    expect(page).toContain('GRADUATION CERTIFICATE');
    expect(page).toContain('Selam Bekele Tadesse');
    expect(page).not.toContain('Mathematics');
    certificate.content.student.fullName = 'ሰላም';
    await expect(renderOfficialDocument(certificate)).rejects.toThrow(/cannot be printed/);
  });
});
