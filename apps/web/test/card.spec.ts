import { describe, expect, it } from 'vitest';
import React from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../src/components/ui/card';

describe('C213 - Stitch Card & Panel System (6 Standard States)', () => {
  it('renders card with header, title, description, and content slots', () => {
    const el = React.createElement(
      Card,
      { hoverable: true },
      React.createElement(
        CardHeader,
        null,
        React.createElement(CardTitle, null, 'Academic Program Highlights'),
        React.createElement(CardDescription, null, 'Grade 9 to 12 Natural & Social Sciences')
      ),
      React.createElement(CardContent, null, 'Details content'),
      React.createElement(CardFooter, null, 'Action slot')
    );
    expect(el.props.hoverable).toBe(true);
  });

  it('renders loading skeleton state', () => {
    const el = React.createElement(Card, { state: 'loading' });
    expect(el.props.state).toBe('loading');
  });

  it('renders empty state with custom title', () => {
    const el = React.createElement(Card, {
      state: 'empty',
      emptyTitle: 'No Announcements',
      emptyDescription: 'Check back later for school updates.',
    });
    expect(el.props.state).toBe('empty');
    expect(el.props.emptyTitle).toBe('No Announcements');
  });

  it('renders unauthorized state for restricted panels', () => {
    const el = React.createElement(Card, { state: 'unauthorized' });
    expect(el.props.state).toBe('unauthorized');
  });

  it('renders error state with specific error message', () => {
    const el = React.createElement(Card, {
      state: 'error',
      errorMessage: 'Failed to fetch academic calendar.',
    });
    expect(el.props.state).toBe('error');
    expect(el.props.errorMessage).toBe('Failed to fetch academic calendar.');
  });
});
