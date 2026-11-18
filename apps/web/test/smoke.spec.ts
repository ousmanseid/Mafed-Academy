import { describe, expect, it } from 'vitest';
import { ModuleCode, ActorCode } from '@mafed/shared';

describe('@mafed/web Smoke & Boundary Test', () => {
  it('imports shared domain enums correctly', () => {
    expect(ModuleCode.MOD_01).toBe('MOD-01');
    expect(ActorCode.ACT_01).toBe('ACT-01');
  });
});
