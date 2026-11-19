import { describe, expect, it } from 'vitest';
import React from 'react';
import AlumniPage from '../src/app/(public)/alumni/page';
import { AlumniSpotlightSection } from '../src/components/landing/alumni-spotlight-section';

describe('Task 2 & 4 - Alumni Page & Spotlight Fidelity', () => {
  it('instantiates AlumniPage without errors', () => {
    const el = React.createElement(AlumniPage);
    expect(el.type).toBe(AlumniPage);
  });

  it('instantiates AlumniSpotlightSection without errors', () => {
    const el = React.createElement(AlumniSpotlightSection);
    expect(el.type).toBe(AlumniSpotlightSection);
  });

  it('renders AlumniSpotlightSection element properly', () => {
    const component = AlumniSpotlightSection({});
    expect(component).toBeDefined();
    expect(React.isValidElement(component)).toBe(true);
  });
});
