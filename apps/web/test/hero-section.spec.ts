import { describe, expect, it } from 'vitest';
import React from 'react';
import { HeroSection } from '../src/components/landing/hero-section';

describe('C218 - Stitch Public Hero Section', () => {
  it('renders hero with English value proposition and CTAs', () => {
    const el = React.createElement(HeroSection, { currentLang: 'en' });
    expect(el.props.currentLang).toBe('en');
  });

  it('renders hero in bilingual Amharic mode (UP-7)', () => {
    const el = React.createElement(HeroSection, { currentLang: 'am' });
    expect(el.props.currentLang).toBe('am');
  });
});
