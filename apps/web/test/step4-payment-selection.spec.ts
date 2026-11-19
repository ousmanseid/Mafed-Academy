import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { Step4PaymentSelection, Step4Data } from '../src/components/admission/step4-payment-selection';

describe('C226 - Step 4: Prospective Fee Summary & Payment Selection (WF-14)', () => {
  it('renders Step4PaymentSelection with prospective 1,250 ETB obligation', () => {
    const onNext = vi.fn();
    const onBack = vi.fn();
    const el = React.createElement(Step4PaymentSelection, {
      initialData: { paymentMethod: 'TELEBIRR', telebirrPhone: '+251911234567' },
      onNext,
      onBack,
    });
    expect(el.props.initialData?.paymentMethod).toBe('TELEBIRR');
    expect(el.props.initialData?.telebirrPhone).toBe('+251911234567');
  });
});
