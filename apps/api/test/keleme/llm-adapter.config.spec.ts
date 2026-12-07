import { describe, expect, it } from 'vitest';
import { LlmAdapterService } from '../../src/keleme/llm-adapter.service.js';

/**
 * Regression: env validation (env.config.ts) yields typed values (KELEME_AI_ENABLED is a boolean).
 * Calling `.trim()` on it threw "trim is not a function" → GET /keleme/config and POST /keleme/query 500.
 */
describe('LlmAdapterService effective config with validated (typed) env values', () => {
  function adapterWith(values: Record<string, unknown>) {
    const config = { get: (key: string) => values[key] } as any;
    return new LlmAdapterService(config);
  }

  it('accepts boolean KELEME_AI_ENABLED=true from the validated ConfigService', async () => {
    const adapter = adapterWith({
      KELEME_AI_ENABLED: true,
      KELEME_AI_PROVIDER: 'local_ollama',
      KELEME_AI_MODEL: 'llama3.2',
      KELEME_LOCAL_ENDPOINT: 'http://localhost:11434',
      KELEME_AI_API_KEY: '',
    });
    const cfg = await adapter.getEffectiveConfig();
    expect(cfg.enabled).toBe(true);
    expect(cfg.provider).toBe('local_ollama');
    expect(cfg.configured).toBe(true);
  });

  it('honours boolean KELEME_AI_ENABLED=false and reports DISABLED without throwing', async () => {
    const adapter = adapterWith({ KELEME_AI_ENABLED: false, KELEME_AI_PROVIDER: 'local_ollama' });
    const cfg = await adapter.getEffectiveConfig();
    expect(cfg.enabled).toBe(false);
    const health = await adapter.probeProviderHealth(100);
    expect(health.status).toBe('DISABLED');
  });

  it('tolerates numeric values (e.g. coerced ports) in string settings', async () => {
    const adapter = adapterWith({ KELEME_AI_ENABLED: true, KELEME_AI_PROVIDER: 'openai_compatible', KELEME_AI_MODEL: 4 });
    const cfg = await adapter.getEffectiveConfig();
    expect(cfg.model).toBe('4');
  });
});
