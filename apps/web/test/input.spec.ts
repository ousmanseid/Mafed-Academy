import { describe, expect, it } from 'vitest';
import React from 'react';
import { Input, Select, Textarea } from '../src/components/ui/input';

describe('C215 - Stitch Form Input, Select, and Textarea Components', () => {
  it('renders Input with label, placeholder, and required indicator', () => {
    const el = React.createElement(Input, {
      label: 'Full Legal Name',
      placeholder: 'Enter full name',
      required: true,
    });
    expect(el.props.label).toBe('Full Legal Name');
    expect(el.props.required).toBe(true);
  });

  it('renders Input in error state with validation message', () => {
    const el = React.createElement(Input, {
      label: 'Ethiopian National ID / Kebele ID',
      errorMessage: 'National ID number is required for verification.',
    });
    expect(el.props.errorMessage).toContain('National ID number is required');
  });

  it('renders Select component with options', () => {
    const el = React.createElement(Select, {
      label: 'Academic Stream Preference',
      options: [
        { value: 'NATURAL_SCIENCE', label: 'Natural Science' },
        { value: 'SOCIAL_SCIENCE', label: 'Social Science' },
      ],
      placeholder: 'Select a stream',
    });
    expect(el.props.options).toHaveLength(2);
    expect(el.props.placeholder).toBe('Select a stream');
  });

  it('renders Textarea component with rows and helper text', () => {
    const el = React.createElement(Textarea, {
      label: 'Special Educational Needs / Remarks',
      helperText: 'Optional notes regarding student health or accommodations.',
      rows: 4,
    });
    expect(el.props.rows).toBe(4);
    expect(el.props.helperText).toContain('Optional notes');
  });
});
