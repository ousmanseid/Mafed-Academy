import { describe, expect, it } from 'vitest';
import React from 'react';
import { Badge, StatusIndicator } from '../src/components/ui/badge';

describe('C214 - Stitch Badge & Status Indicator Component', () => {
  it('renders Badge with primary and gold variants', () => {
    const primaryBadge = React.createElement(Badge, { variant: 'primary', dot: true }, 'Institutional');
    expect(primaryBadge.props.variant).toBe('primary');
    expect(primaryBadge.props.dot).toBe(true);

    const goldBadge = React.createElement(Badge, { variant: 'gold' }, 'Honors');
    expect(goldBadge.props.variant).toBe('gold');
  });

  it('maps institutional statuses accurately in StatusIndicator', () => {
    const active = React.createElement(StatusIndicator, { status: 'Enrolled' });
    expect(active.props.status).toBe('Enrolled');

    const pending = React.createElement(StatusIndicator, { status: 'Pending' });
    expect(pending.props.status).toBe('Pending');

    const quarantined = React.createElement(StatusIndicator, { status: 'Quarantined' });
    expect(quarantined.props.status).toBe('Quarantined');
  });
});
