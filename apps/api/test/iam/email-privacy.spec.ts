import { describe, expect, it } from 'vitest';
import { maskEmail, redactAuditSnapshot, redactAuditText, safeDiagnostic } from '../../src/iam/email-privacy.js';

describe('email privacy: what an administrator may read of an email', () => {
  it('masks addresses', () => {
    expect(maskEmail('Hana <hana.bekele@example.com>')).toBe('Hana <h***e@example.com>');
    expect(maskEmail('ab@example.com')).toBe('a***@example.com');
  });

  it('removes links, tokens and codes from technical errors but keeps the error', () => {
    const text = safeDiagnostic('550 rejected hana.bekele@example.com https://school.test/activate?token=abc123 code: 998877')!;
    expect(text).toContain('550 rejected');
    for (const secret of ['hana.bekele', 'abc123', '998877']) expect(text).not.toContain(secret);
  });

  it('returns only operational fields of a stored email', () => {
    const safe = redactAuditSnapshot('EmailDelivery', {
      dispatchId: 'd1', deliveryStatus: 'FAILED', recipientEmail: 'hana.bekele@example.com', subject: 'Private subject',
      bodyPreview: 'Private text', retryPayload: { html: 'https://school.test/reset?token=abc123' },
    });
    expect(safe).toEqual({ dispatchId: 'd1', deliveryStatus: 'FAILED', recipient: 'h***e@example.com' });
    expect(JSON.stringify(redactAuditSnapshot('InboundEmail', { fromEmail: 'x@y.com', textBody: 'Private text', kind: 'reply' }))).toBe('{"kind":"reply"}');
  });

  it('removes message text nested in any other audit record and leaves the rest alone', () => {
    const safe = redactAuditSnapshot('Student', { status: 'Active', mail: [{ textBody: 'Private text', id: 1 }] });
    expect(safe).toEqual({ status: 'Active', mail: [{ textBody: '[Private message content]', id: 1 }] });
    expect(redactAuditText('Student', 'Changed by request')).toBe('Changed by request');
  });
});
