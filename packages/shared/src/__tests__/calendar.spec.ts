import { describe, expect, it } from 'vitest';
import { EthiopianCalendar } from '../utils/calendar.js';

describe('EthiopianCalendar Converter (D-49, TC-093)', () => {
  it('correctly converts Ethiopian New Year (Enkutatash) September 11, 2024 to Meskerem 1, 2017', () => {
    // 2024-09-11 is Meskerem 1, 2017 E.C.
    const date = new Date(Date.UTC(2024, 8, 11)); // Month is 0-indexed in JS (8 = September)
    const eth = EthiopianCalendar.fromGregorianDate(date);
    expect(eth.year).toBe(2017);
    expect(eth.month).toBe(1);
    expect(eth.day).toBe(1);
    expect(eth.monthNameEn).toBe('Meskerem');
    expect(eth.monthNameAm).toBe('መስከረም');
  });

  it('correctly formats dual date string', () => {
    const date = new Date(Date.UTC(2024, 8, 11));
    const dual = EthiopianCalendar.formatDual(date);
    expect(dual).toBe('2024-09-11 (Meskerem 1, 2017)');
  });

  it('correctly converts Ethiopic date back to Gregorian', () => {
    const gDate = EthiopianCalendar.toGregorianDate(2017, 1, 1);
    expect(gDate.getUTCFullYear()).toBe(2024);
    expect(gDate.getUTCMonth()).toBe(8); // September
    expect(gDate.getUTCDate()).toBe(11);
  });

  it('handles Pagume (13th month)', () => {
    // September 6, 2024 is Pagume 1, 2016
    const date = new Date(Date.UTC(2024, 8, 6));
    const eth = EthiopianCalendar.fromGregorianDate(date);
    expect(eth.year).toBe(2016);
    expect(eth.month).toBe(13);
    expect(eth.day).toBe(1);
    expect(eth.monthNameEn).toBe('Pagume');
  });
});
