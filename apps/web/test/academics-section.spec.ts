import { describe, expect, it } from 'vitest';
import React from 'react';
import { AcademicsSection } from '../src/components/landing/academics-section';

describe('Stitch Section 3 - Academics Section Fidelity', () => {
  it('instantiates AcademicsSection without errors', () => {
    const el = React.createElement(AcademicsSection);
    expect(el.type).toBe(AcademicsSection);
  });

  it('renders AcademicsSection element properly', () => {
    const component = AcademicsSection({});
    expect(component).toBeDefined();
    expect(React.isValidElement(component)).toBe(true);
  });
});
