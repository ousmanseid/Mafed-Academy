import { describe, expect, it } from 'vitest';
import { EtbCurrency } from '../utils/currency.js';

describe('EtbCurrency Utility (BR-027, DR-03, UP-8)', () => {
  it('correctly creates from integer cents', () => {
    const amount = EtbCurrency.fromCents(125050);
    expect(amount.toCents()).toBe(125050n);
    expect(amount.toNumber()).toBe(1250.5);
    expect(amount.toFixed()).toBe('1250.50');
    expect(amount.format()).toBe('ETB 1,250.50');
  });

  it('correctly creates from decimal birr string with commas', () => {
    const amount = EtbCurrency.fromBirr('2,500,000.75');
    expect(amount.toCents()).toBe(250000075n);
    expect(amount.toFixed()).toBe('2500000.75');
    expect(amount.format()).toBe('ETB 2,500,000.75');
  });

  it('handles negative numbers correctly', () => {
    const neg = EtbCurrency.fromBirr('-450.25');
    expect(neg.isNegative()).toBe(true);
    expect(neg.toFixed()).toBe('-450.25');
    expect(neg.format()).toBe('ETB -450.25');
  });

  it('performs exact addition and subtraction without floating-point errors', () => {
    const a = EtbCurrency.fromBirr('0.10');
    const b = EtbCurrency.fromBirr('0.20');
    const sum = a.add(b);
    expect(sum.toFixed()).toBe('0.30');
    expect(sum.toCents()).toBe(30n);

    const diff = sum.subtract(a);
    expect(diff.toFixed()).toBe('0.20');
  });

  it('performs multiplication with rounding', () => {
    const amount = EtbCurrency.fromBirr('100.00');
    const discounted = amount.multiply(0.85); // 15% discount
    expect(discounted.toFixed()).toBe('85.00');
  });

  it('correctly evaluates equality and comparisons', () => {
    const a = EtbCurrency.fromBirr('500.00');
    const b = EtbCurrency.fromBirr('500.00');
    const c = EtbCurrency.fromBirr('600.00');

    expect(a.equals(b)).toBe(true);
    expect(a.isLessThan(c)).toBe(true);
    expect(c.isGreaterThan(a)).toBe(true);
  });
});
