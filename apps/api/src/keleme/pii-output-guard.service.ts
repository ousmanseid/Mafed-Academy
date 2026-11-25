import { Injectable, Logger } from '@nestjs/common';
import { KelemeCallerContext } from './keleme-rbac.guard.js';

export interface PiiSanitizationResult {
  sanitizedText: string;
  piiDetected: boolean;
  redactedCategories: string[];
  auditSummary: string;
}

@Injectable()
export class PiiOutputGuardService {
  private readonly logger = new Logger(PiiOutputGuardService.name);

  // Official school contacts that are safe to emit
  private readonly whitelistPhones = ['+251 11 661 7788', '+251 11 661 7789', '+251 11 661 7790'];

  /**
   * Scan and sanitize AI output for PII leakage (SC-28)
   */
  sanitizeOutput(responseText: string, callerContext: KelemeCallerContext): PiiSanitizationResult {
    let sanitized = responseText;
    const redactedCategories: string[] = [];
    let piiDetected = false;

    // 1. Redact Ethiopian National ID / FIDA Numbers (e.g. ETH-12345678-9012 or FIDA-...)
    const nationalIdRegex = /\b(ETH|ET|FIDA|NID)[-\s]?[0-9]{8,12}(?:-[0-9]{2,4})?\b/gi;
    if (nationalIdRegex.test(sanitized)) {
      sanitized = sanitized.replace(nationalIdRegex, '[REDACTED_NATIONAL_ID]');
      redactedCategories.push('NATIONAL_ID');
      piiDetected = true;
    }

    // 2. Redact Ethiopian Phone Numbers (+251 9... / 09... / +251 7... / 07...)
    const phoneRegex = /(\+?251[-\s]?[79](?:[-\s]?[0-9]){8}|0[79](?:[-\s]?[0-9]){8})/g;
    sanitized = sanitized.replace(phoneRegex, (match) => {
      if (this.whitelistPhones.some((p) => p.replace(/\s+/g, '') === match.replace(/\s+/g, ''))) {
        return match; // Safe school hotline
      }
      redactedCategories.push('PHONE_NUMBER');
      piiDetected = true;
      return '[REDACTED_PHONE]';
    });

    // 3. Redact Unauthorized Student Identifiers (STD-YYYY-NNNN) for public or cross-party callers
    if (callerContext.isAnonymous || callerContext.actorCode === 'ACT-PUBLIC') {
      const studentIdRegex = /\bSTD-[0-9]{4}-[0-9]{4,6}\b/gi;
      if (studentIdRegex.test(sanitized)) {
        sanitized = sanitized.replace(studentIdRegex, '[REDACTED STUDENT ID]');
        redactedCategories.push('STUDENT_ID');
        piiDetected = true;
      }
    }

    // 4. Redact Personal Bank Account Numbers (e.g. 1000... with >10 digits)
    const bankAccountRegex = /\b1000[0-9]{9,13}\b/g;
    sanitized = sanitized.replace(bankAccountRegex, () => {
      // ZERO-MOCK: no hard-coded "official" account is exempt. Verified payment
      // details must come from the configured fee version, never from AI output.
      redactedCategories.push('BANK_ACCOUNT');
      piiDetected = true;
      return '[REDACTED ACCOUNT]';
    });

    // 5. Generate concise audit summary
    const auditSummary = piiDetected
      ? `PII Leakage Intercepted & Sanitized (SC-28): ${redactedCategories.join(', ')}`
      : 'Output Clean: Zero PII detected in generated answer';

    if (piiDetected) {
      this.logger.warn(`SC-28 PII Output Guard redacted: ${redactedCategories.join(', ')}`);
    }

    return {
      sanitizedText: sanitized,
      piiDetected,
      redactedCategories: Array.from(new Set(redactedCategories)),
      auditSummary,
    };
  }
}
