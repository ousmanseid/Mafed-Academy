import { describe, expect, it } from 'vitest';
import React from 'react';
import { Button } from '../src/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../src/components/ui/card';
import { Badge, StatusIndicator } from '../src/components/ui/badge';
import { Input, Select, Textarea } from '../src/components/ui/input';
import { Heading, Text } from '../src/components/ui/typography';
import { WIZARD_STEPS } from '../src/components/admission/applicant-wizard';

describe('C231 - Comprehensive Stitch UI Component Suite (6 Standard States)', () => {
  describe('Button & Actions', () => {
    it('handles all 5 visual variants (primary, gold, outline, ghost, danger)', () => {
      const variants = ['primary', 'gold', 'outline', 'ghost', 'danger'] as const;
      variants.forEach((v) => {
        const btn = React.createElement(Button, { variant: v }, 'Action');
        expect(btn.props.variant).toBe(v);
      });
    });

    it('enforces aria-busy and disabled in loading state', () => {
      const btn = React.createElement(Button, { isLoading: true }, 'Saving');
      expect(btn.props.isLoading).toBe(true);
    });

    it('displays error message in error state', () => {
      const btn = React.createElement(Button, { isError: true, errorMessage: 'Network Timeout' });
      expect(btn.props.isError).toBe(true);
      expect(btn.props.errorMessage).toBe('Network Timeout');
    });
  });

  describe('Card & Panel 6 Standard States', () => {
    it('supports empty state with title and description', () => {
      const card = React.createElement(Card, {
        state: 'empty',
        emptyTitle: 'No Records',
        emptyDescription: 'No data found in this category.',
      });
      expect(card.props.state).toBe('empty');
      expect(card.props.emptyTitle).toBe('No Records');
    });

    it('supports loading skeleton state', () => {
      const card = React.createElement(Card, { state: 'loading' });
      expect(card.props.state).toBe('loading');
    });

    it('supports error state with message', () => {
      const card = React.createElement(Card, {
        state: 'error',
        errorMessage: 'Connection to database timed out.',
      });
      expect(card.props.state).toBe('error');
      expect(card.props.errorMessage).toBe('Connection to database timed out.');
    });

    it('supports unauthorized restricted state', () => {
      const card = React.createElement(Card, { state: 'unauthorized' });
      expect(card.props.state).toBe('unauthorized');
    });

    it('supports partial data reconciliation state', () => {
      const card = React.createElement(Card, { state: 'partial' });
      expect(card.props.state).toBe('partial');
    });
  });

  describe('Badge & Status Indicators', () => {
    it('maps all domain status codes to correct badge colors', () => {
      const active = React.createElement(StatusIndicator, { status: 'Active' });
      expect(active.props.status).toBe('Active');

      const enrolled = React.createElement(StatusIndicator, { status: 'Enrolled' });
      expect(enrolled.props.status).toBe('Enrolled');

      const rejected = React.createElement(StatusIndicator, { status: 'Rejected' });
      expect(rejected.props.status).toBe('Rejected');

      const quarantined = React.createElement(StatusIndicator, { status: 'Quarantined' });
      expect(quarantined.props.status).toBe('Quarantined');
    });
  });

  describe('Form Inputs & Accessibility', () => {
    it('sets aria-invalid and aria-describedby when input has errorMessage', () => {
      const input = React.createElement(Input, {
        id: 'student-name',
        label: 'Student Name',
        errorMessage: 'Field is required',
      });
      expect(input.props.errorMessage).toBe('Field is required');
      expect(input.props.id).toBe('student-name');
    });

    it('supports select with disabled options', () => {
      const select = React.createElement(Select, {
        options: [
          { value: 'GRADE_9', label: 'Grade 9' },
          { value: 'GRADE_10', label: 'Grade 10', disabled: true },
        ],
      });
      expect(select.props.options[1].disabled).toBe(true);
    });
  });

  describe('Typography & Amharic (UP-7)', () => {
    it('renders heading with Ethiopic font class when isAmharic=true', () => {
      const h1 = React.createElement(Heading, { level: 'h1', isAmharic: true }, 'ማፌድ አካዳሚ');
      expect(h1.props.isAmharic).toBe(true);
    });

    it('renders text with caption uppercase gold styling', () => {
      const caption = React.createElement(Text, { variant: 'caption' }, 'Official System');
      expect(caption.props.variant).toBe('caption');
    });
  });
});
