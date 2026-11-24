import { ApiErrorCode, type ApiErrorDetail, type ApiErrorEnvelope } from './errors.enum.js';

/** Backwards-compatible aliases used by legacy callers. */
export { ApiErrorCode as ErrorCode } from './errors.enum.js';
export { SmisDomainError as SmisError };

export class SmisDomainError extends Error {
  public readonly code: ApiErrorCode;
  public readonly httpStatus: number;
  public readonly subCode?: string;
  public readonly details: ApiErrorDetail[];

  constructor(
    code: ApiErrorCode,
    httpStatus: number,
    message: string,
    options?: {
      subCode?: string;
      details?: ApiErrorDetail[];
      cause?: unknown;
    },
  ) {
    super(message);
    this.name = 'SmisDomainError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.subCode = options?.subCode;
    this.details = options?.details ?? [];
    if (options?.cause) {
      this.cause = options.cause;
    }
  }

  public toEnvelope(requestId: string): ApiErrorEnvelope {
    return createErrorEnvelope({
      code: this.code,
      message: this.message,
      subCode: this.subCode,
      details: this.details,
      requestId,
    });
  }
}

export function createErrorEnvelope(params: {
  code: ApiErrorCode;
  message: string;
  subCode?: string;
  details?: ApiErrorDetail[];
  requestId?: string;
  timestamp?: string;
}): ApiErrorEnvelope {
  return {
    error: {
      code: params.code,
      subCode: params.subCode,
      message: params.message,
      details: params.details && params.details.length > 0 ? params.details : undefined,
      requestId: params.requestId || `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: params.timestamp || new Date().toISOString(),
    },
  };
}

// Pre-configured canonical factory helpers
export const Errors = {
  validation(message: string, details?: ApiErrorDetail[], subCode?: string): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_01, 400, message, { subCode, details });
  },

  unauthorized(message = 'Invalid credentials or unauthenticated session.'): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_02, 401, message);
  },

  forbidden(message = 'Access denied by institutional security policy.', subCode?: string): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_03, 403, message, { subCode });
  },

  notFound(message = 'The requested resource was not found.'): SmisDomainError {
    // Uniform 404 (SC-08): identical message whether ID does not exist or caller is out-of-scope
    return new SmisDomainError(ApiErrorCode.ERR_04, 404, message);
  },

  illegalState(message: string, subCode?: string): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_05, 409, message, { subCode });
  },

  separationOfDuties(message: string, subCode = 'SEPARATION_OF_DUTIES_VIOLATION'): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_06, 403, message, { subCode });
  },

  conflict(message: string, subCode?: string): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_07, 409, message, { subCode });
  },

  capacityExceeded(message: string, subCode = 'CAPACITY_EXCEEDED'): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_08, 409, message, { subCode });
  },

  immutableRecord(message: string, subCode = 'RECORD_IMMUTABLE'): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_09, 422, message, { subCode });
  },

  fileValidation(message: string, subCode?: string): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_10, 422, message, { subCode });
  },

  webhookReplay(message = 'Webhook timestamp window expired.'): SmisDomainError {
    return new SmisDomainError(ApiErrorCode.ERR_11, 400, message, { subCode: 'REPLAY_DETECTED' });
  },

  featureDisabled(featureKey: string): SmisDomainError {
    return new SmisDomainError(
      ApiErrorCode.ERR_12,
      403,
      `Feature '${featureKey}' is currently disabled in institutional configuration.`,
      { subCode: 'FEATURE_DISABLED' },
    );
  },

  kelemeEscalation(responsibleOffice: string, message: string): SmisDomainError {
    return new SmisDomainError(
      ApiErrorCode.ERR_13,
      422,
      `${message} Please contact the ${responsibleOffice}.`,
      { subCode: 'ESCALATE_TO_OFFICE' },
    );
  },

  rateLimitExceeded(retryAfterSeconds = 60): SmisDomainError {
    return new SmisDomainError(
      ApiErrorCode.ERR_14,
      429,
      `Rate limit exceeded. Please retry after ${retryAfterSeconds} seconds.`,
      { subCode: 'RATE_LIMIT_EXCEEDED' },
    );
  },

  internal(message = 'An unexpected error occurred. Please contact IT Support.'): SmisDomainError {
    // Sanitized unexpected error (SC-13, ERR-15) - Never leak stack trace or internal SQL
    return new SmisDomainError(ApiErrorCode.ERR_15, 500, message);
  },
};
