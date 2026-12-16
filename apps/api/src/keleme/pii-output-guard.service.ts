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
    return this.sanitizeInternal(responseText, {
      redactStudentCodes: Boolean(callerContext.isAnonymous || callerContext.actorCode === 'ACT-PUBLIC'),
      redactEmails: false,
      contextLabel: 'SC-28 Output',
    });
  }

  /**
   * Sanitize conversation prompts, stored responses, and feedback comments before persisting in PostgreSQL.
   */
  sanitizeForStorage(text: string): PiiSanitizationResult {
    return this.sanitizeInternal(text, {
      redactStudentCodes: false,
      redactEmails: true,
      contextLabel: 'SC-28 Storage',
    });
  }

  private sanitizeInternal(
    inputText: string,
    opts: { redactStudentCodes: boolean; redactEmails: boolean; contextLabel: string },
  ): PiiSanitizationResult {
    let sanitized = String(inputText || '');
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
        return match;
      }
      redactedCategories.push('PHONE_NUMBER');
      piiDetected = true;
      return '[REDACTED_PHONE]';
    });

    // 3. Redact Unauthorized Student Identifiers (STD-YYYY-NNNN) for public or cross-party callers
    if (opts.redactStudentCodes) {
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
      redactedCategories.push('BANK_ACCOUNT');
      piiDetected = true;
      return '[REDACTED ACCOUNT]';
    });

    // 5. Redact API keys, bearer tokens, DB URLs, or inline secrets
    const secretRegex = /\b(AIza[0-9A-Za-z\-_]{25,}|sk-[0-9A-Za-z\-_]{20,}|CHASECK(?:_TEST)?-[0-9A-Za-z\-_]{10,}|Bearer\s+[0-9A-Za-z\-_.]{16,}|postgres(?:ql)?:\/\/[^\s'"]+)/gi;
    if (secretRegex.test(sanitized)) {
      sanitized = sanitized.replace(secretRegex, '[REDACTED_CREDENTIAL]');
      redactedCategories.push('CREDENTIAL');
      piiDetected = true;
    }

    // 5b. Redact OTPs or account activation tokens if accidentally emitted
    const tokenOtpRegex = /(\/activate\?token=[A-Za-z0-9._-]{12,}|\b(?:OTP|verification code|temp(?:orary)? password)\s*(?:is|:)\s*[A-Za-z0-9!@#$%^&*_-]{4,24})/gi;
    if (tokenOtpRegex.test(sanitized)) {
      sanitized = sanitized.replace(tokenOtpRegex, '[REDACTED_SECRET_TOKEN]');
      redactedCategories.push('CREDENTIAL');
      piiDetected = true;
    }

    // 6. Redact personal email addresses in conversation storage (preserving institutional domain @mafed.edu.et and official support address)
    if (opts.redactEmails) {
      const emailRegex = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
      sanitized = sanitized.replace(emailRegex, (email) => {
        const lower = email.toLowerCase();
        if (lower === 'mafedacademyteam@gmail.com' || lower === 'mafedacademysupport@gmail.com' || lower.endsWith('@mafed.edu.et')) {
          return email;
        }
        redactedCategories.push('EMAIL');
        piiDetected = true;
        return '[REDACTED_EMAIL]';
      });
    }

    const auditSummary = piiDetected
      ? `PII Leakage Intercepted & Sanitized (${opts.contextLabel}): ${Array.from(new Set(redactedCategories)).join(', ')}`
      : 'Output Clean: Zero PII detected in generated answer';

    if (piiDetected) {
      this.logger.warn(`${opts.contextLabel} PII Guard redacted: ${Array.from(new Set(redactedCategories)).join(', ')}`);
    }

    return {
      sanitizedText: sanitized,
      piiDetected,
      redactedCategories: Array.from(new Set(redactedCategories)),
      auditSummary,
    };
  }
}
