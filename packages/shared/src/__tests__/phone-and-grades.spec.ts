import { describe, expect, it } from 'vitest';
import {
  ethiopianPhoneVariants,
  formatEthiopianPhone,
  isValidEmailFormat,
  isValidEthiopianPhone,
  normalizeEthiopianPhone,
} from '../utils/phone.js';
import {
  isEnrollmentGradeLabel,
  isEnrollmentGradeNumber,
  parseGradeNumber,
  previousSchoolLevelFor,
} from '../utils/enrollment-grades.js';

describe('Ethiopian phone normalizer', () => {
  it.each([
    ['+251911234567', '+251911234567'],
    ['+251 911 234 567', '+251911234567'],
    ['251911234567', '+251911234567'],
    ['00251911234567', '+251911234567'],
    ['0911234567', '+251911234567'],
    ['911234567', '+251911234567'],
    ['(091) 123-4567', '+251911234567'],
    ['0711234567', '+251711234567'],
    ['+251 7 1123 4567', '+251711234567'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeEthiopianPhone(input)).toBe(expected);
    expect(isValidEthiopianPhone(input)).toBe(true);
  });

  it.each([
    '',
    '   ',
    '+2519112345',
    '+2519112345678',
    '+251811234567', // 8 is not a mobile prefix
    '0111234567', // Addis Ababa landline
    '+14155552671', // another country
    '91123456',
    'not-a-phone',
  ])('rejects %s', (input) => {
    expect(normalizeEthiopianPhone(input)).toBeNull();
    expect(isValidEthiopianPhone(input)).toBe(false);
  });

  it('treats null and undefined as invalid', () => {
    expect(normalizeEthiopianPhone(null)).toBeNull();
    expect(normalizeEthiopianPhone(undefined)).toBeNull();
  });

  it('lists every stored spelling of the same number for de-duplication', () => {
    expect(ethiopianPhoneVariants('0911 234 567')).toEqual([
      '+251911234567',
      '251911234567',
      '0911234567',
      '911234567',
    ]);
    expect(ethiopianPhoneVariants('12345')).toEqual([]);
  });

  it('formats for display', () => {
    expect(formatEthiopianPhone('0911234567')).toBe('+251 911 234 567');
    expect(formatEthiopianPhone('abc')).toBe('abc');
  });
});

describe('email format', () => {
  it('accepts normal addresses and rejects malformed ones', () => {
    expect(isValidEmailFormat('student@example.com')).toBe(true);
    expect(isValidEmailFormat(' a.b+c@mail.example.et ')).toBe(true);
    expect(isValidEmailFormat('student@example')).toBe(false);
    expect(isValidEmailFormat('student@@example.com')).toBe(false);
    expect(isValidEmailFormat('student example@x.com')).toBe(false);
    expect(isValidEmailFormat('')).toBe(false);
  });
});

describe('high-school enrollment grades', () => {
  it('allows Grades 9 to 12 only', () => {
    expect([7, 8, 9, 10, 11, 12, 13].map(isEnrollmentGradeNumber)).toEqual([
      false,
      false,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it('parses labels', () => {
    expect(parseGradeNumber('Grade 9')).toBe(9);
    expect(parseGradeNumber('GRADE_12')).toBe(12);
    expect(parseGradeNumber('none')).toBeNull();
    expect(isEnrollmentGradeLabel('Grade 8')).toBe(false);
    expect(isEnrollmentGradeLabel('GRADE_10')).toBe(true);
  });

  it('chooses primary schools for Grade 9 entrants and high schools otherwise', () => {
    expect(previousSchoolLevelFor(9)).toBe('PRIMARY');
    expect(previousSchoolLevelFor(10)).toBe('SECONDARY');
    expect(previousSchoolLevelFor(12)).toBe('SECONDARY');
  });
});
