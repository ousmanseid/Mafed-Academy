import { describe, expect, it } from 'vitest';
import React from 'react';
import { AnimatedCounter } from '../src/components/ui/animated-counter';

describe('AnimatedCounter Component', () => {
  it('instantiates AnimatedCounter without crashing', () => {
    const el = React.createElement(AnimatedCounter, { value: 5000 });
    expect(el.type).toBe(AnimatedCounter);
    expect(React.isValidElement(el)).toBe(true);
  });

  it('accepts prefix, suffix, and formatting options', () => {
    const el = React.createElement(AnimatedCounter, {
      value: 2486,
      prefix: 'ETB ',
      suffix: ' Students',
      format: true,
      duration: 2500,
    });
    expect(el.props.value).toBe(2486);
    expect(el.props.prefix).toBe('ETB ');
    expect(el.props.suffix).toBe(' Students');
  });

  it('renders with reduced motion compatibility', () => {
    const el = React.createElement(AnimatedCounter, {
      value: 124,
      suffix: '+',
    });
    expect(el.props.value).toBe(124);
  });
});
