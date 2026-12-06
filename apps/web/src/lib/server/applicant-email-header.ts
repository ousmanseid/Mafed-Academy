/**
 * Forwards the applicant's email proof for public application tracking. It travels in a
 * header, never in the URL, so it is not written to access logs or browser history.
 */
export function applicantEmailHeader(request: Request): Record<string, string> {
  const email = request.headers.get('x-applicant-email')?.trim();
  return email ? { 'x-applicant-email': email.slice(0, 160) } : {};
}
