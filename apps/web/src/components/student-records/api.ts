import { extractApiError } from '@/lib/api-error';

/** Reads or saves through the BFF; throws the server's own message. */
export async function recordsApi<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'include',
    cache: 'no-store',
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(await extractApiError(res, 'The server did not confirm this. Refresh and try again.'));
  const json = await res.json();
  return (json && typeof json === 'object' && 'success' in json && 'data' in json ? json.data : json) as T;
}

export const errorText = (err: unknown) => (err instanceof Error && err.message ? err.message : 'The server could not be reached.');
export const dayText = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'medium' }).format(new Date(iso)) : '—';
export const pdfUrl = (documentId: string, download = false) => `/api/v1/official-documents/${documentId}/pdf${download ? '?download=1' : ''}`;
