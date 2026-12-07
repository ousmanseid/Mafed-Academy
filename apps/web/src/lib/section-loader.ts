'use client';

/**
 * Section loading for the role stores' parallel dashboard refreshes.
 *
 * Two defects this addresses:
 *  1. A read that never answers (API stalled, connection pool saturated) kept the page's loading state
 *     open indefinitely: the browser's fetch has no timeout and the BFF proxy waits for the API.
 *     Every section read is now bounded; a read that exceeds the bound resolves as a 504 response.
 *  2. Stores silently ignored failed secondary sections (`if (res.ok) ...`), so the UI kept showing
 *     empty lists or default values as if they were real data. Failed sections are now collected and
 *     announced to the global DataLoadAlert (mounted in the root layout), which offers a retry.
 *
 * The failure becomes an ordinary non-ok Response, so each store's existing `res.ok` handling and
 * `extractApiError` keep working unchanged. Mutations do not go through here (no timeout on writes, so
 * a slow write is never reported as failed while it may still commit).
 */

export const SECTION_READ_TIMEOUT_MS = 45_000;
export const DATA_LOAD_EVENT = 'mafed:data-load';
export const DATA_RETRY_EVENT = 'mafed:data-retry';

export interface DataLoadEventDetail {
  source: string;
  failedSections: string[];
}

function failureResponse(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function fetchSection(url: string, timeoutMs = SECTION_READ_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { cache: 'no-store', credentials: 'include', signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      return failureResponse(504, `The server did not respond within ${Math.round(timeoutMs / 1000)} seconds.`);
    }
    return failureResponse(503, err instanceof Error && err.message ? err.message : 'Network request failed.');
  } finally {
    clearTimeout(timer);
  }
}

/** Fetches labelled sections in parallel; `report()` announces the labels whose response was not ok. */
export function createSectionLoader(source: string) {
  const sections: { label: string; response: Promise<Response> }[] = [];
  return {
    fetch(url: string, label: string): Promise<Response> {
      const response = fetchSection(url);
      sections.push({ label, response });
      return response;
    },
    async report(): Promise<string[]> {
      const settled = await Promise.all(sections.map(async (s) => ({ label: s.label, ok: (await s.response).ok })));
      const failedSections = settled.filter((s) => !s.ok).map((s) => s.label);
      announceDataLoad({ source, failedSections });
      return failedSections;
    },
  };
}

export function announceDataLoad(detail: DataLoadEventDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<DataLoadEventDetail>(DATA_LOAD_EVENT, { detail }));
}

/** Subscribes a store's refresh to the alert's Retry button. Returns the unsubscribe function. */
export function onDataRetry(source: string, retry: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (event: Event) => {
    if ((event as CustomEvent<{ source: string }>).detail?.source === source) retry();
  };
  window.addEventListener(DATA_RETRY_EVENT, handler);
  return () => window.removeEventListener(DATA_RETRY_EVENT, handler);
}
