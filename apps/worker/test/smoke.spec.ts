import { describe, expect, it } from 'vitest';
import { ModuleCode, OutboxEventType } from '@mafed/shared';

describe('@mafed/worker Smoke & Outbox Event Registration Test', () => {
  it('recognizes outbox event types for background handling', () => {
    expect(OutboxEventType.EV_01_APPLICATION_SUBMITTED).toBe('application.submitted');
    expect(OutboxEventType.EV_14_ANOMALY_OR_TAMPER_ALERT).toBe('security.anomaly_or_tamper_alert');
    expect(ModuleCode.MOD_14).toBe('MOD-14');
  });
});
