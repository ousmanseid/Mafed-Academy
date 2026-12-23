import { describe, expect, it, vi } from 'vitest';
import { firstFreeInSeries, nextEmployeeCode, nextFreeUsername } from '../../src/staff/recruitment-helpers.js';

describe('numbered series (employee codes, application codes, usernames)', () => {
  it('returns the first number when it is free, with one query', async () => {
    const findTaken = vi.fn().mockResolvedValue([]);
    expect(await firstFreeInSeries(7, (n) => `C-${n}`, findTaken)).toBe('C-7');
    expect(findTaken).toHaveBeenCalledTimes(1);
  });

  it('fills the first gap and continues past a fully taken block', async () => {
    const taken = Array.from({ length: 30 }, (_, i) => `C-${i + 1}`).filter((c) => c !== 'C-28');
    const findTaken = vi.fn(async (codes: string[]) => codes.filter((c) => taken.includes(c)));
    expect(await firstFreeInSeries(1, (n) => `C-${n}`, findTaken)).toBe('C-28');
    expect(findTaken).toHaveBeenCalledTimes(2);
  });

  it('skips employee codes already in use after rows were deleted', async () => {
    const year = new Date().getFullYear();
    const tx = {
      employee: {
        count: vi.fn().mockResolvedValue(2),
        findMany: vi.fn().mockResolvedValue([
          { employeeCode: `EMP-${year}-0003` },
          { employeeCode: `EMP-${year}-0004` },
        ]),
      },
    };
    expect(await nextEmployeeCode(tx)).toBe(`EMP-${year}-0005`);
  });

  it('keeps the plain username when free, otherwise adds the first free suffix', async () => {
    const withTaken = (names: string[]) => ({
      userAccount: { findMany: vi.fn().mockResolvedValue(names.map((username) => ({ username }))) },
    });
    expect(await nextFreeUsername(withTaken([]), 'hana.b')).toBe('hana.b');
    expect(await nextFreeUsername(withTaken(['hana.b', 'hana.b.1']), 'hana.b')).toBe('hana.b.2');
  });
});
