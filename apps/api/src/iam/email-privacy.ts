/**
 * What an administrator may see of an email: that it was sent, to which (masked) address, what kind it was and any
 * technical error. Never its subject, text, attachments, links or codes. Enforced here, on the server, for every
 * endpoint that reads the email log.
 */

const EMAIL_RE = /([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const URL_RE = /https?:\/\/[^\s"'<>)]+/gi;
/** Long opaque strings (tokens) and labelled codes or passwords inside a technical message. */
const SECRET_RE = /\b(code|otp|pin|password|token|secret|key)\b(\s*(?:is|=|:)\s*)\S+/gi;

/** `abebe.kebede@gmail.com` becomes `a***e@gmail.com`. */
export function maskEmail(value: unknown): string {
  return String(value ?? '').replace(EMAIL_RE, (_m, name: string, domain: string) =>
    name.length <= 2 ? `${name[0]}***@${domain}` : `${name[0]}***${name.at(-1)}@${domain}`,
  );
}

/** A server's error or answer with addresses masked, links reduced to their host and codes removed. */
export function safeDiagnostic(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  return maskEmail(
    String(value)
      .replace(URL_RE, (url) => {
        try {
          return `${new URL(url).origin}/…`;
        } catch {
          return '[link removed]';
        }
      })
      .replace(SECRET_RE, '$1$2[removed]'),
  ).slice(0, 500);
}

const EMAIL_ENTITIES = new Set(['EmailDelivery', 'InboundEmail']);

/** The parts of a stored email record that are operational. Everything else is private and is not returned. */
const OPERATIONAL_FIELDS = [
  'dispatchId', 'templateType', 'deliveryStatus', 'providerMessageId', 'failureKind', 'retryAttempt', 'retryable',
  'sensitiveCredential', 'kind', 'isBounce', 'bounceKind', 'bounceCode', 'matchedRef', 'status', 'truncated',
] as const;

/** Message text wherever a record of any kind carries it. */
const CONTENT_KEYS = new Set(['retrypayload', 'bodypreview', 'textbody', 'htmlbody', 'bodyhtml', 'bodytext', 'html', 'attachments']);

function withoutContent(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutContent);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, CONTENT_KEYS.has(k.toLowerCase()) ? '[Private message content]' : withoutContent(v)]),
  );
}

/** An audit snapshot as an administrator may read it. */
export function redactAuditSnapshot<T>(targetEntity: string | null, snapshot: T): T {
  if (!snapshot || typeof snapshot !== 'object') return snapshot;
  if (!EMAIL_ENTITIES.has(targetEntity ?? '')) return withoutContent(snapshot) as T;
  const source = snapshot as Record<string, unknown>;
  const safe: Record<string, unknown> = {};
  for (const key of OPERATIONAL_FIELDS) if (source[key] !== undefined) safe[key] = source[key];
  if (source.recipientEmail) safe.recipient = maskEmail(source.recipientEmail);
  if (source.errorMessage) safe.errorMessage = safeDiagnostic(source.errorMessage);
  if (source.providerResponse) safe.providerResponse = safeDiagnostic(source.providerResponse);
  return safe as T;
}

/** The reason and record id of an email row can contain an address (for example a duplicate-check key). */
export const redactAuditText = (targetEntity: string | null, text: string | null) =>
  EMAIL_ENTITIES.has(targetEntity ?? '') ? safeDiagnostic(text) : text;
