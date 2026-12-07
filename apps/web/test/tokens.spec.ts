import { describe, expect, it } from 'vitest';
import { cn } from '../src/lib/utils';
import tailwindConfig from '../tailwind.config';

describe('C210 - Stitch Design System Tokens', () => {
  it('defines core Mafed crest brand tokens in Tailwind configuration', () => {
    const colors = tailwindConfig.theme?.extend?.colors as any;
    expect(colors).toBeDefined();
    expect(colors.stitch.primary.DEFAULT).toBe('#0B1843');
    expect(colors.stitch.primary[800]).toBe('#0B1843');
    expect(colors.stitch.crimson.DEFAULT).toBe('#540518');
    expect(colors.stitch.gold.DEFAULT).toBe('#B07D4F');
    expect(colors.stitch.surface.DEFAULT).toBe('#FAF9F6');
    expect(colors.stitch.border.DEFAULT).toBe('#E2E8F0');
    expect(colors.stitch.slate.DEFAULT).toBe('#1E293B');
  });

  it('merges class names cleanly with cn utility', () => {
    const result = cn('text-stitch-primary', false && 'hidden', 'bg-stitch-surface');
    expect(result).toBe('text-stitch-primary bg-stitch-surface');
  });
});
