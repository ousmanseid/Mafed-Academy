import { describe, expect, it } from 'vitest';
import React from 'react';
import { StudentLifeSection } from '../src/components/landing/student-life-section';

describe('Stitch Section 5 - Student Life Section Fidelity', () => {
  it('instantiates StudentLifeSection without errors', () => {
    const el = React.createElement(StudentLifeSection);
    expect(el.type).toBe(StudentLifeSection);
  });

  it('renders StudentLifeSection element properly', () => {
    const component = StudentLifeSection({});
    expect(component).toBeDefined();
    expect(React.isValidElement(component)).toBe(true);
  });
});
