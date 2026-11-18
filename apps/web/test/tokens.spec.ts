import { describe, expect, it } from 'vitest';
import { cn } from '../src/lib/utils';
import tailwindConfig from '../tailwind.config';

describe('C210 - Stitch Design System Tokens', () => {
  it('defines core Stitch brand tokens in Tailwind configuration', () => {
    const colors = tailwindConfig.theme?.extend?.colors as any;
    expect(colors).toBeDefined();
    expect(colors.stitch.primary.DEFAULT).toBe('#0C3B2E');
    expect(colors.stitch.primary[800]).toBe('#0C3B2E');
    expect(colors.stitch.gold.DEFAULT).toBe('#D99B26');
    expect(colors.stitch.surface.DEFAULT).toBe('#FDFBF7');
    expect(colors.stitch.border.DEFAULT).toBe('#E2E8F0');
    expect(colors.stitch.slate.DEFAULT).toBe('#1E293B');
  });

  it('merges class names cleanly with cn utility', () => {
    const result = cn('text-stitch-primary', false && 'hidden', 'bg-stitch-surface');
    expect(result).toBe('text-stitch-primary bg-stitch-surface');
  });
});
