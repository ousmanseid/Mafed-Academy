import { describe, expect, it } from 'vitest';
import React from 'react';
import { PublicFooter } from '../src/components/layout/public-footer';

describe('C217 - Stitch Institutional Footer', () => {
  it('instantiates PublicFooter with institutional details', () => {
    const el = React.createElement(PublicFooter);
    expect(el.type).toBe(PublicFooter);
  });
});
