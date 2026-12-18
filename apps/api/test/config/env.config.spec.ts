import { describe, expect, it } from 'vitest';
import { validateEnv } from '../../src/config/env.config.js';

describe('Environment Configuration Validation (SC-30, CON-D)', () => {
  const validBaseEnv = {
    DATABASE_URL: 'postgresql://smis_app:secret@localhost:5432/mafed_smis?schema=public',
    SESSION_SECRET: 'development_session_secret_min_32_chars_long_entropy',
  };

  it('validates a correct minimal environment with defaults', () => {
    const config = validateEnv(validBaseEnv);
    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(4000);
    expect(config.TZ).toBe('Africa/Addis_Ababa');
    expect(config.DATABASE_URL).toBe(validBaseEnv.DATABASE_URL);
    expect(config.SESSION_SECRET).toBe(validBaseEnv.SESSION_SECRET);
  });

  it('fails if DATABASE_URL is missing', () => {
    const invalidEnv = { ...validBaseEnv, DATABASE_URL: '' };
    expect(() => validateEnv(invalidEnv)).toThrow('DATABASE_URL is required');
  });

  it('fails if SESSION_SECRET is shorter than 32 characters (SC-11)', () => {
    const invalidEnv = { ...validBaseEnv, SESSION_SECRET: 'short_secret' };
    expect(() => validateEnv(invalidEnv)).toThrow('SESSION_SECRET must be at least 32 characters');
  });

  it('fails if API_BASE_URL is not a valid URL', () => {
    const invalidEnv = { ...validBaseEnv, API_BASE_URL: 'invalid-url' };
    expect(() => validateEnv(invalidEnv)).toThrow('Environment validation failed');
  });

  it('fails if NODE_ENV is not one of development, test, or production', () => {
    const invalidEnv = { ...validBaseEnv, NODE_ENV: 'staging' };
    expect(() => validateEnv(invalidEnv)).toThrow('Environment validation failed');
  });
  it('accepts the short Keleme provider names and an empty Ollama endpoint', () => {
    expect(validateEnv({ ...validBaseEnv, KELEME_AI_PROVIDER: 'gemini', KELEME_LOCAL_ENDPOINT: '' }).KELEME_AI_PROVIDER).toBe('google_gemini');
    expect(validateEnv({ ...validBaseEnv, KELEME_AI_PROVIDER: ' OpenAI ' }).KELEME_AI_PROVIDER).toBe('openai_compatible');
    expect(validateEnv({ ...validBaseEnv, KELEME_AI_PROVIDER: 'google_gemini' }).KELEME_AI_PROVIDER).toBe('google_gemini');
    expect(() => validateEnv({ ...validBaseEnv, KELEME_AI_PROVIDER: 'mock' })).toThrow('Environment validation failed');
  });
});
