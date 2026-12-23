import { describe, expect, it } from 'vitest';
import { geminiRetryDelayMs } from '../../src/keleme/keleme-agent.service.js';

describe('geminiRetryDelayMs', () => {
  it('waits as long as Gemini asks in RetryInfo, capped at 10 s', () => {
    const body = JSON.stringify({ error: { code: 429, details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '7s' }] } }, null, 2);
    expect(geminiRetryDelayMs(429, body)).toBe(7000);
    expect(geminiRetryDelayMs(429, '{"retryDelay": "41.5s"}')).toBe(10_000);
  });
  it('falls back to 2 s for a rate limit and 400 ms for a server error', () => {
    expect(geminiRetryDelayMs(429, '{"error":{"code":429}}')).toBe(2000);
    expect(geminiRetryDelayMs(503, '')).toBe(400);
  });
});
