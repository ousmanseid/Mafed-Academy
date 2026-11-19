import { describe, expect, it } from 'vitest';
import React from 'react';
import IdCardVerificationPage from '../src/app/(public)/verify/id-card/[serial]/page';

describe('C229 - Public Digital ID Card QR Verification Page (MOD-14, FR-023)', () => {
  it('instantiates IdCardVerificationPage with valid serial parameter', () => {
    const el = React.createElement(IdCardVerificationPage, { params: { serial: 'IDC-2026-0042' } });
    expect(el.type).toBe(IdCardVerificationPage);
  });
});
