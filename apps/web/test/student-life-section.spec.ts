import { describe, expect, it } from 'vitest';
import React from 'react';
import {
  StudentLifeSection,
  StudentLifeGallery,
  GALLERY_ITEMS,
} from '../src/components/landing/student-life-section';

describe('Student Life Single-Image Automatic Slider & Showcase', () => {
  it('instantiates StudentLifeSection without errors', () => {
    const el = React.createElement(StudentLifeSection);
    expect(el.type).toBe(StudentLifeSection);
  });

  it('renders StudentLifeSection element properly', () => {
    const component = StudentLifeSection({});
    expect(component).toBeDefined();
    expect(React.isValidElement(component)).toBe(true);
  });

  it('instantiates StudentLifeGallery properly', () => {
    const el = React.createElement(StudentLifeGallery);
    expect(el.type).toBe(StudentLifeGallery);
    expect(React.isValidElement(el)).toBe(true);
  });

  it('contains exactly 6 carefully selected school gallery items with all metadata', () => {
    expect(GALLERY_ITEMS.length).toBe(6);
    GALLERY_ITEMS.forEach((item) => {
      expect(item.imageUrl).toBeTruthy();
      expect(item.title).toBeTruthy();
      expect(item.description).toBeTruthy();
      expect(item.category).toBeTruthy();
    });
  });

  it('features Step 01, Step 02, and Step 03 as initial showcase highlights', () => {
    expect(GALLERY_ITEMS[0]?.step).toBe('Step 01');
    expect(GALLERY_ITEMS[1]?.step).toBe('Step 02');
    expect(GALLERY_ITEMS[2]?.step).toBe('Step 03');
  });
});
