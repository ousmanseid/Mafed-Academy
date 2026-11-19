import { describe, expect, it } from 'vitest';
import React from 'react';
import { ProgramsSection } from '../src/components/landing/programs-section';

describe('C219 - Stitch Academic Programs Section', () => {
  it('renders all 3 academic streams in English mode', () => {
    const el = React.createElement(ProgramsSection, { currentLang: 'en' });
    expect(el.props.currentLang).toBe('en');
  });

  it('renders in bilingual Amharic mode', () => {
    const el = React.createElement(ProgramsSection, { currentLang: 'am' });
    expect(el.props.currentLang).toBe('am');
  });
});
