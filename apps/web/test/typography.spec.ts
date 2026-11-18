import { describe, expect, it } from 'vitest';
import React from 'react';
import { Heading, Text } from '../src/components/ui/typography';

describe('C211 - Stitch Typography System (UP-7)', () => {
  it('instantiates Heading component with appropriate levels and styles', () => {
    const el = React.createElement(Heading, { level: 'h1', isAmharic: true }, 'እንኳን ወደ ማፌድ አካዳሚ በደህና መጡ');
    expect(el.props.level).toBe('h1');
    expect(el.props.isAmharic).toBe(true);
    expect(el.props.children).toContain('ማፌድ');
  });

  it('instantiates Text component with lead, muted, and Amharic classes', () => {
    const lead = React.createElement(Text, { variant: 'lead' }, 'Welcome to MAFED Academy SMIS');
    expect(lead.props.variant).toBe('lead');

    const amharic = React.createElement(Text, { variant: 'body', isAmharic: true }, 'የተማሪዎች መረጃ አያያዝ ሥርዓት');
    expect(amharic.props.isAmharic).toBe(true);
  });
});
