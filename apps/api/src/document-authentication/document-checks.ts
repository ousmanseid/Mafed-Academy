/**
 * The rules that decide what an automatic check of an application document found. Pure functions: the text comes from
 * document-reader, the database facts from DocumentAuthenticationService.
 *
 * "Verified" means every check that applies has passed. It is a check of the file and of its content against the
 * application, never a confirmation by the office that issued the document: no such service is connected.
 */
export type CheckOutcome = 'passed' | 'failed' | 'review' | 'skipped';
export type AuthenticationStatus = 'Verified' | 'VerificationFailed' | 'NeedsManualReview';

export interface DocumentCheck {
  key: string;
  label: string;
  outcome: CheckOutcome;
  detail: string;
}

export interface ReadDocument {
  text: string;
  /** 0-100; 100 for text stored in the file itself. */
  confidence: number;
  source: 'text' | 'ocr' | 'none';
  pageCount: number;
  /** Shorter side of the page image in pixels; null for text stored in the file. */
  shortSide: number | null;
}

export interface CheckSubject {
  requirementCode: string;
  studentName: string;
  guardianName: string;
  /** ISO date or empty. */
  dateOfBirth: string;
  marks: number[];
}

export interface ExtractedField {
  label: string;
  value: string;
  /** What the application says, when the two were compared. */
  expected?: string;
  matches?: boolean;
}

type Family = 'birth' | 'identity' | 'ministry' | 'transcript' | 'transfer';

const FAMILY_NAME: Record<Family, string> = {
  birth: 'a birth certificate',
  identity: 'an identity document',
  ministry: 'a ministry examination result',
  transcript: 'a school transcript',
  transfer: 'a transfer letter',
};

const FAMILY_SIGNS: Record<Family, RegExp[]> = {
  birth: [/\bbirth\b/, /place of birth/, /certificate of (?:live )?birth|birth certificate/, /ልደት/, /dhaloota/],
  identity: [/identi(?:ty|fication)/, /\bpass ?port\b/, /national id|\bfayda\b/, /driv(?:er|ing) licen[cs]e/, /\bkebele\b|\bworeda\b/, /\bresident/, /መታወቂያ/, /ነዋሪ/, /ቀበሌ/, /waraqaa eenyummaa/],
  ministry: [/ministry of education|education bureau/, /(?:regional|national|ministry) exam/, /leaving (?:certificate|exam)/, /exam(?:ination)? result/, /ትምህርት ሚኒስቴር|ትምህርት ቢሮ/, /ፈተና/, /biiroo barnootaa/],
  transcript: [/transcript/, /report card|student report|academic record/, /\bsemester\b/, /\baverage\b/, /\bmathematics\b/, /\benglish\b/, /\b(?:physics|chemistry|biology|geography|history)\b/, /ሴሚስተር/, /ውጤት/, /አማካይ/, /ትራንስክሪፕት/],
  transfer: [/\btransfer/, /\bclearance\b/, /school leaving|leaving letter/, /to whom it may concern/, /መሸኛ/, /ዝውውር/],
};

/** Families a requirement accepts, and the grade its records must cover. */
export function requirementOf(code: string): { accepts: Family[]; grade: number | null; person: 'student' | 'guardian'; needsBirthDate: boolean } {
  const c = code.toUpperCase();
  const grade = Number(/GRADE_?(\d{1,2})/.exec(c)?.[1]) || (/MINISTRY/.test(c) ? 8 : null);
  if (/GUARDIAN/.test(c)) return { accepts: ['identity'], grade: null, person: 'guardian', needsBirthDate: false };
  // The upload form accepts a Kebele ID in place of the birth certificate.
  if (/BIRTH/.test(c)) return { accepts: ['birth', 'identity'], grade: null, person: 'student', needsBirthDate: true };
  if (/TRANSFER|CLEARANCE|LEAVING/.test(c)) return { accepts: ['transfer', 'transcript'], grade: null, person: 'student', needsBirthDate: false };
  if (/MINISTRY/.test(c)) return { accepts: ['ministry', 'transcript'], grade, person: 'student', needsBirthDate: false };
  return { accepts: ['transcript', 'ministry'], grade, person: 'student', needsBirthDate: false };
}

export function plain(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}

/** Which parts of a name appear in the text; a letter or two may be misread. */
export function nameParts(name: string, text: string): { parts: string[]; found: string[] } {
  const parts = plain(name).split(' ').filter((p) => p.length >= 3);
  const words = [...new Set(plain(text).split(' '))];
  const found = parts.filter((p) => {
    const limit = p.length <= 4 ? 0 : p.length <= 6 ? 1 : 2;
    return words.some((w) => distance(p, w, limit) <= limit);
  });
  return { parts, found };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const key = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Dates in the text, each as every reading it allows (12/05/2011 may be 12 May or 5 December). */
export function datesIn(text: string): Array<{ raw: string; readings: string[] }> {
  const out: Array<{ raw: string; readings: string[] }> = [];
  const add = (raw: string, list: Array<[number, number, number]>) => {
    const readings = list.filter(([y, m, d]) => y >= 1900 && y <= 2100 && m >= 1 && m <= 13 && d >= 1 && d <= 31).map((x) => key(...x));
    if (readings.length > 0) out.push({ raw: raw.trim(), readings: [...new Set(readings)] });
  };
  for (const m of text.matchAll(/\b(\d{1,2})\s?[/.\-]\s?(\d{1,2})\s?[/.\-]\s?(\d{4})\b/g)) {
    const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    add(m[0], [[y, b, a], [y, a, b]]);
  }
  for (const m of text.matchAll(/\b(\d{4})\s?[/.\-]\s?(\d{1,2})\s?[/.\-]\s?(\d{1,2})\b/g)) add(m[0], [[Number(m[1]), Number(m[2]), Number(m[3])]]);
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/g)) {
    add(m[0], [[Number(m[3]), MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1, Number(m[1])]]);
  }
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g)) {
    add(m[0], [[Number(m[3]), MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()) + 1, Number(m[2])]]);
  }
  return out;
}

/** The same day in the Ethiopian calendar, in which most local certificates are written. */
export function ethiopianDate(iso: string): string | null {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-u-ca-ethiopic', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' }).formatToParts(date);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return n('year') && n('month') && n('day') ? key(n('year'), n('month'), n('day')) : null;
}

const GRADE_WORDS: Record<string, number> = { eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

export function gradesIn(text: string): number[] {
  const t = plain(text);
  const found = new Set<number>();
  for (const m of t.matchAll(/\b(?:grade|class|kutaa)\s*(\d{1,2}|viii|ix|xii|xi|x|eight|nine|ten|eleven|twelve)\b/g)) found.add(GRADE_WORDS[m[1]!] ?? Number(m[1]));
  for (const m of t.matchAll(/(\d{1,2})\s*(?:th|ኛ)\s*(?:grade|ክፍል)/g)) found.add(Number(m[1]));
  return [...found].filter((g) => g >= 1 && g <= 12);
}

function labelled(text: string, label: RegExp): string | null {
  for (const line of text.split(/\r?\n/)) {
    const m = label.exec(line);
    const value = m ? line.slice(m.index + m[0].length).replace(/^[\s:.\-–|_]+/, '').trim() : '';
    if (value.length >= 2) return value.slice(0, 80);
  }
  return null;
}

/** Everything that depends on what the document says. */
export function contentChecks(doc: ReadDocument, subject: CheckSubject): { checks: DocumentCheck[]; extracted: ExtractedField[] } {
  const checks: DocumentCheck[] = [];
  const extracted: ExtractedField[] = [];
  const requirement = requirementOf(subject.requirementCode);
  const text = doc.text;
  const lower = plain(text);
  const words = lower.split(' ').filter((w) => w.length >= 2);
  const latinWords = words.filter((w) => /^[a-z]{3,}$/.test(w)).length;
  const hasEthiopic = /[\u1200-\u137f]/.test(text);

  const readable = words.length >= 8 && doc.confidence >= 55 && (doc.shortSide === null || doc.shortSide >= 500);
  checks.push({
    key: 'readability', label: 'Readable',
    outcome: readable ? 'passed' : 'review',
    detail: readable
      ? 'The text can be read.'
      : words.length < 8
        ? 'Almost no text could be read. The scan may be blurred, dark or empty.'
        : doc.shortSide !== null && doc.shortSide < 500
          ? 'The image is too small to read reliably.'
          : 'The text is hard to read.',
  });
  if (words.length < 8) {
    // Nothing below can be decided; saying "mismatch" would blame the applicant for a bad scan.
    for (const [k, label] of [['type', 'Document type'], ['name', 'Name']] as const) checks.push({ key: k, label, outcome: 'review', detail: 'Could not be checked because the text is not readable.' });
    return { checks, extracted };
  }

  const score = (f: Family) => FAMILY_SIGNS[f].filter((r) => r.test(text.toLowerCase()) || r.test(lower)).length;
  const accepted = Math.max(...requirement.accepts.map(score));
  const others = (Object.keys(FAMILY_SIGNS) as Family[]).filter((f) => !requirement.accepts.includes(f)).sort((a, b) => score(b) - score(a));
  const rival = others[0]!;
  const expectedName = FAMILY_NAME[requirement.accepts[0]!];
  if (accepted > 0 && score(rival) < accepted + 2) {
    checks.push({ key: 'type', label: 'Document type', outcome: 'passed', detail: `Looks like ${expectedName}.` });
  } else if (accepted === 0 && score(rival) >= 2 && doc.confidence >= 70) {
    checks.push({ key: 'type', label: 'Document type', outcome: 'failed', detail: `This looks like ${FAMILY_NAME[rival]}, not ${expectedName}.` });
  } else {
    checks.push({ key: 'type', label: 'Document type', outcome: 'review', detail: `It is not clear that this is ${expectedName}.` });
  }

  const personName = requirement.person === 'guardian' ? subject.guardianName : subject.studentName;
  const who = requirement.person === 'guardian' ? 'guardian' : 'student';
  const written = labelled(text, /\b(?:full\s*name|student'?s?\s*name|name\s*of\s*(?:the\s*)?(?:student|child|holder)|name)\b/i);
  const { parts, found } = nameParts(personName, text);
  const enough = Math.min(2, parts.length);
  if (parts.length === 0) {
    checks.push({ key: 'name', label: 'Name', outcome: 'review', detail: `The application has no ${who} name to compare with.` });
  } else {
    const ok = found.length >= enough;
    const comparable = latinWords >= 10 && doc.confidence >= 70;
    checks.push({
      key: 'name', label: 'Name',
      outcome: ok ? 'passed' : found.length === 0 && comparable ? 'failed' : 'review',
      detail: ok
        ? `The ${who}'s name is on the document.`
        : found.length > 0
          ? `Only part of the ${who}'s name was found: ${found.join(', ')}.`
          : !comparable && hasEthiopic
            ? 'The document is written in Amharic, so the name could not be compared.'
            : `The ${who}'s name was not found on the document.`,
    });
    extracted.push({ label: 'Name', value: ok ? written ?? personName : written ?? 'Not found', expected: personName, matches: ok });
  }

  if (requirement.needsBirthDate) {
    const iso = /^\d{4}-\d{2}-\d{2}/.exec(subject.dateOfBirth)?.[0];
    const dates = datesIn(text);
    const wanted = iso ? [iso, ethiopianDate(iso)] : [];
    const hit = dates.find((d) => d.readings.some((r) => wanted.includes(r)));
    const birthLine = text.split(/\r?\n/).find((l) => /birth|ልደት|dhaloota/i.test(l) && datesIn(l).length > 0);
    if (!iso) checks.push({ key: 'birthDate', label: 'Date of birth', outcome: 'review', detail: 'The application has no date of birth to compare with.' });
    else {
      checks.push({
        key: 'birthDate', label: 'Date of birth',
        outcome: hit ? 'passed' : birthLine && doc.confidence >= 70 ? 'failed' : 'review',
        detail: hit
          ? 'Matches the application.'
          : birthLine
            ? 'The date of birth on the document is different from the application.'
            : 'No date of birth could be read.',
      });
      extracted.push({ label: 'Date of birth', value: hit?.raw ?? (birthLine ? datesIn(birthLine)[0]!.raw : 'Not found'), expected: iso, matches: Boolean(hit) });
    }
  }

  if (requirement.grade) {
    const grades = gradesIn(text);
    const ok = grades.includes(requirement.grade);
    checks.push({
      key: 'grade', label: 'Grade',
      outcome: ok ? 'passed' : 'review',
      detail: ok ? `Covers Grade ${requirement.grade}.` : grades.length > 0 ? `Grade ${requirement.grade} was expected; the document mentions Grade ${grades.join(', ')}.` : `Grade ${requirement.grade} is not mentioned.`,
    });
    if (grades.length > 0) extracted.push({ label: 'Grade', value: grades.map((g) => `Grade ${g}`).join(', '), expected: `Grade ${requirement.grade}`, matches: ok });
  }

  if (requirement.accepts.includes('transcript') && requirement.accepts[0] !== 'transfer' && subject.marks.length >= 3) {
    const numbers = new Set([...text.matchAll(/\d{1,3}(?:[.,]\d{1,2})?/g)].map((m) => Number(m[0].replace(',', '.'))));
    const seen = subject.marks.filter((m) => numbers.has(m)).length;
    const ok = seen >= Math.ceil(subject.marks.length * 0.6);
    checks.push({ key: 'marks', label: 'Marks', outcome: ok ? 'passed' : 'review', detail: `${seen} of the ${subject.marks.length} marks typed in the application were found on the document.` });
  }

  const average = labelled(text, /\baverage\b/i);
  if (average && /\d/.test(average)) extracted.push({ label: 'Average', value: /\d{1,3}(?:[.,]\d+)?/.exec(average)![0] });
  const number = labelled(text, /\b(?:registration|certificate|admission|id|serial)\s*(?:no|number)\b\.?/i);
  if (number) extracted.push({ label: 'Document number', value: number.slice(0, 40) });
  const school = text.split(/\r?\n/).find((l) => /\b(school|academy)\b/i.test(l) && l.trim().length <= 90);
  if (school) extracted.push({ label: 'School', value: school.replace(/\s+/g, ' ').trim() });
  return { checks, extracted };
}

const sentences = (checks: DocumentCheck[]) => [...new Set(checks.map((c) => c.detail))].join(' ');

export function conclude(checks: DocumentCheck[]): { status: AuthenticationStatus; summary: string } {
  const failed = checks.filter((c) => c.outcome === 'failed');
  const review = checks.filter((c) => c.outcome === 'review');
  if (failed.length > 0) return { status: 'VerificationFailed', summary: sentences([...failed, ...review]) };
  if (review.length > 0) return { status: 'NeedsManualReview', summary: sentences(review) };
  return { status: 'Verified', summary: 'All automatic checks passed. Not confirmed with the office that issued the document.' };
}
