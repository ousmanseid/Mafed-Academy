/**
 * Unit tests of mark-entry happy paths run without a database. They need the Registrar's mark-entry periods
 * (Test / Assignment / Final) to be open; the closed-period rules are tested in assessment-entry-windows.spec.ts.
 */
export function openEntryWindowsFor(ids: string[]) {
  const now = Date.now();
  const out = new Map<string, Map<string, { category: string; opensAt: Date; closesAt: Date; isActive: boolean }>>();
  for (const id of new Set(ids.filter(Boolean))) {
    out.set(
      id,
      new Map(
        (['test', 'assignment', 'final'] as const).map((category) => [
          category,
          { category, opensAt: new Date(now - 86_400_000), closesAt: new Date(now + 86_400_000), isActive: true },
        ]),
      ),
    );
  }
  return out;
}
