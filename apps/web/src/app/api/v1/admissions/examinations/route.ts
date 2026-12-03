import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.text();
  let parsed: { applicationId?: string } = {};
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = {};
  }
  if (!parsed.applicationId) {
    return new Response(
      JSON.stringify({
        success: false,
        code: 'ERR-01',
        error: 'applicationId is required.',
      }),
      { status: 400, headers: { 'content-type': 'application/json' } },
    );
  }
  return proxyApiResponse(
    `/admissions/assessments/${encodeURIComponent(parsed.applicationId)}/score`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    },
    request,
  );
}
