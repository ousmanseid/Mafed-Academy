import { SCHOOL_NAME, SCHOOL_PHONE } from './school-contact';

/**
 * Shared CSV export: only the data rows the user is looking at, never page chrome. Cells are quoted, quotes are
 * doubled, and formula-leading characters are neutralised so a spreadsheet never executes exported text.
 */
export function csvCell(v: unknown): string {
  let t = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/** Downloads rows under the school's name and phone number (a CSV holds no picture) as a UTF-8 CSV (with BOM so Excel shows Amharic and other non-Latin text correctly). */
export function downloadCsv(filename: string, header: string[] | null, rows: unknown[][]) {
  const body = toCsv([[SCHOOL_NAME, `Phone: ${SCHOOL_PHONE}`], [], ...(header ? [header] : []), ...rows]);
  const blob = new Blob([`\uFEFF${body}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^A-Za-z0-9._-]+/g, '-');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
