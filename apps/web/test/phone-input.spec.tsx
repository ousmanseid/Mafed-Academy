import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { isValidEthiopianPhone } from '@mafed/shared';
import { PhoneInput, phoneInputDigits, phoneValueFromDigits } from '../src/components/ui/phone-input';

describe('phone-input helpers', () => {
  it('shows the 9 national digits for stored and typed values', () => {
    expect(phoneInputDigits('+251911234567')).toBe('911234567');
    expect(phoneInputDigits('0911234567')).toBe('911234567');
    expect(phoneInputDigits('251711234567')).toBe('711234567');
    expect(phoneInputDigits('+251 91')).toBe('91');
    expect(phoneInputDigits('09')).toBe('9');
    expect(phoneInputDigits('9112345678999')).toBe('911234567');
    expect(phoneInputDigits('')).toBe('');
    expect(phoneInputDigits(null)).toBe('');
  });

  it('emits the international form, or empty when nothing is typed', () => {
    expect(phoneValueFromDigits('911234567')).toBe('+251911234567');
    expect(isValidEthiopianPhone(phoneValueFromDigits('911234567'))).toBe(true);
    expect(phoneValueFromDigits('9112')).toBe('+2519112');
    expect(isValidEthiopianPhone(phoneValueFromDigits('9112'))).toBe(false);
    expect(phoneValueFromDigits('')).toBe('');
  });
});

describe('PhoneInput', () => {
  it('renders the Ethiopian flag, the +251 prefix and the national digits of the value', () => {
    const html = renderToStaticMarkup(<PhoneInput label="Phone" value="+251911234567" onChange={() => {}} required />);
    expect(html).toContain('🇪🇹');
    expect(html).toContain('+251');
    expect(html).toContain('value="911234567"');
    expect(html).toContain('type="tel"');
  });

  it('shows an error message passed by the form', () => {
    const html = renderToStaticMarkup(
      <PhoneInput label="Phone" value="+2519112" onChange={() => {}} errorMessage="Phone is invalid" />,
    );
    expect(html).toContain('Phone is invalid');
    expect(html).toContain('aria-invalid="true"');
  });
});
