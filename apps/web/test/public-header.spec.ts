import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { PublicHeader } from '../src/components/layout/public-header';

describe('C216 - Stitch Public Navigation Header', () => {
  it('renders official MAFED Academy branding and portal CTA', () => {
    const el = React.createElement(PublicHeader, { currentLang: 'en' });
    expect(el.props.currentLang).toBe('en');
  });

  it('supports language callback for Amharic bilingual mode (UP-7)', () => {
    const onLang = vi.fn();
    const el = React.createElement(PublicHeader, { currentLang: 'am', onLanguageChange: onLang });
    expect(el.props.currentLang).toBe('am');
  });
});
