import { getActorDisplayName } from '@mafed/shared';

/**
 * Turns a system message into plain text for people: internal rule, use-case and role codes such as
 * "(BR-017)", "IC-13 Violation:" or "ACT-08" are left out or spelled out. Reference numbers people use
 * (invoices, receipts, applications, students, cases) have other shapes and are never touched.
 *
 * Presentation only: use it where a message is shown, never on data that is stored or sent back.
 */
const CODE = String.raw`(?:(?:IC|SC|WF|UC|MOD|EV|PR|UAT|AR)-\d{2}|(?:BR|TC|FR|NFR)-\d{3})(?![-\d])`;
const CODES = String.raw`\b${CODE}(?:\s*(?:,|&|\/|·|and)\s*${CODE})*`;

const RULES: Array<[RegExp, string]> = [
  // "IC-13 Violation: …", "Governance Gate TC-058 Violation: …", "TC-053 Isolation Violation: …"
  [new RegExp(String.raw`(?:Governance Gate\s+)?${CODES}(?:\s+[A-Z][a-z]+)?\s+Violation:\s*`, 'g'), ''],
  // "Statutory rule BR-021: …"
  [new RegExp(String.raw`(?:Statutory\s+)?\brule\s+${CODES}\s*:\s*`, 'gi'), ''],
  // " (IC-05, TC-023)", " (IC-07 conflict)"
  [new RegExp(String.raw`\s*\((?:per\s+|rule\s+)?${CODES}(?:\s+conflict)?\)`, 'g'), ''],
  // "(BR-011: only Grade 11 and 12)" keeps its explanation
  [new RegExp(String.raw`${CODES}\s*:\s*`, 'g'), ''],
  [new RegExp(String.raw`\((${CODES})\s+`, 'g'), '('],
  [new RegExp(String.raw`\s+(?:per|under)\s+(?:rule\s+|policy\s+)?${CODES}`, 'gi'), ''],
  [new RegExp(String.raw`\b(?:rule|policy)\s+${CODES}`, 'gi'), 'school policy'],
  // A code used as the subject of the sentence: "BR-030 prohibits …"
  [new RegExp(String.raw`(^|[.!?]\s+)${CODES}`, 'g'), '$1School policy'],
  [new RegExp(CODES, 'g'), 'school policy'],
];

const ANY_CODE = new RegExp(String.raw`\b(?:${CODE}|ACT-\d{2}\b)`);

export function plainMessage(text: string): string {
  if (!text || !ANY_CODE.test(text)) return text;
  let out = text
    // "ACT-08 (Teacher)" already names the role; a bare code is replaced by the role's name.
    .replace(/\bACT-\d{2}\s+\(([^)]+)\)/g, '$1')
    .replace(/\s*\(ACT-\d{2}\)/g, '')
    .replace(/\bACT-\d{2}\b/g, (code) => getActorDisplayName(code, 'this role'));
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  out = out.replace(/\s+([.,;:!?])/g, '$1').replace(/ {2,}/g, ' ').trim();
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : text;
}

/**
 * A stored status or category as people read it: "OfferAccepted" and "OFFER_ACCEPTED" give "Offer accepted".
 * Text that already has spaces, and short abbreviations, stay as they are.
 */
export function readable(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  if (!text || /\s/.test(text) || /^[A-Z0-9]{1,3}$/.test(text)) return text;
  const words = (/^[A-Z0-9_]+$/.test(text) ? text.toLowerCase() : text)
    .replace(/_+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1).replace(/ [A-Z](?=[a-z])/g, (m) => m.toLowerCase());
}

/** "Section B" whether the stored name is "B" or already "Section B". */
export function sectionLabel(name: string | null | undefined): string {
  const text = (name ?? '').trim();
  return !text || /^section\b/i.test(text) ? text : `Section ${text}`;
}

/** "2026-2027" from "Academic Year 2026-2027", for places already labelled as the academic year. */
export function yearLabel(name: string | null | undefined): string {
  return (name ?? '').trim().replace(/^academic year\s+/i, '');
}
