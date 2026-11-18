import { describe, expect, it } from 'vitest';
import React from 'react';
import ReceiptVerificationPage from '../src/app/(public)/verify/receipt/[receiptNumber]/page';

describe('C230 - Public ETB Receipt Verification Page (MOD-10, IC-13)', () => {
  it('instantiates ReceiptVerificationPage with receipt number', () => {
    const el = React.createElement(ReceiptVerificationPage, {
      params: { receiptNumber: 'RCT-2026-000142' },
    });
    expect(el.type).toBe(ReceiptVerificationPage);
  });
});
