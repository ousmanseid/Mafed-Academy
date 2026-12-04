import { describe, expect, it, vi } from 'vitest';
import { AuthController } from '../../src/auth/auth.controller.js';

/** Login identifier lookup: indexed exact matches first, escaped case-insensitive fallback last. */
describe('AuthController login account lookup', () => {
  function controllerWith(findFirst: ReturnType<typeof vi.fn>) {
    const prisma = { userAccount: { findFirst } };
    const controller = new AuthController({} as any, {} as any, {} as any, {} as any, prisma as any, {} as any);
    return (identifier: string) => (controller as any).findLoginAccount(identifier);
  }

  it('resolves an exact username/email match with a single indexed query', async () => {
    const findFirst = vi.fn().mockResolvedValueOnce({ id: 'u1' });
    const lookup = controllerWith(findFirst);
    await expect(lookup('teacher.one')).resolves.toEqual({ id: 'u1' });
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(findFirst.mock.calls[0][0].where).toEqual({
      OR: [{ username: 'teacher.one' }, { email: 'teacher.one' }],
    });
  });

  it('falls back to the person primary email, then to a case-insensitive match', async () => {
    const findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'u2' });
    const lookup = controllerWith(findFirst);
    await expect(lookup('mixed@example.org')).resolves.toEqual({ id: 'u2' });
    expect(findFirst.mock.calls[1][0].where).toEqual({ person: { primaryEmail: 'mixed@example.org' } });
    expect(findFirst.mock.calls[2][0].where.OR[0]).toEqual({
      username: { equals: 'mixed@example.org', mode: 'insensitive' },
    });
  });

  it('escapes LIKE wildcards so "%" or "_" can never match another account', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const lookup = controllerWith(findFirst);
    await expect(lookup('%')).resolves.toBeNull();
    await lookup('a_b');
    const fallbackPercent = findFirst.mock.calls[2][0].where.OR;
    const backslash = String.fromCharCode(92);
    expect(fallbackPercent[0].username.equals).toBe(`${backslash}%`);
    expect(fallbackPercent[1].email.equals).toBe(`${backslash}%`);
    expect(fallbackPercent[2].person.primaryEmail.equals).toBe(`${backslash}%`);
    expect(findFirst.mock.calls[5][0].where.OR[0].username.equals).toBe(`a${backslash}_b`);
  });
});
