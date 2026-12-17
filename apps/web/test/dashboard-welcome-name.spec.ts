import { describe, expect, it } from 'vitest';
import { getUserFirstName, getWelcomeMessage } from '../src/components/layout/authenticated-user-context';

describe('dashboard welcome name', () => {
  it('uses the first given name from the verified profile', () => {
    expect(getWelcomeMessage({ name: 'Ousman Seid', username: 'ousman.seid' })).toBe('Welcome back, Ousman!');
    expect(getWelcomeMessage({ name: 'Hana Tesfaye Bekele', firstName: 'Hana', username: 'hana' })).toBe('Welcome back, Hana!');
  });

  it('never shows an actor code, username or e-mail as the name', () => {
    expect(getUserFirstName({ name: 'ACT-04', username: 'registrar' })).toBe('');
    expect(getUserFirstName({ name: 'e2e.registrar', username: 'e2e.registrar' })).toBe('');
    expect(getUserFirstName({ name: 'registrar', username: 'registrar' })).toBe('');
    expect(getUserFirstName({ name: 'someone@example.org', username: 'x' })).toBe('');
    expect(getUserFirstName({ name: 'Abebe', firstName: 'ACT-02', username: 'abebe1' })).toBe('Abebe');
    expect(getWelcomeMessage({ name: 'ACT-01', username: 'superadmin' })).toBe('Welcome back!');
  });

  it('changes with the signed-in account', () => {
    expect(getWelcomeMessage({ name: 'Selam Girma', username: 's' })).toBe('Welcome back, Selam!');
    expect(getWelcomeMessage({ name: 'Dawit Alemu', username: 'd' })).toBe('Welcome back, Dawit!');
    expect(getWelcomeMessage(null)).toBe('Welcome back!');
  });
});
