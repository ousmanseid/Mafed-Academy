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

  it('contains exactly 5 carefully selected school gallery items with all metadata', () => {
    expect(GALLERY_ITEMS.length).toBe(5);
    GALLERY_ITEMS.forEach((item) => {
      expect(item.imageUrl).toBeTruthy();
      expect(item.title).toBeTruthy();
      expect(item.description).toBeTruthy();
      expect(item.category).toBeTruthy();
    });
  });

  it('features clean showcase headlines without legacy step labels', () => {
    expect(GALLERY_ITEMS[0]?.title).toContain('Youth Leadership');
    expect(GALLERY_ITEMS[1]?.title).toContain('Student Camaraderie');
    expect(GALLERY_ITEMS[2]?.title).toContain('Championship Trophies');
    expect('step' in GALLERY_ITEMS[0]!).toBe(false);
  });
});
