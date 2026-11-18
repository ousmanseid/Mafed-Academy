import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ApiErrorCode, SmisDomainError } from '@mafed/shared';
import { ZodValidationPipe } from '../../src/common/pipes/zod-validation.pipe.js';

describe('ZodValidationPipe (SC-20, ERR-01)', () => {
  const testSchema = z.object({
    username: z.string().min(3),
    email: z.string().email(),
    age: z.number().int().positive(),
  });

  const pipe = new ZodValidationPipe(testSchema);

  it('passes valid payloads through without modification', () => {
    const validData = {
      username: 'john_doe',
      email: 'john@example.com',
      age: 25,
    };

    const result = pipe.transform(validData, { type: 'body' });
    expect(result).toEqual(validData);
  });

  it('rejects invalid payloads with ERR-01 and field details', () => {
    const invalidData = {
      username: 'j', // too short
      email: 'not-an-email',
      age: -5, // negative
    };

    try {
      pipe.transform(invalidData, { type: 'body' });
      expect.fail('Expected pipe to throw SmisDomainError');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      const domainError = err as SmisDomainError;
      expect(domainError.code).toBe(ApiErrorCode.ERR_01);
      expect(domainError.httpStatus).toBe(400);
      expect(domainError.details.length).toBe(3);

      const fields = domainError.details.map((d) => d.field);
      expect(fields).toContain('username');
      expect(fields).toContain('email');
      expect(fields).toContain('age');
    }
  });

  it('passes values through unmodified when no schema is bound', () => {
    const unboundPipe = new ZodValidationPipe();
    const rawData = { random: 'data', num: 123 };
    const result = unboundPipe.transform(rawData, { type: 'custom' });
    expect(result).toEqual(rawData);
  });
});
