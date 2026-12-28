import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/academics/years/${encodeURIComponent(context.params.id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

/** What deleting this year would do, or why it is refused. */
export async function GET(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(`/academics/years/${encodeURIComponent(context.params.id)}/deletion`, { method: 'GET' }, request);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  const students = new URL(request.url).searchParams.get('students') ?? '';
  return proxyApiResponse(
    `/academics/years/${encodeURIComponent(context.params.id)}?students=${encodeURIComponent(students)}`,
    { method: 'DELETE' },
    request,
  );
}

const ALLOWED_YEAR_ACTIONS = new Set(['set-current', 'activate', 'close', 'semesters']);

export async function POST(request: Request, context: { params: { id: string } }) {
  const { searchParams } = new URL(request.url);
  const bodyText = await request.text();
  let action = searchParams.get('action') || '';
  if (!action && bodyText) {
    try {
      const parsed = JSON.parse(bodyText);
      if (typeof parsed?.action === 'string') action = parsed.action;
    } catch {
      // Non-JSON payload uses default action.
    }
  }
  if (!ALLOWED_YEAR_ACTIONS.has(action)) action = 'set-current';
  return proxyApiResponse(
    `/academics/years/${encodeURIComponent(context.params.id)}/${encodeURIComponent(action)}`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: bodyText,
    },
    request,
  );
}
