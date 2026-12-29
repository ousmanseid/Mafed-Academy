import { describe, expect, it } from 'vitest';
import { PROMOTION_THRESHOLD } from '../../src/examinations/academic-calculation.js';
import { KelemeAgentService } from '../../src/keleme/keleme-agent.service.js';
import { LlmAdapterService } from '../../src/keleme/llm-adapter.service.js';
import { MAFED_BASELINE_KNOWLEDGE_UNITS, PROMOTION_POLICY_TEXT } from '../../src/keleme/mafed-knowledge-pack.js';

const guest: any = { actorCode: 'ACT-PUBLIC', roles: [], isAnonymous: true };

describe('Keleme knows the official promotion rule', () => {
  it('names Mathematics, the overall average and the value the calculation uses', () => {
    expect(PROMOTION_POLICY_TEXT).toContain(`above ${PROMOTION_THRESHOLD}`);
    expect(PROMOTION_POLICY_TEXT).toMatch(/Mathematics annual average and the overall annual average/);
  });

  it('is in both instructions and in the school knowledge', () => {
    const agent = (KelemeAgentService.prototype as any).buildAgentSystemPrompt.call({}, guest, { primaryIntent: 'general' });
    const adapter = (LlmAdapterService.prototype as any).buildSystemPrompt.call({}, guest);
    expect(agent).toContain(PROMOTION_POLICY_TEXT);
    expect(adapter).toContain(PROMOTION_POLICY_TEXT);
    expect(MAFED_BASELINE_KNOWLEDGE_UNITS.some((u) => u.contentText.includes(PROMOTION_POLICY_TEXT))).toBe(true);
  });
});
