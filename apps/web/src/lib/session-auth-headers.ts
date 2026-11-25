/**
 * Client identity is never asserted via spoofed HTTP headers.
 * Authentication is enforced exclusively via the HttpOnly `mafed_session` cookie
 * verified against PostgreSQL on every backend API request.
 */
export function sessionAuthHeaders(): Record<string, string> {
  return {};
}
