import { describe, expect, it } from 'vitest';
import { MfaService } from '../../src/auth/mfa.service.js';

describe('MfaService TOTP (INT-13, SR-03, TC-078)', () => {
  const service = new MfaService();
  const issuer = 'MAFED Academy';
  const email = 'superadmin@mafed.edu.et';

  it('generates Base32 secret and standard otpauth URL', () => {
    const { secret, otpauthUrl } = service.generateSecret(issuer, email);
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(otpauthUrl).toContain('otpauth://totp/MAFED%20Academy:superadmin%40mafed.edu.et');
    expect(otpauthUrl).toContain(`secret=${secret}`);
  });

  it('generates and verifies valid 6-digit TOTP code', () => {
    const { secret } = service.generateSecret(issuer, email);
    const token = service.generateTotp(secret);

    expect(token).toMatch(/^\d{6}$/);
    const isValid = service.verifyTotp(token, secret);
    expect(isValid).toBe(true);
  });

  it('accepts codes within 30s drift window (windowSteps = 1)', () => {
    const { secret } = service.generateSecret(issuer, email);
    const previousStepToken = service.generateTotp(secret, Date.now() - 30 * 1000);

    const isValid = service.verifyTotp(previousStepToken, secret, 1);
    expect(isValid).toBe(true);
  });

  it('rejects codes outside drift window (> 60s ago)', () => {
    const { secret } = service.generateSecret(issuer, email);
    const staleToken = service.generateTotp(secret, Date.now() - 90 * 1000);

    const isValid = service.verifyTotp(staleToken, secret, 1);
    expect(isValid).toBe(false);
  });

  it('rejects invalid, short, or malformed tokens', () => {
    const { secret } = service.generateSecret(issuer, email);
    expect(service.verifyTotp('12345', secret)).toBe(false);
    expect(service.verifyTotp('abcdef', secret)).toBe(false);
    expect(service.verifyTotp('000000', secret)).toBe(false);
  });

  it('generates high-entropy backup recovery codes with SHA-256 hashes', () => {
    const { rawCodes, hashedCodes } = service.generateRecoveryCodes(8);
    expect(rawCodes.length).toBe(8);
    expect(hashedCodes.length).toBe(8);
    expect(rawCodes[0]).toMatch(/^[0-9A-F]{8}-[0-9A-F]{8}$/);
  });
});
