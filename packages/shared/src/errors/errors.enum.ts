/**
 * MAFED Academy SMIS — Standardized /api/v1 Error Codes (ERR-01 to ERR-15)
 * Source Authority: ARCHITECTURE.md Section 4, Chapter 7
 */

export enum ApiErrorCode {
  ERR_01 = 'ERR-01', // Schema, type, range, or domain input validation failure (400)
  ERR_02 = 'ERR-02', // Unauthenticated session, invalid credentials, or invalid HMAC (401)
  ERR_03 = 'ERR-03', // Access denied by default, suspended/restricted, or admin boundary (403)
  ERR_04 = 'ERR-04', // Uniform Not Found — identical for nonexistent and out-of-scope records (404)
  ERR_05 = 'ERR-05', // Illegal workflow state transition or missing prerequisite gate (409)
  ERR_06 = 'ERR-06', // Separation-of-duties violation / IC-05 self-approval (403/409)
  ERR_07 = 'ERR-07', // Uniqueness or idempotency conflict (409)
  ERR_08 = 'ERR-08', // Capacity or financial allocation ceiling exceeded (409)
  ERR_09 = 'ERR-09', // Immutable / append-only record modification or deletion attempt (422)
  ERR_10 = 'ERR-10', // File upload validation failure or malware quarantine block (400/422)
  ERR_11 = 'ERR-11', // Webhook timestamp replay window violation (400/401)
  ERR_12 = 'ERR-12', // Feature or phased service disabled in system_config (403)
  ERR_13 = 'ERR-13', // Keleme AI unconfirmed policy / out-of-corpus escalation (200/422)
  ERR_14 = 'ERR-14', // Rate limit or quota exceeded (429)
  ERR_15 = 'ERR-15', // Sanitized unexpected server or upstream adapter failure (500/503)
}

export interface ApiErrorDetail {
  field?: string;
  /** Zod's native issue description. */
  issue?: string;
  /** Human-readable detail message used by the API error envelope. */
  message?: string;
  code?: string;
}


export interface ApiErrorPayload {
  code: ApiErrorCode;
  subCode?: string;
  message: string;
  details?: ApiErrorDetail[];
  requestId: string;
  timestamp: string;
}

export interface ApiErrorEnvelope {
  error: ApiErrorPayload;
}
