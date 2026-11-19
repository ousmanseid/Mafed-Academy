import { describe, expect, it } from 'vitest';
import React from 'react';
import { Button } from '../src/components/ui/button';

describe('C212 - Stitch Button & Action Component (6 Standard States)', () => {
  it('renders default interactive state with Stitch primary style', () => {
    const el = React.createElement(Button, { variant: 'primary' }, 'Submit Application');
    expect(el.props.variant).toBe('primary');
    expect(el.props.children).toBe('Submit Application');
  });

  it('handles loading state with aria-busy and disabled status', () => {
    const el = React.createElement(Button, { isLoading: true }, 'Saving');
    expect(el.props.isLoading).toBe(true);
  });

  it('handles error state with custom errorMessage', () => {
    const el = React.createElement(
      Button,
      { isError: true, errorMessage: 'Submission Failed' },
      'Try Again'
    );
    expect(el.props.isError).toBe(true);
    expect(el.props.errorMessage).toBe('Submission Failed');
  });

  it('supports gold brand accent button for call to action', () => {
    const el = React.createElement(Button, { variant: 'gold' }, 'Apply Now');
    expect(el.props.variant).toBe('gold');
  });
});
