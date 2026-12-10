import { describe, it, expect } from 'vitest';
import {
  ActorCode,
  ACTOR_DISPLAY_NAMES,
  getActorDisplayName,
  replaceActorCodesInText,
} from '../enums/actors.enum.js';

describe('actor display names', () => {
  it('maps every actor code to a readable role name without exposing the code', () => {
    for (const code of Object.values(ActorCode)) {
      const name = ACTOR_DISPLAY_NAMES[code];
      expect(name).toBeTruthy();
      expect(name).not.toMatch(/ACT/i);
    }
  });

  it('resolves the common role names', () => {
    expect(getActorDisplayName(ActorCode.ACT_01)).toBe('Super Admin');
    expect(getActorDisplayName('ACT-04')).toBe('Registrar');
    expect(getActorDisplayName('ACT_06')).toBe('Human Resource Officer');
    expect(getActorDisplayName('act-07')).toBe('Finance Officer');
    expect(getActorDisplayName(ActorCode.ACT_08)).toBe('Teacher');
    expect(getActorDisplayName(ActorCode.ACT_12)).toBe('Parent / Guardian');
  });

  it('falls back for missing or unknown codes and keeps non-code labels', () => {
    expect(getActorDisplayName(undefined)).toBe('User');
    expect(getActorDisplayName('', 'Staff')).toBe('Staff');
    expect(getActorDisplayName('ACT-99', 'Staff')).toBe('Staff');
    expect(getActorDisplayName('SYSTEM')).toBe('SYSTEM');
  });

  it('replaces actor codes inside free text', () => {
    expect(replaceActorCodesInText('Approved by School Director (ACT-03) for ACT-08.')).toBe(
      'Approved by School Director (Director) for Teacher.',
    );
  });
});
