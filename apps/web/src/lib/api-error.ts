import { plainMessage } from './display-text';

/**
 * Shared client-side error extraction helper for NestJS SmisExceptionFilter
 * and Next.js BFF proxy error responses.
 */
export async function extractApiError(response: Response, fallback: string): Promise<string> {
  return plainMessage(await readApiError(response, fallback));
}

async function readApiError(response: Response, fallback: string): Promise<string> {
  const data = await response.json().catch(() => null);
  if (!data) return fallback;
  if (typeof data.message === 'string' && data.message.trim()) return data.message;
  if (typeof data.error === 'string' && data.error.trim()) return data.error;
  if (typeof data.error?.message === 'string' && data.error.message.trim()) {
    return data.error.message;
  }
  return fallback;
}
