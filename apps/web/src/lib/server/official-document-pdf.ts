import { readFile } from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';
import { SCHOOL_ADDRESS, SCHOOL_EMAIL, SCHOOL_NAME, SCHOOL_PHONE } from '@/lib/school-contact';
import { PdfDocument, readRgbaPng, textWidth } from './pdf-writer';

interface Mark { score: number; maxMarks: number }
interface Semester {
  value: number | null;
  rank: number | null;
  cohortSize: number | null;
  total: number | null;
  maxTotal: number | null;
  previousSchool: { schoolName: string | null; rank: string | null } | null;
}
interface Year {
  academicYear: string;
  grade: string;
  section: string | null;
  enrollmentStatus: string;
  subjects: Array<{ name: string; semester1: number | null; semester2: number | null; final: number | null; semester1Previous: Mark | null; semester2Previous: Mark | null }>;
  complete: boolean;
  /** 'semester2' only on documents issued before both semesters were averaged. */
  averageBasis?: string;
  semester1: Semester;
  semester2: Semester;
  annualAverage: number | null;
  annualTotal: number | null;
  rank: { position: number | null; of: number | null } | null;
  outcome: string;
  promotion: string;
  supplementaryApplied: boolean;
}
interface PreviousTotals { average: number | null; total?: number | null; rank: number | string | null }
interface PreviousRecord {
  schoolName: string | null;
  academicYear: string;
  gradeName: string;
  isMinistryExam?: boolean;
  subjects: Array<{ subjectName: string; semester1: number | null; semester2: number | null; score?: number | null; yearlyAverage: number | null; maxMarks: number }>;
  semester1: PreviousTotals | null;
  semester2: PreviousTotals | null;
  yearly: PreviousTotals | null;
  ministry?: { score: number | null; maxScore: number } | null;
}
export interface IssuedDocument {
  documentNumber: string;
  verificationCode: string;
  verificationUrl: string;
  issuedAt: string;
  /** Who approved it, read when it is printed. */
  signatures?: Array<{ role: string; signed: boolean; name: string | null; image: string | null }>;
  content: {
    docType: 'Transcript' | 'GraduationCertificate' | 'TransferTranscript';
    student: { fullName: string; studentCode: string; gender: string | null; dateOfBirth: string | null };
    years: Year[];
    previousSchools: PreviousRecord[];
    overall: { completedYears: number; average: number | null };
    passMark: number;
    studentStatus: string;
    graduatedAt: string | null;
    verifiedByName: string;
    issuedByName: string;
    /** Absent on documents issued before the Registrar could issue them: those were approved by the Director. */
    issuedByRole?: 'Registrar' | 'Director';
    /** Transfer transcripts only. */
    transfer?: { requestNumber: string; destinationSchool: string; transferDate: string | null; lastGrade: string | null; feesPaid?: boolean } | null;
  };
}

const STAMP = 310; // points
const NAVY: [number, number, number] = [11, 24, 67];
const GREY: [number, number, number] = [71, 85, 105];
const RULE: [number, number, number] = [100, 116, 139];
const TINT: [number, number, number] = [226, 232, 240];

const mark = (v: number | null | undefined) => (v === null || v === undefined ? '—' : Number.isInteger(v) ? String(v) : v.toFixed(2));
const day = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Addis_Ababa' }).format(new Date(iso)) : '—';
const outOf = (v: number | null | undefined, max: number | null | undefined) => `${mark(v)}${v !== null && v !== undefined && max && max !== 100 ? ` / ${mark(max)}` : ''}`;
const STATUS: Record<string, string> = { Active: 'Studying at the school', Suspended: 'Suspended', Transferred_Out: 'Transferred to another school', Withdrawn: 'Withdrawn', Graduated: 'Graduated' };

/** How the year ended, in words. */
export function yearOutcome(y: Year): string {
  if (y.enrollmentStatus === 'TransferredOut') return 'Transferred to another school during this year';
  if (y.enrollmentStatus === 'Withdrawn') return 'Withdrawn during this year';
  if (!y.complete) return 'Year not complete; a dash means that no result is published';
  const result = y.outcome === 'Pass' ? 'Passed' : y.outcome === 'Fail' ? 'Not promoted' : 'Not decided';
  const next = { Promoted: 'promoted to the next grade', Repeating: 'repeats the grade', Graduated: 'completed Grade 12 and graduated' }[y.promotion];
  return `${result}${y.supplementaryApplied ? ' after supplementary examination' : ''}${next ? `, ${next}` : ''}`;
}

type Row = [string, string, string, string];
function yearRows(y: Year): { subjects: Row[]; summary: Row[]; notes: string[] } {
  const own = (v: number | null, previous: Mark | null) => (previous ? outOf(previous.score, previous.maxMarks) : mark(v));
  const total = (s: Semester) => (s.previousSchool ? outOf(s.total, s.maxTotal) : mark(s.total));
  const rank = (s: Semester) => (s.previousSchool ? s.previousSchool.rank || '—' : s.rank ? `${s.rank}${s.cohortSize ? ` / ${s.cohortSize}` : ''}` : '—');
  return {
    subjects: y.subjects.map((s) => [s.name, own(s.semester1, s.semester1Previous), own(s.semester2, s.semester2Previous), mark(s.final)]),
    summary: [
      ['TOTAL', total(y.semester1), total(y.semester2), mark(y.annualTotal)],
      ['AVERAGE', mark(y.semester1.value), mark(y.semester2.value), mark(y.annualAverage)],
      ['RANK', rank(y.semester1), rank(y.semester2), y.rank?.position ? `${y.rank.position}${y.rank.of ? ` / ${y.rank.of}` : ''}` : '—'],
    ],
    notes: [
      `Status: ${yearOutcome(y)}.`,
      ...[y.semester1, y.semester2].flatMap((s, i) =>
        s.previousSchool ? [`Semester ${i + 1} was completed at ${s.previousSchool.schoolName || 'the previous school'}: as reported by that school${y.averageBasis === 'with_previous_school' ? '. The annual average uses both semesters' : ', not part of the average'}.`] : [],
      ),
    ],
  };
}

function previousRows(p: PreviousRecord): { subjects: Row[]; summary: Row[]; notes: string[] } {
  if (p.isMinistryExam) return { subjects: [], summary: [], notes: [`Result: ${p.ministry?.score !== null && p.ministry?.score !== undefined ? `${mark(p.ministry.score)} / ${mark(p.ministry.maxScore)}` : 'not recorded'}.`] };
  const of = (pick: (t: PreviousTotals | null) => string): [string, string, string] => [pick(p.semester1), pick(p.semester2), pick(p.yearly)];
  return {
    subjects: p.subjects.map((s) => [s.subjectName, outOf(s.semester1, s.maxMarks), outOf(s.semester2, s.maxMarks), outOf(s.yearlyAverage ?? s.score, s.maxMarks)]),
    summary: [
      ['TOTAL', ...of((t) => mark(t?.total))],
      ['AVERAGE', ...of((t) => mark(t?.average))],
      ['RANK', ...of((t) => (t?.rank ? String(t.rank) : '—'))],
    ],
    notes: ['As reported by the previous school; not part of the Mafed Academy averages.'],
  };
}

/** Cuts a text that is wider than its cell. */
function fit(text: string, width: number, size: number, font: 'regular' | 'bold' = 'regular'): string {
  if (textWidth(text, size, font) <= width) return text;
  let cut = text;
  while (cut && textWidth(`${cut}...`, size, font) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}...`;
}

const pictures = new Map<string, Promise<ReturnType<typeof readRgbaPng>>>();
const loadPicture = (name: string) => {
  let picture = pictures.get(name);
  if (!picture) {
    picture = readFile(path.join(process.cwd(), 'public', 'images', name)).then(readRgbaPng);
    picture.catch(() => pictures.delete(name));
    pictures.set(name, picture);
  }
  return picture;
};

function drawQr(page: ReturnType<PdfDocument['addPage']>, value: string, x: number, y: number, size: number) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const cell = size / modules.size;
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++)
      if (modules.data[row * modules.size + col]) page.box(x + col * cell, y + row * cell, cell + 0.05, cell + 0.05, { fill: [0, 0, 0] });
}

/** The school's letter to the new school: one page, in front of the transcript. */
function transferLetter(pdf: PdfDocument, doc: IssuedDocument) {
  const { content: c } = doc;
  const t = c.transfer!;
  const [L, R] = [60, 535];
  const page = pdf.addPage();
  page.image(L, 44, 54, 66.5);
  page.text(SCHOOL_NAME, 128, 68, { size: 22, font: 'bold', color: NAVY });
  page.text(SCHOOL_ADDRESS, 128, 86, { size: 9, color: GREY });
  page.text(`${SCHOOL_PHONE}  ·  ${SCHOOL_EMAIL}`, 128, 99, { size: 9, color: GREY });
  page.line(L, 124, R, 124, 1.5, NAVY);
  page.text(`Ref. ${doc.documentNumber}`, L, 148, { size: 10 });
  page.text(`Date: ${day(doc.issuedAt)}`, R, 148, { size: 10, align: 'right' });
  page.text('To:', L, 186, { size: 11 });
  page.text(fit(t.destinationSchool, R - L - 30, 11, 'bold'), L + 26, 186, { size: 11, font: 'bold' });
  page.text('TRANSFER LETTER', (L + R) / 2, 226, { size: 16, font: 'bold', color: NAVY, align: 'center' });

  let y = 262;
  const paragraph = (text: string) => {
    let line = '';
    const put = () => { page.text(line, L, y, { size: 11 }); y += 17; };
    for (const word of text.split(/\s+/)) {
      const longer = line ? `${line} ${word}` : word;
      if (line && textWidth(longer, 11) > R - L) { put(); line = word; } else line = longer;
    }
    if (line) put();
    y += 9;
  };
  paragraph(`This is to certify that the student named below studied at ${SCHOOL_NAME} until ${day(t.transferDate)} and is transferred to your school at the request of the family.`);
  const last = c.years.at(-1);
  const facts: Array<[string, string]> = [
    ['Student', c.student.fullName],
    ['Student ID', c.student.studentCode],
    ['Date of birth', day(c.student.dateOfBirth)],
    ['Gender', c.student.gender || '—'],
    ['Last grade', t.lastGrade || last?.grade || '—'],
    ['Leaving date', day(t.transferDate)],
    ['New school', t.destinationSchool],
  ];
  y += 2;
  for (const [label, value] of facts) {
    page.box(L, y - 14, 130, 22, { fill: TINT });
    page.box(L, y - 14, R - L, 22, { stroke: RULE, width: 0.5 });
    page.text(label, L + 8, y + 1, { size: 10, color: GREY });
    page.text(fit(value, R - L - 150, 10.5, 'bold'), L + 140, y + 1, { size: 10.5, font: 'bold' });
    y += 22;
  }
  y += 20;
  if (t.feesPaid) paragraph(`All school fees up to the leaving month are paid. The student has no unpaid fees at ${SCHOOL_NAME}.`);
  if (c.years.length || c.previousSchools.length) paragraph('The official transcript of the student follows on the next page.');
  paragraph('We ask you to admit the student, and we wish them success in their studies.');
  signatures(pdf, page, doc, [[L, 225], [245, 410]], 690);
  drawQr(page, doc.verificationUrl, 455, 632, 80);
  page.text('Scan to verify', 495, 724, { size: 7.5, color: GREY, align: 'center' });
}

function transcript(pdf: PdfDocument, doc: IssuedDocument) {
  const { content: c } = doc;
  const [L, R] = [40, 555];
  const BOTTOM = 790;
  const COLS = [L, 300, 385, 470, R] as const; // subject, semester 1, semester 2, average
  const ROW = 14;
  let page = pdf.addPage();
  let y = 40;

  page.image(L, y - 6, 46, 56.7);
  page.text(SCHOOL_NAME, 98, y + 14, { size: 18, font: 'bold', color: NAVY });
  page.text(`${SCHOOL_ADDRESS}  ·  ${SCHOOL_PHONE}  ·  ${SCHOOL_EMAIL}`, 98, y + 30, { size: 8, color: GREY });
  page.text(c.transfer ? 'OFFICIAL TRANSFER TRANSCRIPT' : 'OFFICIAL ACADEMIC TRANSCRIPT', R, y + 14, { size: 11, font: 'bold', color: NAVY, align: 'right' });
  page.text(`No. ${doc.documentNumber}`, R, y + 30, { size: 9, align: 'right' });
  page.text(`Issued ${day(doc.issuedAt)}`, R, y + 43, { size: 9, align: 'right' });
  y += 60;
  page.line(L, y, R, y, 1.5, NAVY);
  y += 18;
  const facts: Array<[string, string]> = [
    ['Student', c.student.fullName],
    ['Student ID', c.student.studentCode],
    ['Date of birth', day(c.student.dateOfBirth)],
    ['Gender', c.student.gender || '—'],
    ...(c.transfer
      ? ([['Transfer to', c.transfer.destinationSchool], ['Transfer date', day(c.transfer.transferDate)], ['Last grade', c.transfer.lastGrade || '—'], ['Request No.', c.transfer.requestNumber]] as Array<[string, string]>)
      : ([['Status', STATUS[c.studentStatus] ?? c.studentStatus]] as Array<[string, string]>)),
  ];
  facts.forEach(([label, value], i) => {
    const x = i % 2 ? 320 : L;
    page.text(label, x, y, { color: GREY });
    page.text(fit(value, 190, 9.5, 'bold'), x + 68, y, { size: 9.5, font: 'bold' });
    if (i % 2 || i === facts.length - 1) y += 15;
  });
  y += 6;

  const next = () => {
    page = pdf.addPage();
    y = 44;
    page.text(`${c.student.fullName}  ·  ${c.student.studentCode}`, L, y, { font: 'bold' });
    page.text(`No. ${doc.documentNumber}`, R, y, { align: 'right' });
    page.line(L, y + 6, R, y + 6);
    y += 24;
  };
  const table = (title: string, body: ReturnType<typeof yearRows>) => {
    const height = 18 + (body.subjects.length ? (body.subjects.length + 4) * ROW : 0) + body.notes.length * 11 + 14;
    if (y + Math.min(height, BOTTOM - 70) > BOTTOM) next();
    const heading = (suffix = '') => {
      page.text(fit(title + suffix, R - L, 10.5, 'bold'), L, y + 8, { size: 10.5, font: 'bold', color: NAVY });
      y += 15;
    };
    const draw = (cells: Row | string[], bold: boolean, tint: boolean) => {
      if (tint) page.box(L, y, R - L, ROW, { fill: TINT });
      cells.forEach((cell, i) => {
        const [a, b] = [COLS[i]!, COLS[i + 1]!];
        const font = bold || i === 3 ? 'bold' : 'regular';
        if (i === 0) page.text(fit(cell, b - a - 10, 8.5, font), a + 5, y + 10, { size: 8.5, font });
        else page.text(fit(cell, b - a - 6, 8.5, font), (a + b) / 2, y + 10, { size: 8.5, font, align: 'center' });
      });
      page.line(L, y, R, y, 0.5, RULE);
      page.line(L, y + ROW, R, y + ROW, 0.5, RULE);
      for (const x of COLS) page.line(x, y, x, y + ROW, 0.5, RULE);
      y += ROW;
    };
    const head = () => draw(['Subject', 'Semester 1', 'Semester 2', 'Annual Average'], true, true);
    heading();
    if (body.subjects.length) {
      head();
      const rows = [...body.subjects.map((r) => ({ r, sum: false })), ...body.summary.map((r) => ({ r, sum: true }))];
      for (const { r, sum } of rows) {
        if (y + ROW > BOTTOM) {
          next();
          heading(' (continued)');
          head();
        }
        draw(r, sum, sum);
      }
    }
    for (const note of body.notes) {
      if (y + 11 > BOTTOM) next();
      page.text(fit(note, R - L, 8), L, y + 9, { size: 8, color: GREY });
      y += 11;
    }
    y += 12;
  };

  for (const p of c.previousSchools) {
    table(`${p.isMinistryExam ? 'Grade 8 Ministry Examination' : p.gradeName} — ${p.academicYear} — ${p.schoolName || 'Previous school'}`, previousRows(p));
  }
  for (const yr of c.years) table(`${yr.grade}${yr.section ? `, Section ${yr.section.replace(/^section\s+/i, '')}` : ''} — Academic year ${yr.academicYear}`, yearRows(yr));

  if (y + 165 > BOTTOM) next();
  if (c.overall.average !== null) {
    page.text(`Overall average of ${c.overall.completedYears} completed ${c.overall.completedYears === 1 ? 'year' : 'years'} at ${SCHOOL_NAME}: ${mark(c.overall.average)}`, L, y + 8, { font: 'bold' });
    y += 14;
  }
  page.text(`Marks are out of 100 unless shown otherwise. The pass mark is ${mark(c.passMark)}.`, L, y + 8, { size: 8, color: GREY });
  y += 60;
  signatures(pdf, page, doc, [[L, 195], [215, 370]], y);
  drawQr(page, doc.verificationUrl, 470, y - 48, 80);
  page.text('Scan to verify', 510, y + 44, { size: 7.5, color: GREY, align: 'center' });
}

function footers(pdf: PdfDocument, doc: IssuedDocument) {
  const [L, R] = [40, 555];
  pdf.pages.forEach((p, i) => {
    p.line(L, 804, R, 804, 0.4, RULE);
    p.text(`Verification code ${doc.verificationCode}  ·  valid only with signatures and the school stamp`, L, 816, { size: 7.5, color: GREY });
    p.text(`Page ${i + 1} of ${pdf.pages.length}`, R, 816, { size: 7.5, color: GREY, align: 'right' });
  });
}

/** Names print in the standard typefaces: one in another script is left for the hand-written signature. */
const latin = (name: string | null | undefined) => (name && /^[\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019]*$/.test(name) ? name : '');

/** A signature only where that person approved the document; otherwise the line stays free for signing by hand. */
function signatures(pdf: PdfDocument, page: ReturnType<PdfDocument['addPage']>, doc: IssuedDocument, [a, b]: [[number, number], [number, number]], y: number) {
  const { verifiedByName, issuedByName, issuedByRole } = doc.content;
  for (const [[x1, x2], role, frozenName] of [[a, 'Registrar', verifiedByName], [b, 'School Director', issuedByRole === 'Registrar' ? '' : issuedByName]] as const) {
    const signed = doc.signatures?.find((s) => s.role === role && s.signed);
    if (signed?.image) {
      const picture = readRgbaPng(Buffer.from(signed.image.slice(signed.image.indexOf(',') + 1), 'base64'));
      const scale = Math.min((x2 - x1) / picture.width, 42 / picture.height);
      const [w, h] = [picture.width * scale, picture.height * scale];
      page.image((x1 + x2 - w) / 2, y - h - 1, w, h, pdf.addPicture(picture));
    }
    page.line(x1, y, x2, y, 0.8, RULE);
    page.text(fit(frozenName || latin(signed?.name) || ' ', x2 - x1, 9, 'bold'), (x1 + x2) / 2, y + 12, { font: 'bold', align: 'center' });
    page.text(`${role}, signature and stamp`, (x1 + x2) / 2, y + 23, { size: 8, color: GREY, align: 'center' });
  }
}

function certificate(pdf: PdfDocument, doc: IssuedDocument) {
  const { content: c } = doc;
  const page = pdf.addPage(842, 595);
  const mid = 421;
  page.box(24, 24, 794, 547, { stroke: NAVY, width: 3 });
  page.box(32, 32, 778, 531, { stroke: [180, 138, 40], width: 1 });
  page.image(mid - 34, 50, 68, 83.8);
  page.text(SCHOOL_NAME.toUpperCase(), mid, 162, { size: 24, font: 'bold', color: NAVY, align: 'center' });
  page.text(`${SCHOOL_ADDRESS}  ·  ${SCHOOL_PHONE}`, mid, 178, { size: 9, color: GREY, align: 'center' });
  page.text('GRADUATION CERTIFICATE', mid, 220, { size: 22, font: 'bold', color: [140, 100, 20], align: 'center' });
  page.text('This is to certify that', mid, 252, { size: 12, color: GREY, align: 'center' });
  let size = 28;
  while (size > 14 && textWidth(c.student.fullName, size, 'bold') > 680) size--;
  page.text(c.student.fullName, mid, 290, { size, font: 'bold', color: NAVY, align: 'center' });
  page.line(171, 300, 671, 300, 0.8, [180, 138, 40]);
  page.text(`Student ID ${c.student.studentCode}${c.student.dateOfBirth ? `  ·  born ${day(c.student.dateOfBirth)}` : ''}`, mid, 318, { size: 10.5, align: 'center' });
  const year = c.years[0];
  page.text(`has successfully completed ${year?.grade ?? 'Grade 12'} in the academic year ${year?.academicYear ?? ''}`.trimEnd(), mid, 350, { size: 13, align: 'center' });
  page.text(`and has fulfilled the graduation requirements of ${SCHOOL_NAME}.`, mid, 370, { size: 13, align: 'center' });
  page.text(`Graduation approved on ${day(c.graduatedAt)}`, mid, 394, { size: 10.5, color: GREY, align: 'center' });
  signatures(pdf, page, doc, [[90, 290], [330, 530]], 478);
  drawQr(page, doc.verificationUrl, 640, 418, 88);
  page.text('Scan to verify', 684, 518, { size: 8, color: GREY, align: 'center' });
  page.text(`Certificate No. ${doc.documentNumber}  ·  Issued ${day(doc.issuedAt)}  ·  Verification code ${doc.verificationCode}`, mid, 548, { size: 8.5, color: GREY, align: 'center' });
}

/** The printable copy of an issued document, always drawn from the content stored when it was approved. */
export async function renderOfficialDocument(doc: IssuedDocument): Promise<Buffer> {
  const isTranscript = doc.content.docType !== 'GraduationCertificate';
  const [crest, stamp] = await Promise.all([loadPicture('mafed-crest.png'), loadPicture('mafed-stamp.png')]);
  const pdf = new PdfDocument(`${doc.content.transfer ? 'Transfer letter and transcript' : isTranscript ? 'Transcript' : 'Graduation certificate'} ${doc.documentNumber}`, crest);
  if (isTranscript) {
    // Documents issued before the letter existed print as they were.
    const letter = doc.content.transfer?.feesPaid !== undefined;
    if (letter) transferLetter(pdf, doc);
    if (!letter || doc.content.years.length || doc.content.previousSchools.length) transcript(pdf, doc);
    footers(pdf, doc);
  }
  else certificate(pdf, doc);
  // The school stamp in the centre of every page, like ink on paper.
  const number = pdf.addPicture(stamp);
  for (const p of pdf.pages) p.image((p.width - STAMP) / 2, (p.height - STAMP) / 2, STAMP, STAMP, number, true);
  return pdf.build();
}
