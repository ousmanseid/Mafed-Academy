/** Parses one gradebook cell: '' is "not entered"; otherwise a number between 0 and max (half marks allowed). */
export function parseMarkCell(value: string, max: number): { ok: true; score: number | null } | { ok: false } {
  const v = value.trim();
  if (v === '') return { ok: true, score: null };
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) return { ok: false };
  return { ok: true, score: n };
}

/** 12 → "12", 12.5 → "12.5", 12.25 → "12.25". */
export const fmtMark = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
