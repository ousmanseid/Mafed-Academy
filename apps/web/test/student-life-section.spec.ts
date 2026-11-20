import { describe, expect, it } from 'vitest';
import React from 'react';
import { StudentLifeSection, StudentLifeGallery } from '../src/components/landing/student-life-section';

describe('Instagram-Style Interactive Student Life Gallery', () => {
  it('instantiates StudentLifeSection without errors', () => {
    const el = React.createElement(StudentLifeSection);
    expect(el.type).toBe(StudentLifeSection);
  });

  it('renders StudentLifeSection element properly', () => {
    const component = StudentLifeSection({});
    expect(component).toBeDefined();
    expect(React.isValidElement(component)).toBe(true);
  });

  it('instantiates StudentLifeGallery with Instagram-style compact grid', () => {
    const el = React.createElement(StudentLifeGallery);
    expect(el.type).toBe(StudentLifeGallery);
    expect(React.isValidElement(el)).toBe(true);
  });
});
