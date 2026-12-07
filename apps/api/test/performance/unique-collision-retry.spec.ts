import { describe, expect, it, vi } from 'vitest';
import { isUniqueCollisionOn, retryOnUniqueCollision } from '../../src/common/unique-collision-retry.js';

// Regression: under concurrent load (stress test, 200 users) simultaneous admission submissions
// computed the same count + 1 application number and half of them failed with 409
// UNIQUE_CONSTRAINT_VIOLATION. The insert is now retried with a regenerated number.
const collision = (target: unknown) => Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target } });

describe('retryOnUniqueCollision', () => {
  it('regenerates and retries when a generated unique value was taken concurrently', async () => {
    let number = 7;
    const taken = new Set([7, 8]);
    const run = vi.fn(async () => {
      if (taken.has(number)) throw collision(['applicationNumber']);
      return `APP-${number}`;
    });
    const regenerate = vi.fn(async () => {
      number += 1;
    });
    await expect(retryOnUniqueCollision(run, { fields: ['applicationNumber'], regenerate })).resolves.toBe('APP-9');
    expect(run).toHaveBeenCalledTimes(3);
    expect(regenerate).toHaveBeenCalledTimes(2);
  });

  it('never retries other errors or collisions on caller-supplied fields', async () => {
    const regenerate = vi.fn(async () => undefined);
    await expect(
      retryOnUniqueCollision(async () => Promise.reject(collision(['providerReference'])), { fields: ['applicationNumber'], regenerate }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      retryOnUniqueCollision(async () => Promise.reject(Object.assign(new Error('x'), { code: 'P2003' })), { fields: ['applicationNumber'], regenerate }),
    ).rejects.toMatchObject({ code: 'P2003' });
    expect(regenerate).not.toHaveBeenCalled();
  });

  it('gives up after maxAttempts', async () => {
    const run = vi.fn(async () => Promise.reject(collision('Application_applicationNumber_key')));
    await expect(
      retryOnUniqueCollision(run, { fields: ['applicationNumber'], regenerate: async () => undefined, maxAttempts: 3 }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('matches field-name arrays and constraint-name strings', () => {
    expect(isUniqueCollisionOn(collision(['applicationNumber']), ['applicationNumber'])).toBe(true);
    expect(isUniqueCollisionOn(collision('Application_applicationNumber_key'), ['applicationNumber'])).toBe(true);
    // What PostgreSQL actually reports for the mapped column (seen in the stress-test DB log):
    expect(isUniqueCollisionOn(collision('application_application_number_key'), ['applicationNumber'])).toBe(true);
    expect(isUniqueCollisionOn(collision(['application_number']), ['applicationNumber'])).toBe(true);
    expect(isUniqueCollisionOn(collision(['email']), ['applicationNumber'])).toBe(false);
    expect(isUniqueCollisionOn(new Error('x'), ['applicationNumber'])).toBe(false);
    expect(isUniqueCollisionOn(null, ['applicationNumber'])).toBe(false);
  });
});
