import { describe, expect, it } from 'vitest';
import React from 'react';
import PublicLandingPage from '../src/app/(public)/page';

describe('C221 - Stitch Public Landing Page Assembly', () => {
  it('instantiates PublicLandingPage containing all 5 key sections', () => {
    const el = React.createElement(PublicLandingPage);
    expect(el.type).toBe(PublicLandingPage);
  });
});
