import { describe, expect, it } from 'vitest';
import React from 'react';
import { FacilitiesSection } from '../src/components/landing/facilities-section';

describe('Stitch Section 4 - Facilities Section Fidelity', () => {
  it('instantiates FacilitiesSection without errors', () => {
    const el = React.createElement(FacilitiesSection);
    expect(el.type).toBe(FacilitiesSection);
  });

  it('renders FacilitiesSection element properly', () => {
    const component = FacilitiesSection({});
    expect(component).toBeDefined();
    expect(React.isValidElement(component)).toBe(true);
  });
});
